import { useRef, useState, type CSSProperties } from 'react'
import { Undo2 } from 'lucide-react'
import {
  freshPegs,
  jumpedOver,
  PEG_COLS,
  PEG_START,
  pegRating,
  pegsLeft,
  pegsStuck,
  pegTargets,
} from '../../lib/games/pegs'
import { isPegsKeep } from '../../lib/games/keep/tiles'
import { shareGrid } from '../../lib/games/share'
import { GameShell, sfx, useGameWords, useKeys, useSavedGame, type Phase } from './engine'
import { Confetti } from './puzzleArt'
import { focusCell, KEY_DIR, onControl, stepCursor } from './puzzleKit'

type Jump = { from: number; over: number; to: number; n: number }

/** `again`: this game got stuck once and was taken back, so it is not counted twice. */
type Game = { cells: string[]; selected: number; history: string[][]; last: Jump | null; again?: boolean }

function fresh(): Game {
  return { cells: freshPegs().cells, selected: -1, history: [], last: null }
}

export default function PegsTool() {
  const [game, setGame] = useState<Game>(fresh)
  const [cursor, setCursor] = useState(17)
  const [denied, setDenied] = useState({ index: -1, n: 0 })
  const [burst, setBurst] = useState(0)
  const boardRef = useRef<HTMLDivElement>(null)

  const { cells, selected } = game
  const left = pegsLeft(cells)
  const stuck = pegsStuck(cells)
  const phase: Phase = left === 1 ? 'won' : stuck ? 'over' : 'playing'
  const targets = selected >= 0 ? pegTargets(cells, selected) : []
  const moves = game.history.length
  const words = useGameWords()
  const saved = useSavedGame({
    id: 'pegs',
    state: phase !== 'playing' || !moves ? null : { cells, history: game.history },
    on: cells,
    valid: isPegsKeep,
    load: (kept) => setGame({ cells: kept.cells, selected: -1, history: kept.history, last: null }),
    detail: (kept) => `${pegsLeft(kept.cells)} ${words.L('pegs left', 'खूँटियाँ बची हैं')}`,
  })

  const jump = (from: number, to: number) => {
    const over = jumpedOver(from, to)
    const next = cells.slice()
    next[from] = 'O'
    next[over] = 'O'
    next[to] = '*'
    const n = (game.last?.n ?? 0) + 1
    setGame({ ...game, cells: next, selected: -1, history: [...game.history, cells], last: { from, over, to, n } })
    const remaining = pegsLeft(next)
    if (remaining === 1) {
      sfx('win')
      setBurst((value) => value + 1)
    } else if (pegsStuck(next)) {
      sfx('lose')
    } else {
      sfx('place', 0.9 + (PEG_START - remaining) / 60)
    }
  }

  const choose = (index: number) => {
    if (phase !== 'playing' || cells[index] === '.') return
    setCursor(index)
    if (selected >= 0 && targets.includes(index)) {
      jump(selected, index)
      return
    }
    if (cells[index] === '*') {
      if (index === selected) {
        setGame({ ...game, selected: -1 })
        sfx('move')
        return
      }
      const options = pegTargets(cells, index)
      if (!options.length) {
        setDenied({ index, n: denied.n + 1 })
        sfx('error')
        return
      }
      setGame({ ...game, selected: index })
      sfx('select')
      return
    }
    if (selected >= 0) {
      setDenied({ index, n: denied.n + 1 })
      sfx('error')
    }
  }

  const undo = () => {
    if (!game.history.length) return
    setGame({
      cells: game.history[game.history.length - 1],
      selected: -1,
      history: game.history.slice(0, -1),
      last: null,
      again: phase !== 'playing' || game.again,
    })
    sfx('whoosh')
  }

  const restart = () => {
    setGame(fresh())
    setBurst(0)
  }

  useKeys((key, event) => {
    if (onControl(event)) return false
    const dir = KEY_DIR[key]
    if (dir) {
      let next = cursor
      // Skip the cut-off corners of the cross.
      for (let step = 0; step < PEG_COLS; step += 1) {
        const moved = stepCursor(next, dir, PEG_COLS, PEG_COLS)
        if (moved === next) break
        next = moved
        if (cells[next] !== '.') break
      }
      if (cells[next] !== '.') {
        setCursor(next)
        focusCell(boardRef.current, next)
      }
      return true
    }
    if (key === 'u' || key === 'U' || key === 'z' || key === 'Z' || key === 'Backspace') {
      undo()
      return true
    }
    if (key === 'Escape' && selected >= 0) {
      setGame({ ...game, selected: -1 })
      return true
    }
    if ((key === ' ' || key === 'Enter') && !(event.target as HTMLElement | null)?.closest?.('button')) {
      choose(cursor)
      return true
    }
    return false
  })

  const last = game.last

  return (
    <GameShell
      id="pegs"
      title="Peg Solitaire"
      lede="Jump a peg over its neighbour into an empty hole; the jumped peg comes off. Finish with one peg, ideally in the centre."
      phase={phase}
      score={PEG_START - left}
      bestLabel="Fewest left"
      formatScore={(value) => String(PEG_START - value)}
      saved={saved}
      outcome={game.again ? null : undefined}
      share={() => ({
        lines: [
          left === 1
            ? words.L('One peg left', 'एक ही खूँटी बची')
            : `${left} ${words.L('pegs left', 'खूँटियाँ बची हैं')}`,
        ],
        grid: shareGrid(
          Array.from({ length: PEG_COLS }, (_, row) => cells.slice(row * PEG_COLS, (row + 1) * PEG_COLS)),
          { '.': '\u2B1B', O: '\u26AA', '*': '\u{1F7E2}' },
        ),
      })}
      result="banner"
      wonTitle="Solved"
      overTitle="No jumps left"
      message={pegRating(cells)}
      onRestart={restart}
      maxWidth={520}
      hud={[
        { label: 'Pegs', value: left, tone: 'accent' },
        { label: 'Moves', value: moves },
      ]}
      help={[
        ['Click', 'pick a peg, then a glowing hole'],
        ['← ↑ → ↓', 'move (or WASD), Space picks'],
        ['U', 'undo'],
      ]}
      toolbar={
        <button type="button" className="btn btn-sm" onClick={undo} disabled={!moves} title="Undo (U)">
          <Undo2 size={14} aria-hidden="true" /> Undo
        </button>
      }
    >
      <div className="pz-fit">
        <div
          ref={boardRef}
          className="pg-board"
          role="grid"
          aria-label={`Peg board, ${left} pegs`}
          data-ended={phase !== 'playing' || undefined}
        >
          {cells.map((cell, index) => {
            if (cell === '.') return <span key={index} className="pg-void" aria-hidden="true" />
            const landing = last && last.to === index
            const isTarget = targets.includes(index)
            const row = Math.floor(index / PEG_COLS)
            const col = index % PEG_COLS
            return (
              <button
                key={index}
                type="button"
                className="pg-hole"
                data-index={index}
                data-target={isTarget || undefined}
                data-selected={index === selected || undefined}
                data-centre={index === 24 || undefined}
                data-denied={denied.index === index ? (denied.n % 2 ? 'a' : 'b') : undefined}
                tabIndex={index === cursor ? 0 : -1}
                aria-label={`Row ${row + 1}, column ${col + 1}, ${cell === '*' ? 'peg' : 'empty'}${index === selected ? ', selected' : ''}${isTarget ? ', can jump here' : ''}`}
                onClick={() => choose(index)}
              >
                {cell === '*' ? (
                  <span
                    key={landing ? `land-${last.n}` : 'peg'}
                    className={landing ? 'pg-slot is-landing' : 'pg-slot'}
                    style={
                      landing
                        ? ({
                            '--dx': (last.from % PEG_COLS) - col,
                            '--dy': Math.floor(last.from / PEG_COLS) - row,
                          } as CSSProperties)
                        : undefined
                    }
                  >
                    <span className="pg-peg" />
                  </span>
                ) : null}
                {cell !== '*' && last && last.over === index ? (
                  <span key={`gone-${last.n}`} className="pg-slot is-gone">
                    <span className="pg-peg" />
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
        <Confetti burst={burst} />
      </div>
    </GameShell>
  )
}
