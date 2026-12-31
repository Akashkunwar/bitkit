import { useRef, useState, type CSSProperties } from 'react'
import { Check } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { mulberry32 } from '../../lib/games/random'
import { arrowTarget, fifteenSolved, freshFifteen, slideCount, slideFifteen } from '../../lib/games/fifteen'
import { isFifteenKeep } from '../../lib/games/keep/tiles'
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
import { KEY_DIR, onControl } from './puzzleKit'

type Size = '3' | '4' | '5'

/** `from` is the time already on the clock when a saved game carries on. */
type Game = { id: number; size: number; tiles: number[]; moves: number; from: number }

let nextId = 1

function deal(size: number): Game {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0
  return { id: nextId++, size, tiles: freshFifteen(mulberry32(seed), size), moves: 0, from: 0 }
}

const NAMES: Record<Size, string> = { '3': '8 Puzzle', '4': '15 Puzzle', '5': '24 Puzzle' }

export default function FifteenTool() {
  const [sizeSetting, setSize] = useSetting<Size>('fifteen', 'size', '4')
  const [game, setGame] = useState<Game>(() => deal(Number(sizeSetting)))
  const [burst, setBurst] = useState(0)
  const swiped = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null)

  const { size, tiles } = game
  const solved = fifteenSolved(tiles)
  const phase: Phase = solved ? 'won' : 'playing'
  const seconds = useStopwatch(game.moves > 0 && !solved, game.id, game.from)
  const words = useGameWords()
  const saved = useSavedGame({
    id: `fifteen.${size}`,
    state: solved || !game.moves ? null : { tiles, moves: game.moves, seconds },
    on: game,
    valid: isFifteenKeep(size),
    load: (kept) => setGame({ id: nextId++, size, tiles: kept.tiles, moves: kept.moves, from: kept.seconds }),
    detail: (kept) => words.join(words.moves(kept.moves), words.time(kept.seconds)),
  })

  const restart = (next = size) => {
    setGame(deal(next))
    setBurst(0)
  }

  const slide = (index: number) => {
    if (solved || index < 0) return
    const count = slideCount(tiles, index)
    if (!count) {
      sfx('tick', 0.6)
      return
    }
    const next = slideFifteen(tiles, index)
    setGame({ ...game, tiles: next, moves: game.moves + count })
    if (fifteenSolved(next)) {
      sfx('win')
      setBurst((value) => value + 1)
    } else {
      sfx(count > 1 ? 'whoosh' : 'move', 0.9 + Math.random() * 0.2)
    }
  }

  useKeys((key, event) => {
    if (onControl(event)) return false
    const dir = KEY_DIR[key]
    if (!dir) return false
    slide(arrowTarget(tiles, dir))
    return true
  })

  // Positions by tile number, so each tile keeps its element and slides.
  const where = new Map<number, number>()
  tiles.forEach((tile, index) => where.set(tile, index))
  const blank = tiles.indexOf(0)
  const placed = tiles.filter((tile, index) => tile && tile === index + 1).length

  return (
    <GameShell
      id={`fifteen.${size}`}
      title="15 Puzzle"
      lede="Slide the tiles into order, 1 in the top left and the gap in the bottom right. Click any tile in line with the gap to slide a whole row."
      phase={phase}
      score={seconds}
      bestMode="low"
      bestLabel="Best time"
      formatScore={formatTime}
      saved={saved}
      share={() => ({
        mode: `${size} × ${size}`,
        lines: [words.L('Solved', 'हल हो गया'), words.moves(game.moves), words.time(seconds)],
      })}
      result="banner"
      wonTitle="Solved"
      message={`${NAMES[String(size) as Size]} in ${game.moves} moves and ${formatTime(seconds)}.`}
      onRestart={() => restart()}
      maxWidth={size === 3 ? 420 : size === 4 ? 500 : 560}
      hud={[
        { label: 'Moves', value: game.moves, tone: 'accent' },
        { label: 'Time', value: formatTime(seconds) },
        { label: 'In place', value: `${placed}/${size * size - 1}` },
      ]}
      help={[
        ['Click', 'slide a tile (or a row of tiles) into the gap'],
        ['← ↑ → ↓', 'push the tile beside the gap (or WASD)'],
        ['Swipe', 'push on a phone'],
      ]}
      toolbar={
        <Segmented
          label="Size"
          value={String(size) as Size}
          onChange={(value) =>
            askFirst(
              () => {
                setSize(value)
                restart(Number(value))
              },
              // Each size keeps an unfinished game of its own.
              { lost: value === String(size) },
            )
          }
          options={[
            { value: '3', label: '3 × 3' },
            { value: '4', label: '4 × 4' },
            { value: '5', label: '5 × 5' },
          ]}
        />
      }
    >
      <div className="pz-fit">
        <div
          className={solved ? 'fx-board is-solved' : 'fx-board'}
          style={{ '--n': size } as CSSProperties}
          role="grid"
          aria-label={`${NAMES[String(size) as Size]}, ${size} by ${size}`}
          onPointerDown={(event) => {
            swiped.current = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false }
          }}
          onPointerUp={(event) => {
            const start = swiped.current
            if (!start || start.id !== event.pointerId) return
            const dx = event.clientX - start.x
            const dy = event.clientY - start.y
            if (Math.hypot(dx, dy) < 24) return
            start.moved = true
            slide(
              arrowTarget(tiles, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'),
            )
          }}
        >
          {Array.from({ length: size * size - 1 }, (_, i) => {
            const tile = i + 1
            const index = where.get(tile) ?? 0
            const row = Math.floor(index / size)
            const col = index % size
            const movable = !solved && slideCount(tiles, index) > 0
            return (
              <button
                key={`${game.id}-${tile}`}
                type="button"
                className="fx-tile"
                data-home={index === tile - 1 || undefined}
                data-movable={movable || undefined}
                style={{ '--r': row, '--c': col } as CSSProperties}
                aria-label={`Tile ${tile}, row ${row + 1}, column ${col + 1}${movable ? ', can slide' : ''}`}
                onClick={() => {
                  if (swiped.current?.moved) {
                    swiped.current = null
                    return
                  }
                  slide(index)
                }}
              >
                {tile}
              </button>
            )
          })}
          {solved ? (
            <div
              className="fx-tile is-last"
              style={{ '--r': Math.floor(blank / size), '--c': blank % size } as CSSProperties}
              aria-hidden="true"
            >
              <Check size="45%" strokeWidth={3} />
            </div>
          ) : null}
        </div>
        <Confetti burst={burst} />
      </div>
    </GameShell>
  )
}
