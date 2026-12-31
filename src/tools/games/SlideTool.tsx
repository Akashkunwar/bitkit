import { useRef, useState, type CSSProperties } from 'react'
import { Undo2 } from 'lucide-react'
import { mulberry32 } from '../../lib/games/random'
import { isSlideKeep, settleTiles, type SlideRun as Run } from '../../lib/games/keep/tiles'
import { shareGrid } from '../../lib/games/share'
import { movesLeft, slideTiles, spawnTileAt, tilesToGrid, type Dir, type Tile } from '../../lib/games/slide'
import { buzz, GameShell, sfx, useGameWords, useKeys, useSavedGame, type Phase } from './engine'
import { Confetti } from './puzzleArt'
import { KEY_DIR, onControl } from './puzzleKit'

const SIZE = 4
const GOAL = 2048

/** Squares that warm up as the numbers grow, for the shared result. */
const LOOK: Record<number, string> = {
  2: '\u2B1C',
  4: '\u2B1C',
  8: '\u{1F7E8}',
  16: '\u{1F7E8}',
  32: '\u{1F7E7}',
  64: '\u{1F7E7}',
  128: '\u{1F7E5}',
  256: '\u{1F7E5}',
  512: '\u{1F7EA}',
  1024: '\u{1F7E6}',
  2048: '\u{1F7E9}',
}

function deal(seed: number): Run {
  const rand = mulberry32(seed)
  let tiles: Tile[] = []
  tiles = spawnTileAt(tiles, rand, 1, SIZE).tiles
  tiles = spawnTileAt(tiles, rand, 2, SIZE).tiles
  return {
    tiles,
    score: 0,
    seed: Math.floor(rand() * 1_000_000_000),
    nextId: 3,
    moves: 0,
    over: false,
    won: false,
    onward: false,
  }
}

function topTile(tiles: Tile[]): number {
  return tiles.reduce((max, tile) => (tile.kind === 'gone' ? max : Math.max(max, tile.value)), 0)
}

function newSeed() {
  return (Date.now() ^ Math.floor(Math.random() * 1e9)) % 1_000_000_000
}

export default function SlideTool() {
  const [run, setRun] = useState<Run>(() => deal(newSeed()))
  const [prev, setPrev] = useState<Run | null>(null)
  const [gain, setGain] = useState({ amount: 0, key: 0 })
  const [bump, setBump] = useState(0)
  const [burst, setBurst] = useState(0)
  const boardRef = useRef<HTMLDivElement>(null)
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null)

  const blocked = run.over || (run.won && !run.onward)
  const phase: Phase = run.over ? 'over' : run.won && !run.onward ? 'won' : 'playing'
  const words = useGameWords()
  const saved = useSavedGame({
    id: 'slide',
    state: run.over || !run.moves ? null : { run: settleTiles(run), prev: prev && settleTiles(prev) },
    on: run,
    valid: isSlideKeep,
    load: (kept) => {
      // Coming back to a board that made 2048 means playing on.
      setRun({ ...kept.run, onward: kept.run.won })
      setPrev(kept.prev)
    },
    settled: ({ run: kept }) => kept.won || !!kept.again,
    detail: ({ run: kept }) => words.join(`${words.L('Score', 'स्कोर')} ${kept.score}`, words.moves(kept.moves)),
  })

  const move = (dir: Dir) => {
    if (blocked) return
    const slid = slideTiles(run.tiles, dir, run.nextId, SIZE)
    if (!slid.moved) {
      sfx('tick', 0.7)
      setBump((value) => value + 1)
      return
    }
    const rand = mulberry32(run.seed)
    const spawned = spawnTileAt(slid.tiles, rand, slid.nextId, SIZE)
    const grid = tilesToGrid(spawned.tiles, SIZE)
    const before = topTile(run.tiles)
    const top = topTile(spawned.tiles)
    const reached = !run.won && top >= GOAL
    const next: Run = {
      tiles: spawned.tiles,
      score: run.score + slid.score,
      seed: Math.floor(rand() * 1_000_000_000),
      nextId: slid.nextId + 1,
      moves: run.moves + 1,
      won: run.won || reached,
      onward: run.onward,
      again: run.again,
      over: !reached && !movesLeft(grid),
    }
    setPrev(run)
    setRun(next)
    if (slid.score) setGain({ amount: slid.score, key: gain.key + 1 })
    if (reached) {
      sfx('win')
      buzz(60)
      setBurst((value) => value + 1)
    } else if (next.over) {
      sfx('lose')
    } else if (top > before && top >= 128) {
      sfx('level')
    } else if (slid.best) {
      sfx('coin', 0.7 + Math.min(1, Math.log2(slid.best) / 11) * 0.6)
    } else {
      sfx('move')
    }
  }

  const undo = () => {
    if (!prev) return
    // Strip move marks so restored tiles slide back instead of popping in again.
    setRun({ ...settleTiles(prev), again: blocked || run.again })
    setPrev(null)
    sfx('whoosh')
  }

  const restart = () => {
    setRun(deal(newSeed()))
    setPrev(null)
    setGain({ amount: 0, key: 0 })
    setBurst(0)
  }

  useKeys((key, event) => {
    if (onControl(event)) return false
    const dir = KEY_DIR[key]
    if (dir) {
      move(dir)
      return true
    }
    if (key === 'u' || key === 'U' || key === 'z' || key === 'Z' || key === 'Backspace') {
      undo()
      return true
    }
    return false
  })

  const top = topTile(run.tiles)
  const message =
    phase === 'won' ? (
      <>
        You made {GOAL}.{' '}
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setRun({ ...run, onward: true })
            sfx('select')
          }}
        >
          Keep going
        </button>
      </>
    ) : phase === 'over' ? (
      `No moves left. Top tile ${top}, ${run.moves} moves.`
    ) : undefined

  return (
    <GameShell
      id="slide"
      title="2048"
      lede="Slide the tiles. Two equal numbers merge into their sum. Reach the 2048 tile."
      phase={phase}
      score={run.score}
      saved={saved}
      // Reaching 2048 counts as the win. Playing on, or taking back a lost move, is still the same game.
      outcome={(run.won && run.over) || run.again ? null : undefined}
      share={() => ({
        lines: [`${words.L('Top tile', 'सबसे बड़ी टाइल')} ${top}`, `${words.L('Score', 'स्कोर')} ${run.score}`],
        grid: shareGrid(tilesToGrid(run.tiles, SIZE), LOOK),
      })}
      result="banner"
      wonTitle="2048!"
      overTitle="Game over"
      message={message}
      onRestart={restart}
      maxWidth={540}
      hud={[
        {
          label: 'Score',
          value: (
            <b className="g2-score">
              {run.score}
              {gain.amount ? (
                <em key={gain.key} aria-hidden="true">
                  +{gain.amount}
                </em>
              ) : null}
            </b>
          ),
          tone: 'accent',
        },
        { label: 'Top tile', value: top },
      ]}
      help={[
        ['← ↑ → ↓', 'slide (or WASD)'],
        ['Swipe', 'slide on a phone'],
        ['U', 'undo the last move'],
      ]}
      toolbar={
        <button type="button" className="btn btn-sm" onClick={undo} disabled={!prev} title="Undo (U)">
          <Undo2 size={14} aria-hidden="true" /> Undo
        </button>
      }
    >
      <div className="pz-fit">
        <div
          ref={boardRef}
          className="g2-board"
          data-bump={bump % 2 ? 'a' : bump ? 'b' : undefined}
          role="grid"
          aria-label={`2048 board. ${tilesToGrid(run.tiles, SIZE)
            .map((row) => row.map((value) => value || 'empty').join(', '))
            .join('; ')}`}
          onPointerDown={(event) => {
            swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
          }}
          onPointerUp={(event) => {
            const start = swipe.current
            swipe.current = null
            if (!start || start.id !== event.pointerId) return
            const dx = event.clientX - start.x
            const dy = event.clientY - start.y
            if (Math.hypot(dx, dy) < 24) return
            move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up')
          }}
          onPointerCancel={() => (swipe.current = null)}
        >
          {Array.from({ length: SIZE * SIZE }, (_, index) => (
            <div key={index} className="g2-slot" />
          ))}
          <div className="g2-layer">
            {run.tiles.map((tile) => (
              <div
                key={tile.id}
                className="g2-tile"
                data-kind={tile.kind}
                data-v={tile.value > GOAL ? 'super' : tile.value}
                style={{ '--r': tile.row, '--c': tile.col } as CSSProperties}
              >
                <span className="g2-face" data-digits={String(tile.value).length}>
                  {tile.value}
                </span>
              </div>
            ))}
          </div>
        </div>
        <Confetti burst={burst} />
      </div>
    </GameShell>
  )
}
