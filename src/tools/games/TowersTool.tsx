import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { Undo2 } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { canMoveDisc, freshTowers, minTowerMoves, moveDisc } from '../../lib/games/towers'
import { isTowersKeep } from '../../lib/games/keep/tiles'
import {
  askFirst,
  formatTime,
  GameShell,
  sfx,
  useGameWords,
  useKeys,
  useSavedGame,
  useSetting,
  useStopwatch,
  type Phase,
} from './engine'
import { Confetti } from './puzzleArt'
import { onControl } from './puzzleKit'

type Discs = '3' | '4' | '5' | '6' | '7' | '8'

/** `from` is the time already on the clock when a saved game carries on. */
type Game = { id: number; n: number; pegs: number[][]; history: number[][][]; from: number }

type Drag = { from: number; id: number; x: number; y: number; moved: boolean; px: number; py: number }

const PEG_NAMES = ['left', 'middle', 'right']

let nextId = 1

function fresh(n: number): Game {
  return { id: nextId++, n, pegs: freshTowers(n).pegs, history: [], from: 0 }
}

export default function TowersTool() {
  const [discSetting, setDiscs] = useSetting<Discs>('towers', 'discs', '4')
  const [game, setGame] = useState<Game>(() => fresh(Number(discSetting)))
  const [held, setHeld] = useState(-1)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [denied, setDenied] = useState({ peg: -1, n: 0, text: '' })
  const [burst, setBurst] = useState(0)
  const boardRef = useRef<HTMLDivElement>(null)
  const dropped = useRef(false)

  const { n, pegs } = game
  const moves = game.history.length
  const won = pegs[2].length === n
  const phase: Phase = won ? 'won' : 'playing'
  const seconds = useStopwatch(moves > 0 && !won, game.id, game.from)
  const least = minTowerMoves(n)
  const words = useGameWords()
  const saved = useSavedGame({
    id: `towers.${n}`,
    state: won || !moves ? null : { pegs, history: game.history, seconds },
    on: game,
    valid: isTowersKeep(n),
    load: (kept) => {
      setGame({ id: nextId++, n, pegs: kept.pegs, history: kept.history, from: kept.seconds })
      setHeld(-1)
    },
    detail: (kept) => words.join(words.moves(kept.history.length), words.time(kept.seconds)),
  })

  const restart = (count = n) => {
    setGame(fresh(count))
    setHeld(-1)
    setDrag(null)
    setDenied({ peg: -1, n: 0, text: '' })
    setBurst(0)
  }

  const tryMove = (from: number, to: number): boolean => {
    if (from === to) {
      setHeld(-1)
      sfx('move', 0.8)
      return true
    }
    if (!canMoveDisc(pegs, from, to)) {
      const disc = pegs[from][pegs[from].length - 1]
      const top = pegs[to][pegs[to].length - 1]
      setDenied({ peg: to, n: denied.n + 1, text: `Disc ${disc} can’t go on the smaller disc ${top}.` })
      sfx('error')
      return false
    }
    const next = moveDisc(pegs, from, to)
    setGame({ ...game, pegs: next, history: [...game.history, pegs] })
    setHeld(-1)
    setDenied({ peg: -1, n: denied.n, text: '' })
    if (next[2].length === n) {
      sfx('win')
      setBurst((value) => value + 1)
    } else {
      sfx('drop', 0.8 + (n - (next[to][next[to].length - 1] ?? 1)) / (n * 2))
    }
    return true
  }

  const choose = (peg: number) => {
    if (won) return
    if (held < 0) {
      if (!pegs[peg].length) {
        sfx('tick', 0.6)
        return
      }
      setHeld(peg)
      setDenied({ peg: -1, n: denied.n, text: '' })
      sfx('select')
      return
    }
    tryMove(held, peg)
  }

  const undo = () => {
    if (!game.history.length || won) return
    setGame({ ...game, pegs: game.history[game.history.length - 1], history: game.history.slice(0, -1) })
    setHeld(-1)
    sfx('whoosh')
  }

  useKeys((key, event) => {
    if (onControl(event)) return false
    if (key === '1' || key === '2' || key === '3') {
      choose(Number(key) - 1)
      return true
    }
    if (key === 'u' || key === 'U' || key === 'z' || key === 'Z' || key === 'Backspace') {
      undo()
      return true
    }
    if (key === 'Escape' && held >= 0) {
      setHeld(-1)
      return true
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'a' || key === 'A' || key === 'd' || key === 'D') {
      const pegsEls = boardRef.current?.querySelectorAll<HTMLButtonElement>('.th-peg')
      const focused = Array.from(pegsEls ?? []).indexOf(document.activeElement as HTMLButtonElement)
      const step = key === 'ArrowLeft' || key === 'a' || key === 'A' ? -1 : 1
      const from = focused >= 0 ? focused : held >= 0 ? held : 0
      pegsEls?.[(from + step + 3) % 3]?.focus({ preventScroll: true })
      return true
    }
    return false
  })

  const pegAt = (clientX: number) => {
    const box = boardRef.current?.getBoundingClientRect()
    if (!box) return -1
    return Math.max(0, Math.min(2, Math.floor(((clientX - box.left) / box.width) * 3)))
  }

  const onDown = (event: ReactPointerEvent, peg: number) => {
    if (won || event.button > 0 || !pegs[peg].length || (held >= 0 && held !== peg)) return
    const box = boardRef.current?.getBoundingClientRect()
    if (!box) return
    setDrag({
      from: peg,
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      px: event.clientX - box.left,
      py: box.bottom - event.clientY,
    })
  }

  const onMove = (event: ReactPointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return
    const box = boardRef.current?.getBoundingClientRect()
    if (!box) return
    const moved = drag.moved || Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6
    if (moved && !drag.moved) {
      boardRef.current?.setPointerCapture?.(event.pointerId)
      setHeld(drag.from)
      sfx('select')
    }
    setDrag({ ...drag, moved, px: event.clientX - box.left, py: box.bottom - event.clientY })
  }

  const onUp = (event: ReactPointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return
    setDrag(null)
    if (!drag.moved) return
    // Swallow the click the drop would fire, so a drop is not also a pick.
    dropped.current = true
    const to = pegAt(event.clientX)
    if (!tryMove(drag.from, to)) setHeld(-1)
  }

  // Where each disc sits: index in its pile, or lifted above the peg when held.
  const discs: Array<{ size: number; peg: number; level: number; top: boolean }> = []
  pegs.forEach((pile, peg) =>
    pile.forEach((size, level) => discs.push({ size, peg, level, top: level === pile.length - 1 })),
  )
  discs.sort((a, b) => a.size - b.size)

  const message = won
    ? moves === least
      ? `Perfect: ${moves} moves, the minimum, in ${formatTime(seconds)}.`
      : `Solved in ${moves} moves and ${formatTime(seconds)}. The minimum is ${least}.`
    : undefined

  return (
    <GameShell
      id={`towers.${n}`}
      title="Tower of Hanoi"
      lede="Move the whole stack to the right-hand peg, one disc at a time. A disc may only sit on a larger one."
      phase={phase}
      score={seconds}
      bestMode="low"
      bestLabel="Best time"
      formatScore={formatTime}
      saved={saved}
      share={() => ({
        mode: `${n} ${words.L('discs', 'डिस्क')}`,
        lines: [`${words.moves(moves)}, ${words.L('best possible', 'सबसे कम')} ${least}`, words.time(seconds)],
      })}
      result="banner"
      wonTitle="Tower moved"
      message={message}
      onRestart={() => restart()}
      maxWidth={620}
      hud={[
        { label: 'Moves', value: moves, tone: 'accent' },
        { label: 'Minimum', value: least },
        { label: 'Time', value: formatTime(seconds) },
      ]}
      help={[
        ['Click', 'pick up a disc, then click a peg'],
        ['Drag', 'move a disc'],
        ['1 2 3', 'pick or drop on a peg'],
        ['U', 'undo'],
      ]}
      toolbar={
        <>
          <Segmented
            label="Discs"
            value={String(n) as Discs}
            onChange={(value) =>
              askFirst(
                () => {
                  setDiscs(value)
                  restart(Number(value))
                },
                // Each number of discs keeps an unfinished game of its own.
                { lost: value === String(n) },
              )
            }
            options={(['3', '4', '5', '6', '7', '8'] as const).map((value) => ({ value, label: value }))}
          />
          <button type="button" className="btn btn-sm" onClick={undo} disabled={!moves || won} title="Undo (U)">
            <Undo2 size={14} aria-hidden="true" /> Undo
          </button>
        </>
      }
    >
      <div className="pz-fit">
        <div
          ref={boardRef}
          className={won ? 'th-board is-won' : 'th-board'}
          style={{ '--n': n } as CSSProperties}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => {
            setDrag(null)
            setHeld(-1)
          }}
        >
          {[0, 1, 2].map((peg) => (
            <button
              key={peg}
              type="button"
              className="th-peg"
              data-held={held === peg || undefined}
              data-goal={peg === 2 || undefined}
              data-denied={denied.peg === peg ? (denied.n % 2 ? 'a' : 'b') : undefined}
              aria-label={`${PEG_NAMES[peg]} peg (${peg + 1}), ${pegs[peg].length ? `discs ${pegs[peg].join(', ')} from the bottom` : 'empty'}${held === peg ? ', disc lifted' : ''}`}
              onPointerDown={(event) => onDown(event, peg)}
              onClick={() => {
                if (dropped.current) {
                  dropped.current = false
                  return
                }
                choose(peg)
              }}
            >
              <span className="th-rod" aria-hidden="true" />
              <span className="th-key" aria-hidden="true">
                {peg + 1}
              </span>
            </button>
          ))}
          <div className="th-layer" aria-hidden="true">
            {discs.map((disc) => {
              const lifted = held === disc.peg && disc.top
              const dragging = lifted && drag?.moved
              const style = {
                '--size': disc.size,
                '--peg': disc.peg,
                '--level': lifted ? n + 1.4 : disc.level,
                '--hue': 78 - ((disc.size - 1) / Math.max(1, n - 1)) * 100,
              } as CSSProperties
              if (dragging && drag) {
                ;(style as Record<string, string>).left = `${drag.px}px`
                ;(style as Record<string, string>).bottom = `${drag.py}px`
              }
              return (
                <span
                  key={`${game.id}-${disc.size}`}
                  className="th-disc"
                  data-lifted={lifted || undefined}
                  data-drag={dragging || undefined}
                  style={style}
                >
                  {disc.size}
                </span>
              )
            })}
          </div>
          <span className="th-base" aria-hidden="true" />
        </div>
        <Confetti burst={burst} />
      </div>
      <p className="th-status" aria-live="polite">
        {denied.text ||
          (won
            ? ''
            : held >= 0
              ? `Disc ${pegs[held][pegs[held].length - 1]} lifted. Choose a peg.`
              : 'Pick up the top disc of any peg.')}
      </p>
    </GameShell>
  )
}
