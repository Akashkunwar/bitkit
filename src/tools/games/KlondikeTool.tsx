import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { Lightbulb, RotateCcw, Undo2, WandSparkles } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import {
  autoStep,
  canAutoComplete,
  drawKlondike,
  findHint,
  freshKlondike,
  klondikeWon,
  taken,
  toFoundation,
  toTableau,
  type Card,
  type Hint,
  type Klondike,
  type Take,
} from '../../lib/games/klondike'
import { isKlondikeKeep, KLONDIKE_UNDO_KEPT, packKlondike, unpackKlondike } from '../../lib/games/keep/klondike'
import { dailyKlondike } from '../../lib/games/klondikeSolve'
import { Confetti, PlayingCard } from './cardsArt'
import { cardName, SUIT_NAMES, SUITS } from './cardsKit'
import {
  askFirst,
  DailyButton,
  formatTime,
  GameShell,
  sfx,
  useDaily,
  useDailyLabel,
  useGameWords,
  useKeys,
  useSavedGame,
  useSetting,
  useStopwatch,
} from './engine'

type Snap = { game: Klondike; moves: number }
type Dest = { kind: 'foundation' } | { kind: 'tableau'; pile: number }
type Press = { from: Take; id: number; x0: number; y0: number; active: boolean }

const DOWN_STEP = 0.13
/** Fan steps in card widths. Narrow boards have small cards and room below, so they fan further. */
const FAN = { wide: { up: 0.3, max: 4.2 }, narrow: { up: 0.38, max: 6.4 } }

/** A daily slot always deals that day's cards. */
function seedFor(slot: string) {
  const day = /^daily-(\d+)$/.exec(slot)
  return day ? dailyKlondike(Number(day[1])) : Math.floor(Math.random() * 2 ** 31)
}

function same(a: Take | null, b: Take | null) {
  if (!a || !b || a.kind !== b.kind) return false
  if (a.kind === 'tableau' && b.kind === 'tableau') return a.pile === b.pile && a.index === b.index
  if (a.kind === 'foundation' && b.kind === 'foundation') return a.suit === b.suit
  return true
}

function keyOf(card: Card) {
  return `${card.rank}-${card.suit}`
}

/** Vertical offsets in card widths, squeezed when a column grows long. */
function fan(pile: Card[], narrow: boolean): number[] {
  const { up, max } = narrow ? FAN.narrow : FAN.wide
  const downs = pile.filter((card) => !card.up).length
  const ups = Math.max(0, pile.length - downs - 1)
  const step = ups ? Math.min(up, Math.max(0.2, (max - downs * DOWN_STEP) / ups)) : up
  const out: number[] = []
  let y = 0
  for (const card of pile) {
    out.push(y)
    y += card.up ? step : DOWN_STEP
  }
  return out
}

function moveTo(game: Klondike, from: Take, to: Dest) {
  return to.kind === 'foundation' ? toFoundation(game, from) : toTableau(game, from, to.pile)
}

export default function KlondikeTool() {
  const [draw, setDraw] = useSetting<'1' | '3'>('klondike', 'draw', '1')
  const daily = useDaily('klondike')
  // The daily deal is known to be winnable one card at a time, so it is always played that way.
  const drawCount = draw === '3' && !daily.on ? 3 : 1
  const slot = daily.slot(String(drawCount))
  /** `id` is new for every game, so replaying the same deal still starts its clock again. */
  const [deal, setDeal] = useState(() => ({ id: 0, slot, seed: seedFor(slot), from: 0 }))
  const [game, setGame] = useState<Klondike>(() => freshKlondike(deal.seed))
  const [moves, setMoves] = useState(0)
  const [history, setHistory] = useState<Snap[]>([])
  const [sel, setSel] = useState<Take | null>(null)
  const [hint, setHint] = useState<Hint | null>(null)
  const [note, setNote] = useState('')
  const [started, setStarted] = useState(false)
  const [auto, setAuto] = useState(false)
  const [dealing, setDealing] = useState(true)
  const [drawn, setDrawn] = useState<string[]>([])
  const [drag, setDrag] = useState<{ from: Take; dx: number; dy: number } | null>(null)
  const [fire, setFire] = useState(0)
  const boardRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)

  useEffect(() => {
    const board = boardRef.current
    if (!board || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 520))
    watch.observe(board)
    return () => watch.disconnect()
  }, [])
  const press = useRef<Press | null>(null)
  const swallowClick = useRef(false)

  const won = klondikeWon(game)
  const seconds = useStopwatch(started && !won, deal.id, deal.from)
  const words = useGameWords()
  const dayLabel = useDailyLabel(daily.day)
  const saved = useSavedGame({
    id: `klondike.${slot}`,
    state:
      won || !started
        ? null
        : {
            seed: deal.seed,
            game: packKlondike(game),
            moves,
            history: history
              .slice(-KLONDIKE_UNDO_KEPT)
              .map((snap): [string, number] => [packKlondike(snap.game), snap.moves]),
            seconds,
          },
    on: game,
    valid: isKlondikeKeep,
    load: (kept) => {
      const table = unpackKlondike(kept.game)
      if (!table) return
      setDeal({ id: deal.id + 1, slot, seed: kept.seed, from: kept.seconds })
      setGame(table)
      setMoves(kept.moves)
      setHistory(
        kept.history.flatMap(([text, count]) => {
          const past = unpackKlondike(text)
          return past ? [{ game: past, moves: count }] : []
        }),
      )
      setStarted(true)
      setDealing(false)
    },
    detail: (kept) => {
      const home = unpackKlondike(kept.game)?.foundations.reduce((sum, pile) => sum + pile.length, 0) ?? 0
      return words.join(
        words.L(`${home} of 52 cards home`, `52 में से ${home} पत्ते घर पहुँचे`),
        words.moves(kept.moves),
        words.time(kept.seconds),
      )
    },
  })
  const canAuto = !auto && canAutoComplete(game, drawCount)

  useEffect(() => {
    if (!dealing) return
    const id = window.setTimeout(() => setDealing(false), 1300)
    return () => window.clearTimeout(id)
  }, [dealing])

  useEffect(() => {
    if (!hint && !note) return
    const id = window.setTimeout(() => {
      setHint(null)
      setNote('')
    }, 2600)
    return () => window.clearTimeout(id)
  }, [hint, note])

  useEffect(() => {
    if (!won) return
    setAuto(false)
    sfx('win')
    setFire((value) => value + 1)
    if (daily.on) daily.finish(seconds)
    // Once, when the last card goes home.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won])

  // Auto-complete plays one card at a time so the finish is visible.
  useEffect(() => {
    if (!auto) return
    const id = window.setTimeout(() => {
      const next = autoStep(game)
      if (!next) {
        setAuto(false)
        return
      }
      const up = next.foundations.reduce((sum, pile) => sum + pile.length, 0)
      sfx(up > game.foundations.reduce((sum, pile) => sum + pile.length, 0) ? 'place' : 'flip', 0.8 + up / 60)
      setGame(next)
      setMoves((value) => value + 1)
    }, 95)
    return () => window.clearTimeout(id)
  }, [auto, game])

  const restart = () => {
    const seed = seedFor(slot)
    setDeal({ id: deal.id + 1, slot, seed, from: 0 })
    setGame(freshKlondike(seed))
    setMoves(0)
    setHistory([])
    setSel(null)
    setHint(null)
    setNote('')
    setStarted(false)
    setAuto(false)
    setDealing(true)
    setDrawn([])
    setDrag(null)
  }
  // Another way of drawing, or a day, from the buttons or the address.
  if (deal.slot !== slot) restart()

  const commit = (next: Klondike, kind: 'foundation' | 'tableau' | 'draw' | 'recycle', pitch = 1) => {
    setHistory((list) => [...list.slice(-299), { game, moves }])
    const flipped = next.tableau.some((pile, index) => {
      const at = pile.length - 1
      const before = game.tableau[index][at]
      return at >= 0 && pile[at].up && before && !before.up
    })
    setGame(next)
    setMoves((value) => value + 1)
    setSel(null)
    setHint(null)
    setNote('')
    setStarted(true)
    setDrawn(kind === 'draw' ? next.waste.slice(-drawCount).map(keyOf) : [])
    if (kind === 'foundation') sfx('score', pitch)
    else if (kind === 'tableau') sfx('place')
    else if (kind === 'draw') sfx('flip')
    else sfx('whoosh')
    if (flipped) window.setTimeout(() => sfx('flip', 1.2), 140)
  }

  const fail = () => {
    sfx('error')
    setSel(null)
  }

  const attempt = (from: Take, to: Dest): boolean => {
    const next = moveTo(game, from, to)
    if (!next) return false
    const card = taken(game, from)?.[0]
    commit(next, to.kind, card ? 0.85 + card.rank * 0.04 : 1)
    return true
  }

  /** Double-click: home to a foundation, else the first column that takes it. */
  const smart = (from: Take) => {
    if (from.kind !== 'foundation' && attempt(from, { kind: 'foundation' })) return
    const order = [0, 1, 2, 3, 4, 5, 6].sort(
      (a, b) => Number(!game.tableau[a].length) - Number(!game.tableau[b].length),
    )
    for (const pile of order) {
      if (from.kind === 'tableau' && from.pile === pile) continue
      if (from.kind === 'tableau' && from.index === 0 && !game.tableau[pile].length) continue
      if (attempt(from, { kind: 'tableau', pile })) return
    }
    fail()
  }

  const select = (take: Take) => {
    if (!taken(game, take)) return
    setSel(take)
    setHint(null)
    sfx('select')
  }

  const pick = (take: Take) => {
    if (auto || won) return
    if (swallowClick.current) {
      swallowClick.current = false
      return
    }
    if (sel && same(sel, take)) {
      smart(take)
      return
    }
    if (sel) {
      const dest: Dest | null =
        take.kind === 'tableau'
          ? { kind: 'tableau', pile: take.pile }
          : take.kind === 'foundation'
            ? { kind: 'foundation' }
            : null
      if (dest && attempt(sel, dest)) return
      if (taken(game, take) && take.kind !== 'foundation') {
        select(take)
        return
      }
      fail()
      return
    }
    select(take)
  }

  const placeOn = (to: Dest) => {
    if (auto || won) return
    if (swallowClick.current) {
      swallowClick.current = false
      return
    }
    if (!sel) return
    if (!attempt(sel, to)) fail()
  }

  const onStock = () => {
    if (auto || won) return
    if (!game.stock.length && !game.waste.length) {
      sfx('error')
      return
    }
    commit(drawKlondike(game, drawCount), game.stock.length ? 'draw' : 'recycle')
  }

  const undo = () => {
    if (auto || won || !history.length) return
    const last = history[history.length - 1]
    setHistory(history.slice(0, -1))
    setGame(last.game)
    setMoves(last.moves)
    setSel(null)
    setHint(null)
    setDrawn([])
    sfx('move')
  }

  const showHint = () => {
    if (auto || won) return
    const found = findHint(game)
    setSel(null)
    if (!found) {
      setNote('No moves left. Undo, or start a new deal.')
      sfx('error')
      return
    }
    setHint(found)
    setNote('draw' in found ? (game.stock.length ? 'Draw from the stock.' : 'Turn the waste back over.') : '')
    sfx('blip')
  }

  const finish = () => {
    if (!canAuto) return
    setSel(null)
    setHint(null)
    setStarted(true)
    setAuto(true)
  }

  useKeys((key) => {
    const lower = key.toLowerCase()
    if (lower === 'd') onStock()
    else if (lower === 'u' || lower === 'z') undo()
    else if (lower === 'h') showHint()
    else if (lower === 'a') finish()
    else if (key === 'Escape' && sel) setSel(null)
    else return false
    return true
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        const target = event.target as HTMLElement | null
        if (target?.closest?.('input, textarea, [contenteditable="true"]')) return
        event.preventDefault()
        if (!saved.offer) undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ----- Drag and drop -----

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>, from: Take) => {
    if (auto || won || (event.pointerType === 'mouse' && event.button !== 0)) return
    if (!taken(game, from)) return
    press.current = { from, id: event.pointerId, x0: event.clientX, y0: event.clientY, active: false }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = press.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.x0
    const dy = event.clientY - current.y0
    if (!current.active) {
      if (Math.hypot(dx, dy) < 7) return
      current.active = true
      setSel(null)
      setHint(null)
      sfx('select')
    }
    setDrag({ from: current.from, dx, dy })
  }

  const dropTargets = (): Array<{ dest: Dest; area: number }> => {
    const board = boardRef.current
    const lead = board?.querySelector('[data-drag-lead]')
    if (!board || !lead) return []
    const box = lead.getBoundingClientRect()
    const found: Array<{ dest: Dest; area: number }> = []
    board.querySelectorAll<HTMLElement>('[data-drop]').forEach((el) => {
      const rect = el.getBoundingClientRect()
      const w = Math.min(box.right, rect.right) - Math.max(box.left, rect.left)
      const h = Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top)
      if (w <= 0 || h <= 0) return
      const code = el.dataset.drop ?? ''
      const dest: Dest = code[0] === 'f' ? { kind: 'foundation' } : { kind: 'tableau', pile: Number(code.slice(1)) }
      found.push({ dest, area: w * h })
    })
    return found.sort((a, b) => b.area - a.area)
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const current = press.current
    if (!current || current.id !== event.pointerId) return
    press.current = null
    if (!current.active) return
    swallowClick.current = true
    window.setTimeout(() => {
      swallowClick.current = false
    }, 0)
    for (const { dest } of dropTargets()) {
      if (attempt(current.from, dest)) {
        setDrag(null)
        return
      }
    }
    setDrag(null)
    sfx('move', 0.7)
  }

  const onPointerCancel = () => {
    press.current = null
    setDrag(null)
  }

  const dragHandlers = (from: Take) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => onPointerDown(event, from),
    onPointerMove,
    onPointerUp,
    onPointerCancel,
  })

  // ----- What to highlight -----

  const active = drag?.from ?? sel
  const legal = (to: Dest) => !!active && !!moveTo(game, active, to)
  const hintFrom = hint && !('draw' in hint) ? hint.from : null
  const hintTo = hint && !('draw' in hint) ? hint.to : null
  const inMoving = (take: Take | null, pile: number, index: number) =>
    !!take && take.kind === 'tableau' && take.pile === pile && index >= take.index
  const dragStyle = (lead: boolean): CSSProperties =>
    drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px)`, zIndex: lead ? 60 : 61 } : {}

  const wasteShown = game.waste.slice(drawCount === 3 ? -3 : -2)
  const stockLeft = game.stock.length
  const foundationCount = game.foundations.reduce((sum, pile) => sum + pile.length, 0)

  const selCard = sel ? taken(game, sel)?.[0] : undefined
  const status = won
    ? `Cleared in ${moves} moves and ${formatTime(seconds)}.`
    : auto
      ? 'Finishing the deal…'
      : note ||
        (selCard
          ? `${cardName(selCard.rank, selCard.suit)} picked up. Choose where it goes.`
          : `${foundationCount} of 52 cards home.`)

  let dealOrder = 0
  // The longest column, so a landscape phone can shrink the cards until the whole table fits.
  const tallest = Math.max(3.2, ...game.tableau.map((pile) => (fan(pile, narrow).at(-1) ?? 0) + 1.4))

  return (
    <GameShell
      id={daily.on ? 'klondike.daily' : 'klondike'}
      title="Solitaire"
      lede="Klondike patience. Build the four suits up from the aces, stacking the columns down in alternating colours."
      phase={won ? 'won' : 'playing'}
      score={seconds}
      bestMode="low"
      bestLabel="Best time"
      formatScore={formatTime}
      saved={saved}
      share={() => ({
        mode: words.join(
          daily.on && `${words.L('Daily', 'रोज़ का')} ${dayLabel}`,
          drawCount === 3 && words.L('Draw 3', '3 पत्ते'),
        ),
        lines: [
          words.L('Cleared', 'पूरा हुआ'),
          words.join(words.moves(moves), words.time(seconds)),
          daily.on ? words.daysRunning(daily.streak) : null,
        ],
      })}
      result="banner"
      wonTitle={words.L('Deal cleared', 'बाज़ी पूरी')}
      message={words.sentences(
        daily.on && `${words.L('Daily', 'रोज़ का')} ${dayLabel}`,
        daily.on && words.daysRunning(daily.streak),
        `${words.moves(moves)}${words.L(' in', ', समय')} ${formatTime(seconds)}`,
      )}
      hud={[
        { label: 'Moves', value: moves },
        { label: 'Time', value: formatTime(seconds), tone: 'accent' },
      ]}
      onRestart={() => {
        // The day's deal is done, so another one means free play.
        if (daily.on && won) daily.leave()
        else restart()
      }}
      maxWidth={780}
      help={[
        ['Drag', 'or click a card, then its place'],
        ['Double-click', 'send home'],
        ['D', 'draw'],
        ['U', 'undo'],
        ['H', 'hint'],
      ]}
      toolbar={
        <>
          <Segmented
            label="Draw"
            value={daily.on ? ('' as '1') : draw}
            onChange={(value) => {
              setDraw(value)
              if (daily.on) daily.leave()
              else if (value === draw) askFirst(restart)
            }}
            options={[
              { value: '1', label: '1 card' },
              { value: '3', label: '3 cards' },
            ]}
          />
          <div className="cards-actions">
            <DailyButton
              daily={daily}
              onPlay={(day) => {
                daily.play(day)
                if (slot === `daily-${day}`) askFirst(() => restart())
              }}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={undo}
              disabled={!history.length || won || auto}
              title="Undo (U)"
            >
              <Undo2 size={14} aria-hidden="true" /> Undo
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={showHint}
              disabled={won || auto || saved.offer}
              title="Hint (H)"
            >
              <Lightbulb size={14} aria-hidden="true" /> Hint
            </button>
            {canAuto ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={finish} title="Auto-complete (A)">
                <WandSparkles size={14} aria-hidden="true" /> Auto-complete
              </button>
            ) : null}
          </div>
        </>
      }
    >
      <p className="game-status cards-status" aria-live="polite">
        {status}
      </p>
      <div
        ref={boardRef}
        className="kl game-felt"
        data-dragging={drag ? true : undefined}
        data-dealing={dealing || undefined}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSel(null)
        }}
      >
        <div className="kl-grid" style={{ '--tall': tallest } as CSSProperties}>
          <button
            type="button"
            className="kl-stock"
            onClick={onStock}
            data-hint={hint && 'draw' in hint ? true : undefined}
            aria-label={
              stockLeft
                ? `Stock, ${stockLeft} cards. Draw ${drawCount}.`
                : game.waste.length
                  ? 'Stock empty. Turn the waste back over.'
                  : 'Stock empty'
            }
          >
            {stockLeft ? (
              <>
                <PlayingCard rank={1} suit={0} up={false} compact />
                <span className="kl-count">{stockLeft}</span>
              </>
            ) : (
              <span className="game-card is-slot kl-slot">
                {game.waste.length ? <RotateCcw aria-hidden="true" /> : null}
              </span>
            )}
          </button>

          <div className="kl-waste" data-three={drawCount === 3 || undefined}>
            <span className="game-card is-slot kl-slot" />
            {wasteShown.map((card, index) => {
              const top = index === wasteShown.length - 1
              const shift = drawCount === 3 ? index : 0
              const isSel = top && sel?.kind === 'waste'
              const dragging = top && drag?.from.kind === 'waste'
              return (
                <button
                  key={keyOf(card)}
                  type="button"
                  className="kl-card"
                  tabIndex={top ? 0 : -1}
                  disabled={!top}
                  data-drawn={drawn.includes(keyOf(card)) || undefined}
                  data-hint={top && hintFrom?.kind === 'waste' ? true : undefined}
                  data-drag={dragging || undefined}
                  data-drag-lead={dragging || undefined}
                  style={{ left: `calc(var(--card-w) * ${shift * 0.24})`, ...(dragging ? dragStyle(true) : {}) }}
                  aria-label={`Waste: ${cardName(card.rank, card.suit)}`}
                  onClick={() => pick({ kind: 'waste' })}
                  {...(top ? dragHandlers({ kind: 'waste' }) : {})}
                >
                  <PlayingCard rank={card.rank} suit={card.suit} compact selected={isSel} />
                </button>
              )
            })}
          </div>

          {game.foundations.map((pile, suit) => {
            const shown = pile.slice(-2)
            const target = legal({ kind: 'foundation' }) && taken(game, active!)?.[0]?.suit === suit
            return (
              <div
                key={suit}
                className="kl-found"
                data-drop={`f${suit}`}
                data-target={target || undefined}
                data-hint={
                  (hintTo?.kind === 'foundation' && !!hintFrom && taken(game, hintFrom)?.[0]?.suit === suit) ||
                  undefined
                }
                onClick={() => placeOn({ kind: 'foundation' })}
              >
                <span className="game-card is-slot kl-slot" data-red={suit < 2}>
                  <span className="kl-suit">{SUITS[suit]}</span>
                </span>
                {shown.map((card, index) => {
                  const top = index === shown.length - 1
                  const from: Take = { kind: 'foundation', suit }
                  const dragging = top && drag?.from.kind === 'foundation' && drag.from.suit === suit
                  return (
                    <button
                      key={keyOf(card)}
                      type="button"
                      className="kl-card kl-home"
                      tabIndex={top ? 0 : -1}
                      disabled={!top}
                      data-drag={dragging || undefined}
                      data-drag-lead={dragging || undefined}
                      style={dragging ? dragStyle(true) : undefined}
                      aria-label={`${SUIT_NAMES[suit]} foundation: ${cardName(card.rank, card.suit)}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        pick(from)
                      }}
                      {...(top ? dragHandlers(from) : {})}
                    >
                      <PlayingCard
                        rank={card.rank}
                        suit={card.suit}
                        compact
                        selected={top && sel?.kind === 'foundation' && sel.suit === suit}
                      />
                    </button>
                  )
                })}
              </div>
            )
          })}

          {game.tableau.map((pile, pileIndex) => {
            const ys = fan(pile, narrow)
            const height = (ys[ys.length - 1] ?? 0) + 1.4
            const target = legal({ kind: 'tableau', pile: pileIndex })
            return (
              <div
                key={pileIndex}
                className="kl-col"
                data-drop={`t${pileIndex}`}
                data-target={target || undefined}
                data-hint={hintTo?.kind === 'tableau' && hintTo.pile === pileIndex ? true : undefined}
                data-lift={drag?.from.kind === 'tableau' && drag.from.pile === pileIndex ? true : undefined}
                style={{ '--h': height } as CSSProperties}
                onClick={() => placeOn({ kind: 'tableau', pile: pileIndex })}
                aria-label={`Column ${pileIndex + 1}`}
                role="group"
              >
                <span className="game-card is-slot kl-slot" />
                {pile.map((card, index) => {
                  const take: Take = { kind: 'tableau', pile: pileIndex, index }
                  const movable = card.up && !!taken(game, take)
                  const dragging = inMoving(drag?.from ?? null, pileIndex, index)
                  const order = dealOrder
                  dealOrder += 1
                  return (
                    <button
                      key={keyOf(card)}
                      type="button"
                      className="kl-card"
                      tabIndex={movable ? 0 : -1}
                      data-movable={movable || undefined}
                      data-hint={inMoving(hintFrom, pileIndex, index) || undefined}
                      data-drag={dragging || undefined}
                      data-drag-lead={
                        (dragging && drag?.from.kind === 'tableau' && drag.from.index === index) || undefined
                      }
                      style={{
                        top: `calc(var(--card-w) * ${ys[index]})`,
                        ...({
                          '--deal-x': pileIndex,
                          '--deal-y': ys[index],
                          '--deal-i': order,
                        } as CSSProperties),
                        ...(dragging ? dragStyle(false) : {}),
                      }}
                      aria-label={
                        card.up ? `Column ${pileIndex + 1}: ${cardName(card.rank, card.suit)}` : 'Face-down card'
                      }
                      onClick={(event) => {
                        event.stopPropagation()
                        if (card.up) pick(take)
                        else placeOn({ kind: 'tableau', pile: pileIndex })
                      }}
                      {...(movable ? dragHandlers(take) : {})}
                    >
                      <PlayingCard
                        rank={card.rank}
                        suit={card.suit}
                        up={card.up}
                        compact
                        selected={inMoving(sel, pileIndex, index)}
                      />
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
        <Confetti fire={fire} />
      </div>
    </GameShell>
  )
}
