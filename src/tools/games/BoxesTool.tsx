import { useState, type CSSProperties, type ReactNode } from 'react'
import { Segmented } from '../../components/Segmented'
import { bestBoxesEdge, freshBoxes, playBoxes, sides, type Boxes, type Edge } from '../../lib/games/boxes'
import { BOXES_SPEC } from '../../lib/games/boardSpecs'
import { isBoxesKeep } from '../../lib/games/keep/boards'
import { askFirst, buzz, GameShell, sfx, useGameWords, useKeys, useSafeColours, useSetting } from './engine'
import { ModeBar, StatusRow } from './BoardBar'
import { BoardPanel } from './BoardPanel'
import { recordHud, useBoardGame, useCpuTurn, useOutcome, type First, type Mode, isCpu, levelOf } from './boardKit'
import { useBoardTable } from './boardTable'

const COLOR = { 1: '#c9f150', 2: '#ff7a5c' } as const
const SAFE_COLOR = { 1: '#56b4e9', 2: '#e69f00' } as const
type Size = '3' | '4' | '5' | '6'

export default function BoxesTool() {
  const [mode, setMode] = useSetting<Mode>('boxes', 'mode', 'medium')
  const [first, setFirst] = useSetting<First>('boxes', 'first', 'you')
  const [size, setSize] = useSetting<Size>('boxes', 'size', '4')
  const n = Number(size) || 4
  const startTurn = (m: Mode, f: First): 1 | 2 => (f === 'cpu' && isCpu(m) ? 2 : 1)
  const startOpts = (m: Mode, f: First, size = n) => `${size}${startTurn(m, f)}`
  const [game, setGame] = useState<Boxes>(() => freshBoxes(n, startTurn(mode, first)))
  const [history, setHistory] = useState<Boxes[]>([])
  const [last, setLast] = useState<Edge | null>(null)
  const [streak, setStreak] = useState(0)
  const words = useGameWords()
  const { L } = words
  const safe = useSafeColours()
  const color = safe ? SAFE_COLOR : COLOR
  const colours: [string, string] = safe
    ? [L('Blue', 'नीला'), L('Orange', 'नारंगी')]
    : [L('Lime', 'हरा'), L('Coral', 'लाल')]

  const load = (kept: Boxes, steps: Boxes[] = []) => {
    // A game by link brings its own size.
    if (kept.n !== n) setSize(String(kept.n) as Size)
    setGame(kept)
    setHistory(steps)
    setLast(null)
    setStreak(0)
  }
  const table = useBoardTable({
    spec: BOXES_SPEC,
    mode,
    setMode,
    first,
    opts: startOpts(mode, first),
    me: 0,
    game,
    load,
    names: colours,
  })

  const vsCpu = isCpu(mode)
  const names = vsCpu ? { 1: L('You', 'आप'), 2: L('Computer', 'कंप्यूटर') } : { 1: colours[0], 2: colours[1] }
  const cpuTurn = vsCpu && !game.over && game.turn === 2
  const humanTurn = table.yours
  const [a, b] = game.score
  const { title, phase } = table
  const record = useOutcome('boxes', mode, table.toFile)

  const draw = (edge: Edge, byCpu: boolean) => {
    const next = playBoxes(game, edge.kind, edge.index)
    if (next === game) return
    table.note(edge.kind === 'h' ? edge.index : game.h.length + edge.index)
    if (!byCpu) setHistory((list) => [...list, game])
    const gained = next.score[game.turn - 1] - game.score[game.turn - 1]
    setLast(edge)
    setGame(next)
    if (gained) {
      setStreak((value) => value + gained)
      sfx('score', 1 + Math.min(streak, 8) * 0.06)
      buzz(12)
    } else {
      setStreak(0)
      sfx('place', byCpu ? 0.85 : 1)
    }
  }

  const { saved, shell } = useBoardGame({
    id: 'boxes',
    slot: size,
    mode,
    first,
    setFirst,
    game,
    history,
    table,
    startOpts,
    valid: isBoxesKeep(n),
    load,
    detail: (kept, words) => `${words.L('Boxes', 'डिब्बे')} ${kept.score[0]}–${kept.score[1]}`,
    line: (words) => `${words.L('Boxes', 'डिब्बे')} ${a}–${b}`,
  })

  useCpuTurn(
    cpuTurn && !saved.offer,
    game,
    () => {
      const edge = bestBoxesEdge(game, levelOf(mode))
      if (edge) draw(edge, true)
    },
    last && game.turn === 2 && streak > 0 ? 380 : 560,
  )

  const restart = (nextMode = mode, nextFirst = first, nextSize = n) => {
    setGame(freshBoxes(nextSize, startTurn(nextMode, nextFirst)))
    table.begin(startOpts(nextMode, nextFirst, nextSize), nextMode, nextFirst)
    setHistory([])
    setLast(null)
    setStreak(0)
  }

  const undo = () => {
    const previous = history[history.length - 1]
    if (!previous || !table.canUndo || (vsCpu && game.over)) return
    table.cut(previous)
    setHistory(history.slice(0, -1))
    setGame(previous)
    setLast(null)
    setStreak(0)
    sfx('whoosh')
  }

  useKeys((key) => {
    if (key === 'u' || key === 'U') {
      undo()
      return true
    }
    if (key === 'h' || key === 'H') {
      table.hint.ask()
      return true
    }
  })

  const mover = names[game.turn]
  const status =
    table.status ??
    (game.over
      ? `${title} ${a}–${b}`
      : cpuTurn
        ? streak > 0
          ? L('The computer closed a box and goes again…', 'कंप्यूटर ने डिब्बा बनाया, फिर उसकी चाल…')
          : L('Computer is thinking…', 'कंप्यूटर सोच रहा है…')
        : streak > 0 && last
          ? table.side !== null
            ? L('Box! Go again.', 'डिब्बा बना! फिर चलें।')
            : L(`Box for ${mover}, go again`, `${mover} का डिब्बा, फिर चलें`)
          : table.linked
            ? L(`Your move. You are ${mover}.`, `आपकी चाल। आपका रंग ${mover} है।`)
            : vsCpu
              ? L('Your move. Close a box to go again.', 'आपकी चाल। डिब्बा बनाएँ तो फिर चाल मिलेगी।')
              : L(`${mover} to move`, `${mover} की चाल`))

  const cells: ReactNode[] = []
  const span = 2 * n + 1
  for (let r = 0; r < span; r += 1) {
    for (let c = 0; c < span; c += 1) {
      const key = `${r}-${c}`
      if (r % 2 === 0 && c % 2 === 0) {
        cells.push(<span key={key} className="bx-dot" />)
      } else if (r % 2 === 1 && c % 2 === 1) {
        const box = ((r - 1) / 2) * n + (c - 1) / 2
        const owner = game.owner[box]
        const hot = humanTurn && !owner && sides(game, box) === 3
        cells.push(
          <span
            key={key}
            className="bx-box"
            data-owner={owner || undefined}
            data-hot={hot || undefined}
            role={owner ? 'img' : undefined}
            aria-label={owner ? L(`Box: ${names[owner as 1 | 2]}`, `डिब्बा: ${names[owner as 1 | 2]}`) : undefined}
          >
            {owner ? <i>{vsCpu ? (owner === 1 ? L('Y', 'आ') : L('C', 'कं')) : owner}</i> : null}
          </span>,
        )
      } else {
        const kind: 'h' | 'v' = r % 2 === 0 ? 'h' : 'v'
        const index = kind === 'h' ? (r / 2) * n + (c - 1) / 2 : ((r - 1) / 2) * (n + 1) + c / 2
        const by = (kind === 'h' ? game.h : game.v)[index]
        const isLast = last?.kind === kind && last.index === index
        const row = kind === 'h' ? r / 2 + 1 : (r - 1) / 2 + 1
        const col = kind === 'h' ? (c - 1) / 2 + 1 : c / 2 + 1
        cells.push(
          <button
            key={key}
            type="button"
            className="bx-edge"
            data-kind={kind}
            data-by={by || undefined}
            data-last={isLast || undefined}
            data-turn={humanTurn && !by ? game.turn : undefined}
            data-mark={table.marks.get(kind === 'h' ? index : game.h.length + index)}
            disabled={!!by || !humanTurn}
            aria-label={L(
              `${kind === 'h' ? 'Horizontal' : 'Vertical'} line, row ${row}, column ${col}${by ? ', drawn' : ''}`,
              `${kind === 'h' ? 'आड़ी' : 'खड़ी'} रेखा, पंक्ति ${row}, कॉलम ${col}${by ? ', खिंची हुई' : ''}`,
            )}
            onClick={() => draw({ kind, index }, false)}
          />,
        )
      }
    }
  }

  return (
    <GameShell
      id={`boxes.${mode}`}
      title="Dots and Boxes"
      lede="Take turns drawing a line between two dots. Close a box to claim it and move again. Most boxes wins."
      phase={phase}
      bestMode="none"
      {...shell}
      result="banner"
      overTitle={title}
      wonTitle={title}
      message={L(`${a}–${b} in boxes.`, `डिब्बे ${a}–${b}.`)}
      hud={
        mode !== 'friend'
          ? recordHud(record)
          : [
              { label: colours[0], value: a, tone: 'accent' },
              { label: colours[1], value: b },
            ]
      }
      onRestart={() => restart()}
      maxWidth={560}
      help={[
        [L('Click', 'क्लिक'), L('draw a line', 'रेखा खींचें')],
        ['Tab', L('move between lines', 'रेखाओं में घूमें')],
        ['U', words.L('undo', 'पिछली चाल वापस')],
        ['H', words.L('hint', 'संकेत')],
      ]}
      toolbar={
        <ModeBar
          byLink
          mode={mode}
          first={first}
          onMode={(value) =>
            askFirst(
              () => {
                setMode(value)
                restart(value, first)
              },
              // Each opponent and board size keeps an unfinished game of its own.
              { lost: value === mode },
            )
          }
          onFirst={(value) =>
            askFirst(() => {
              setFirst(value)
              restart(mode, value)
            })
          }
        >
          <Segmented
            label={L('Board', 'बोर्ड')}
            value={size}
            onChange={(value) =>
              askFirst(
                () => {
                  setSize(value)
                  restart(mode, first, Number(value))
                },
                { lost: value === size },
              )
            }
            options={[
              { value: '3', label: '3×3' },
              { value: '4', label: '4×4' },
              { value: '5', label: '5×5' },
              { value: '6', label: '6×6' },
            ]}
          />
        </ModeBar>
      }
    >
      <StatusRow
        table={table}
        color={game.over ? undefined : color[game.turn]}
        thinking={cpuTurn}
        onUndo={undo}
        canUndo={history.length > 0 && !(vsCpu && game.over)}
        extra={
          <span className="board-tally" aria-label={`${names[1]} ${a}, ${names[2]} ${b}`}>
            <i style={{ background: color[1] }} />
            {a}
            <i style={{ background: color[2] }} />
            {b}
          </span>
        }
      >
        {status}
      </StatusRow>
      <div className="bx-board" data-over={game.over || undefined} style={{ '--n': n } as CSSProperties}>
        {cells}
      </div>
      <BoardPanel table={table} />
    </GameShell>
  )
}
