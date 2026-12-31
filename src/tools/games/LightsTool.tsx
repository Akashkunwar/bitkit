import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Lightbulb, Undo2 } from 'lucide-react'
import { lightsCross, lightsLevel, lightsOut, solveLights, toggleLight } from '../../lib/games/lights'
import { isLightsKeep } from '../../lib/games/keep/tiles'
import { askFirst, GameShell, sfx, useGameWords, useKeys, useSavedGame, useSetting, type Phase } from './engine'
import { Confetti } from './puzzleArt'
import { focusCell, KEY_DIR, onControl, stepCursor } from './puzzleKit'

const SIZE = 5

type Game = { level: number; board: boolean[]; history: boolean[][]; moves: number; hints: number; par: number }

function load(level: number): Game {
  const board = lightsLevel(level, SIZE)
  return { level, board, history: [], moves: 0, hints: 0, par: solveLights(board, SIZE)?.length ?? 0 }
}

function rating(moves: number, par: number, hints: number): string {
  if (hints) return `Solved in ${moves} moves with ${hints} hint${hints > 1 ? 's' : ''}.`
  if (moves <= par) return `Perfect: ${moves} moves, the fewest possible.`
  if (moves <= par + 2) return `Solved in ${moves} moves, close to the best of ${par}.`
  return `Solved in ${moves} moves. It can be done in ${par}.`
}

export default function LightsTool() {
  const [atLevel, setAtLevel] = useSetting('lights', 'level', 1)
  const [unlocked, setUnlocked] = useSetting('lights', 'unlocked', 1)
  const [game, setGame] = useState<Game>(() => load(atLevel))
  const [hint, setHint] = useState(-1)
  const [hover, setHover] = useState(-1)
  const [cursor, setCursor] = useState(12)
  const [burst, setBurst] = useState(0)
  const boardRef = useRef<HTMLDivElement>(null)

  const solved = lightsOut(game.board)
  const phase: Phase = solved ? 'won' : 'playing'
  const lit = game.board.filter(Boolean).length
  const words = useGameWords()
  const saved = useSavedGame({
    id: 'lights',
    state:
      solved || !game.moves
        ? null
        : { level: game.level, board: game.board, history: game.history, moves: game.moves, hints: game.hints },
    on: game,
    valid: isLightsKeep,
    load: (kept) => {
      setAtLevel(kept.level)
      setGame({ ...kept, par: load(kept.level).par })
    },
    detail: (kept) => words.join(`${words.L('Level', 'लेवल')} ${kept.level}`, words.moves(kept.moves)),
  })

  const goTo = (level: number) => {
    const next = Math.max(1, level)
    setAtLevel(next)
    setGame(load(next))
    setHint(-1)
    setBurst(0)
  }

  const press = (index: number) => {
    if (solved) return
    setCursor(index)
    const board = toggleLight(game.board, index, SIZE)
    setGame({ ...game, board, history: [...game.history, game.board], moves: game.moves + 1 })
    if (hint >= 0) setHint(-1)
    if (lightsOut(board)) {
      sfx('win')
      setBurst((value) => value + 1)
      if (game.level >= unlocked) setUnlocked(game.level + 1)
    } else {
      sfx(board[index] ? 'flip' : 'blip', board[index] ? 1.1 : 0.8)
    }
  }

  const undo = () => {
    if (!game.history.length || solved) return
    setGame({
      ...game,
      board: game.history[game.history.length - 1],
      history: game.history.slice(0, -1),
      moves: game.moves - 1,
    })
    setHint(-1)
    sfx('whoosh')
  }

  /** Another level chosen while an unfinished one waits: play the chosen one. */
  const pickLevel = (level: number) => {
    saved.discard()
    goTo(level)
  }

  const showHint = () => {
    if (solved) return
    const plan = solveLights(game.board, SIZE)
    if (!plan?.length) return
    // Prefer a hinted cell near the cursor so the hint is easy to find.
    const pick = plan.slice().sort((a, b) => {
      const d = (i: number) =>
        Math.abs((i % SIZE) - (cursor % SIZE)) + Math.abs(Math.floor(i / SIZE) - Math.floor(cursor / SIZE))
      return d(a) - d(b)
    })[0]
    setHint(pick)
    setGame({ ...game, hints: game.hints + 1 })
    sfx('power')
  }

  useKeys((key, event) => {
    if (onControl(event)) return false
    const dir = KEY_DIR[key]
    if (dir) {
      const next = stepCursor(cursor, dir, SIZE, SIZE)
      setCursor(next)
      focusCell(boardRef.current, next)
      return true
    }
    if (key === 'h' || key === 'H') {
      showHint()
      return true
    }
    if (key === 'u' || key === 'U' || key === 'z' || key === 'Z' || key === 'Backspace') {
      undo()
      return true
    }
    if ((key === 'n' || key === 'N') && solved) {
      goTo(game.level + 1)
      return true
    }
    if ((key === ' ' || key === 'Enter') && !(event.target as HTMLElement | null)?.closest?.('.lo-board, button')) {
      press(cursor)
      return true
    }
    return false
  })

  const preview = hover >= 0 && !solved ? lightsCross(hover, SIZE) : []

  return (
    <GameShell
      id="lights"
      title="Switch Off"
      lede="Pressing a light flips it and its four neighbours. Turn the whole grid dark. Each level starts a little deeper."
      phase={phase}
      score={game.level}
      bestLabel="Top level"
      formatScore={(value) => `Level ${value}`}
      // A level is only reached once it is cleared, and starting it over is not a loss.
      scoreCounts={false}
      outcome={solved ? 'win' : null}
      saved={saved}
      share={() => ({
        lines: [
          `${words.L('Level', 'लेवल')} ${game.level}`,
          `${words.moves(game.moves)}, ${words.L('best possible', 'सबसे कम')} ${game.par}`,
          game.hints ? words.hints(game.hints) : null,
        ],
      })}
      result="banner"
      wonTitle={`Level ${game.level} cleared`}
      message={
        <>
          {rating(game.moves, game.par, game.hints)}{' '}
          <button type="button" className="btn btn-sm btn-primary" onClick={() => goTo(game.level + 1)}>
            Next level <ChevronRight size={14} aria-hidden="true" />
          </button>
        </>
      }
      onRestart={() => goTo(game.level)}
      maxWidth={480}
      hud={[
        { label: 'Level', value: game.level, tone: 'accent' },
        { label: 'Moves', value: game.moves },
        { label: 'Par', value: game.par },
      ]}
      help={[
        ['Click', 'press a light'],
        ['← ↑ → ↓', 'move (or WASD), Space presses'],
        ['H', 'hint'],
        ['U', 'undo'],
        ['N', 'next level once cleared'],
      ]}
      toolbar={
        <div className="pz-row">
          <div className="lo-levels" role="group" aria-label="Level">
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={() => askFirst(() => pickLevel(game.level - 1), { waiting: true })}
              disabled={game.level <= 1}
              aria-label="Previous level"
            >
              <ChevronLeft size={15} aria-hidden="true" />
            </button>
            <span>Level {game.level}</span>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={() => askFirst(() => pickLevel(game.level + 1), { waiting: true })}
              disabled={game.level >= unlocked}
              aria-label="Next level"
              title={game.level >= unlocked ? 'Clear this level to unlock the next' : undefined}
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
          <button type="button" className="btn btn-sm" onClick={undo} disabled={!game.history.length || solved}>
            <Undo2 size={14} aria-hidden="true" /> Undo
          </button>
          <button type="button" className="btn btn-sm" onClick={showHint} disabled={solved || saved.offer}>
            <Lightbulb size={14} aria-hidden="true" /> Hint
          </button>
        </div>
      }
    >
      <div className="pz-fit">
        <div
          ref={boardRef}
          className={solved ? 'game-board lo-board is-solved' : 'game-board lo-board'}
          role="grid"
          aria-label={`Switch Off, level ${game.level}, ${lit} lights on`}
          onPointerLeave={() => setHover(-1)}
        >
          {game.board.map((on, index) => (
            <button
              key={index}
              type="button"
              className="lo-cell"
              data-index={index}
              data-on={on || undefined}
              data-preview={preview.includes(index) || undefined}
              data-hint={index === hint || undefined}
              tabIndex={index === cursor ? 0 : -1}
              aria-pressed={on}
              aria-label={`Row ${Math.floor(index / SIZE) + 1}, column ${(index % SIZE) + 1}, ${on ? 'on' : 'off'}${index === hint ? ', hint' : ''}`}
              onPointerEnter={(event) => event.pointerType === 'mouse' && setHover(index)}
              onClick={() => press(index)}
            >
              <span className="lo-lamp" aria-hidden="true" />
            </button>
          ))}
        </div>
        <Confetti burst={burst} />
      </div>
    </GameShell>
  )
}
