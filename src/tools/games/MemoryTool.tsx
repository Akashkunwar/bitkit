import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import {
  Anchor,
  Bell,
  Bird,
  Cat,
  Cherry,
  Cloud,
  Crown,
  Fish,
  Flower2,
  Gem,
  Heart,
  Key,
  Leaf,
  Moon,
  Music,
  Rabbit,
  Rocket,
  Star,
  type LucideIcon,
} from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { isMemoryKeep } from '../../lib/games/keep/tiles'
import { deck, resolvePair } from '../../lib/games/memory'
import { Confetti } from './cardsArt'
import { askFirst, formatTime, GameShell, sfx, useGameWords, useSavedGame, useSetting, useStopwatch } from './engine'

type Size = '4x3' | '4x4' | '6x5'

const SIZES: Record<Size, { cols: number; rows: number }> = {
  '4x3': { cols: 4, rows: 3 },
  '4x4': { cols: 4, rows: 4 },
  '6x5': { cols: 6, rows: 5 },
}

const FACES: Array<{ icon: LucideIcon; name: string; color: string }> = [
  { icon: Star, name: 'star', color: '#e0a100' },
  { icon: Heart, name: 'heart', color: '#e5484d' },
  { icon: Moon, name: 'moon', color: '#5b5bd6' },
  { icon: Leaf, name: 'leaf', color: '#30a46c' },
  { icon: Fish, name: 'fish', color: '#0091ff' },
  { icon: Rocket, name: 'rocket', color: '#e5484d' },
  { icon: Music, name: 'music', color: '#8e4ec6' },
  { icon: Gem, name: 'gem', color: '#12a594' },
  { icon: Crown, name: 'crown', color: '#d6a100' },
  { icon: Cat, name: 'cat', color: '#f76b15' },
  { icon: Bird, name: 'bird', color: '#0090ff' },
  { icon: Flower2, name: 'flower', color: '#d6409f' },
  { icon: Anchor, name: 'anchor', color: '#3e63dd' },
  { icon: Cherry, name: 'cherry', color: '#ce2c31' },
  { icon: Key, name: 'key', color: '#ad7f58' },
  { icon: Cloud, name: 'cloud', color: '#0d74ce' },
  { icon: Rabbit, name: 'rabbit', color: '#7d66d9' },
  { icon: Bell, name: 'bell', color: '#cc8a00' },
]

function newSeed() {
  return Math.floor(Math.random() * 2 ** 31)
}

export default function MemoryTool() {
  const [size, setSize] = useSetting<Size>('memory', 'size', '4x4')
  const { cols, rows } = SIZES[size] ?? SIZES['4x4']
  const pairs = (cols * rows) / 2
  const [seed, setSeed] = useState(newSeed)
  const [cards, setCards] = useState(() => deck(pairs, seed))
  const [up, setUp] = useState<number[]>([])
  const [matched, setMatched] = useState<boolean[]>(() => Array(cols * rows).fill(false))
  const [miss, setMiss] = useState<number[]>([])
  const [moves, setMoves] = useState(0)
  const [started, setStarted] = useState(false)
  /** Time already on the clock when a saved game carries on. */
  const [from, setFrom] = useState(0)
  const [fire, setFire] = useState(0)
  const gridRef = useRef<HTMLDivElement>(null)

  const found = matched.filter(Boolean).length / 2
  const won = cards.length > 0 && found === cards.length / 2
  const seconds = useStopwatch(started && !won, seed, from)
  const words = useGameWords()
  const saved = useSavedGame({
    id: `memory.${size}`,
    state:
      won || !started
        ? null
        : {
            seed,
            // A wrong pair turns back over by itself, so it is kept closed.
            up: miss.length ? [] : up,
            matched: matched.flatMap((done, index) => (done ? [index] : [])),
            moves,
            seconds,
          },
    on: `${seed}:${up.join()}:${moves}`,
    valid: isMemoryKeep(pairs),
    load: (kept) => {
      const done = new Set(kept.matched)
      setSeed(kept.seed)
      setCards(deck(pairs, kept.seed))
      setMatched(Array.from({ length: pairs * 2 }, (_, index) => done.has(index)))
      setUp(kept.up)
      setMiss([])
      setMoves(kept.moves)
      setFrom(kept.seconds)
      setStarted(true)
    },
    detail: (kept) =>
      words.join(
        `${kept.matched.length / 2}/${pairs} ${words.L('pairs', 'जोड़े')}`,
        words.moves(kept.moves),
        words.time(kept.seconds),
      ),
  })

  // A wrong pair stays visible for a moment, then turns back over.
  useEffect(() => {
    if (!miss.length) return
    const id = window.setTimeout(() => {
      setUp((current) => current.filter((index) => !miss.includes(index)))
      setMiss([])
    }, 900)
    return () => window.clearTimeout(id)
  }, [miss])

  const restart = (next: Size = size) => {
    const { cols: c, rows: r } = SIZES[next]
    const fresh = newSeed()
    setSeed(fresh)
    setCards(deck((c * r) / 2, fresh))
    setUp([])
    setMiss([])
    setMatched(Array(c * r).fill(false))
    setMoves(0)
    setFrom(0)
    setStarted(false)
  }

  const turn = (index: number) => {
    if (won || matched[index] || up.includes(index)) return
    // Turning a third card closes a wrong pair straight away instead of waiting.
    const open = miss.length ? up.filter((at) => !miss.includes(at)) : up
    if (miss.length) setMiss([])
    const next = [...open, index]
    setStarted(true)
    if (next.length < 2) {
      setUp(next)
      sfx('flip')
      return
    }
    setMoves((value) => value + 1)
    const pair: [number, number] = [next[0], next[1]]
    const after = resolvePair(cards, pair, matched)
    if (after !== matched) {
      setMatched(after)
      setUp([])
      const left = after.filter((value) => !value).length
      if (!left) {
        sfx('win')
        setFire((value) => value + 1)
      } else sfx('coin', 1 + (cards.length - left) / cards.length / 2)
    } else {
      setUp(next)
      setMiss(pair)
      sfx('flip')
      window.setTimeout(() => sfx('error', 0.8), 260)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -cols,
      ArrowDown: cols,
      a: -1,
      d: 1,
      w: -cols,
      s: cols,
    }
    const step = steps[event.key]
    if (!step) return
    const buttons = Array.from(gridRef.current?.querySelectorAll<HTMLButtonElement>('.mem-card') ?? [])
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const target = buttons[at < 0 ? 0 : Math.max(0, Math.min(buttons.length - 1, at + step))]
    if (target) {
      event.preventDefault()
      target.focus()
    }
  }

  return (
    <GameShell
      id={`memory.${size}`}
      title="Matching Pairs"
      lede="Turn over two cards at a time and find every matching pair in as few moves as you can."
      phase={won ? 'won' : 'playing'}
      score={moves}
      bestMode="low"
      bestLabel="Fewest moves"
      saved={saved}
      share={() => ({
        mode: `${cols} × ${rows}`,
        lines: [`${pairs} ${words.L('pairs', 'जोड़े')}, ${words.moves(moves)}`, words.time(seconds)],
      })}
      result="banner"
      wonTitle="All pairs found"
      message={`${moves} moves in ${formatTime(seconds)}.`}
      hud={[
        { label: 'Pairs', value: `${found}/${cards.length / 2}`, tone: 'accent' },
        { label: 'Moves', value: moves },
        { label: 'Time', value: formatTime(seconds) },
      ]}
      onRestart={() => restart()}
      maxWidth={cols === 6 ? 600 : 480}
      help={[
        ['Click', 'turn a card'],
        ['Arrows', 'move'],
        ['Enter', 'turn'],
      ]}
      toolbar={
        <Segmented
          label="Grid"
          value={size}
          onChange={(value) =>
            askFirst(
              () => {
                setSize(value)
                restart(value)
              },
              // Each grid keeps an unfinished game of its own.
              { lost: value === size },
            )
          }
          options={[
            { value: '4x3', label: '4 × 3' },
            { value: '4x4', label: '4 × 4' },
            { value: '6x5', label: '6 × 5' },
          ]}
        />
      }
    >
      <div
        ref={gridRef}
        className="mem"
        style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, '--cols': cols, '--rows': rows } as CSSProperties}
        onKeyDown={onKeyDown}
      >
        {cards.map((face, index) => {
          const shown = matched[index] || up.includes(index)
          const art = FACES[face % FACES.length]
          const Icon = art.icon
          const row = Math.floor(index / cols) + 1
          const column = (index % cols) + 1
          return (
            <button
              key={`${seed}-${index}`}
              type="button"
              className="mem-card"
              data-up={shown || undefined}
              data-matched={matched[index] || undefined}
              data-miss={miss.includes(index) || undefined}
              style={{ '--c': art.color, '--i': index } as CSSProperties}
              onClick={() => turn(index)}
              aria-label={`Row ${row}, column ${column}, ${shown ? art.name : 'face down'}${matched[index] ? ', matched' : ''}`}
            >
              <span className="mem-inner">
                <span className="mem-face">
                  <Icon aria-hidden="true" strokeWidth={2.2} />
                </span>
                <span className="mem-back" />
              </span>
            </button>
          )
        })}
        <Confetti fire={fire} />
      </div>
    </GameShell>
  )
}
