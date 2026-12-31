import '../../gameStyles'
import { useMemo, useState, type ReactNode } from 'react'
import { Check, Copy, Eye, EyeOff, Printer, Shuffle } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import {
  bingoCard,
  CHRISTMAS_WORDS,
  maze,
  seatNames,
  secretSanta,
  solveMaze,
  wordBingo,
  wordSearch,
} from '../../lib/party'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'

const MODE_IDS = ['santa', 'bingo', 'words', 'search', 'maze', 'seats'] as const
type Mode = (typeof MODE_IDS)[number]

const SHEETS: { id: Mode; label: string; note: string }[] = [
  { id: 'santa', label: 'Secret santa', note: 'Draw names' },
  { id: 'bingo', label: 'Bingo', note: 'Number cards' },
  { id: 'words', label: 'Word bingo', note: 'Your own words' },
  { id: 'search', label: 'Word search', note: 'Hidden words' },
  { id: 'maze', label: 'Maze', note: 'Printable' },
  { id: 'seats', label: 'Seating', note: 'Shuffle tables' },
]

const DEFAULT_SEARCH = 'candle\nribbon\nsnow\ncocoa\nlantern\nmitten\nsleigh\nwreath'
const MAZE_SIZES = { small: 15, medium: 21, large: 31 } as const
const freshSeed = () => Math.floor(Math.random() * 1_000_000_000) + 1
const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

function attempt<T>(build: () => T): { value: T | null; error: string | null } {
  try {
    return { value: build(), error: null }
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : 'Could not build that sheet.' }
  }
}

export default function PartyTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'santa')
  const [seed, setSeed] = useState(freshSeed)
  const shuffle = () => setSeed(freshSeed())

  return (
    <ToolLayout
      title="Party sheets"
      lede="Secret santa, bingo cards, word bingo, a word search, a maze, and a seating plan. Draw again for a fresh sheet, then print it."
    >
      <div className="sheet-tool">
        <div className="sheet-picker no-print" role="radiogroup" aria-label="Sheet">
          {SHEETS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={mode === item.id}
              className="sheet-pick"
              onClick={() => setMode(item.id)}
            >
              <strong>{item.label}</strong>
              <span>{item.note}</span>
            </button>
          ))}
        </div>
        {mode === 'santa' ? <Santa seed={seed} shuffle={shuffle} /> : null}
        {mode === 'bingo' ? <NumberBingo seed={seed} shuffle={shuffle} /> : null}
        {mode === 'words' ? <WordBingo seed={seed} shuffle={shuffle} /> : null}
        {mode === 'search' ? <Search seed={seed} shuffle={shuffle} /> : null}
        {mode === 'maze' ? <Maze seed={seed} shuffle={shuffle} /> : null}
        {mode === 'seats' ? <Seats seed={seed} shuffle={shuffle} /> : null}
      </div>
    </ToolLayout>
  )
}

type SheetProps = { seed: number; shuffle: () => void }

function Layout(props: {
  controls: ReactNode
  actions: ReactNode
  error?: string | null
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <div className="sheet-layout">
      <section className="panel sheet-controls no-print">
        {props.controls}
        {props.error ? <ErrorText>{props.error}</ErrorText> : null}
        <div className="sheet-actions">{props.actions}</div>
      </section>
      <section className="sheet-paper print-root" aria-label={props.title}>
        <header className="sheet-head">
          <h2>{props.title}</h2>
          {props.subtitle ? <p>{props.subtitle}</p> : null}
        </header>
        {props.children}
      </section>
    </div>
  )
}

function DrawButton({ onClick, label = 'Draw again' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className="btn btn-primary" onClick={onClick}>
      <Shuffle size={16} aria-hidden="true" /> {label}
    </button>
  )
}

function PrintButton({ disabled }: { disabled?: boolean }) {
  return (
    <button type="button" className="btn" onClick={() => window.print()} disabled={disabled}>
      <Printer size={16} aria-hidden="true" /> Print
    </button>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const { copied, copy } = useCopied()
  return (
    <button type="button" className="btn" onClick={() => void copy(text, 'sheet')} disabled={!text}>
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      {copied ? 'Copied' : label}
    </button>
  )
}

function NameList(props: { label: string; hint?: string; value: string; onChange: (value: string) => void }) {
  const count = lines(props.value).length
  return (
    <label className="field">
      <span>
        {props.label} <em className="sheet-count">{count}</em>
      </span>
      <textarea rows={7} value={props.value} spellCheck={false} onChange={(e) => props.onChange(e.target.value)} />
      {props.hint ? <small className="hint">{props.hint}</small> : null}
    </label>
  )
}

/* ---------- Secret santa ---------- */

function Santa({ seed, shuffle }: SheetProps) {
  const [names, setNames] = useState('Asha\nDev\nMina\nRohit\nLeena\nOmar')
  const [apart, setApart] = useState('Asha + Dev')
  useDraft('party:santa', { names, apart }, (saved) => {
    setNames(saved.names)
    setApart(saved.apart)
  })
  const [view, setView] = useState<'list' | 'pass'>('pass')
  const [open, setOpen] = useState<string | null>(null)
  const [seen, setSeen] = useState<string[]>([])

  const rules = useMemo(
    () =>
      lines(apart)
        .map((line) => line.split(/\s*(?:\+|,|&|\/)\s*/).filter(Boolean))
        .filter((pair) => pair.length === 2) as [string, string][],
    [apart],
  )
  const draw = useMemo(() => attempt(() => secretSanta(lines(names), seed, rules)), [names, seed, rules])
  const pairs = draw.value ?? []
  const text = pairs.map((pair) => `${pair.from} → ${pair.to}`).join('\n')

  const redraw = () => {
    shuffle()
    setOpen(null)
    setSeen([])
  }

  return (
    <Layout
      title="Secret santa"
      subtitle={pairs.length ? `${pairs.length} people` : undefined}
      error={draw.error}
      controls={
        <>
          <NameList label="Names, one per line" value={names} onChange={setNames} />
          <label className="field">
            <span>Keep apart</span>
            <textarea rows={3} value={apart} spellCheck={false} onChange={(e) => setApart(e.target.value)} />
            <small className="hint">One pair per line, such as partners: Asha + Dev. They won’t draw each other.</small>
          </label>
          <Segmented
            label="Show"
            value={view}
            onChange={(next) => {
              setView(next)
              setOpen(null)
            }}
            options={[
              { value: 'pass', label: 'Pass the phone' },
              { value: 'list', label: 'Full list' },
            ]}
          />
        </>
      }
      actions={
        <>
          <DrawButton onClick={redraw} />
          <CopyButton text={text} label="Copy list" />
          {view === 'list' ? <PrintButton disabled={!pairs.length} /> : null}
        </>
      }
    >
      {view === 'pass' ? (
        <div className="santa-pass">
          <p className="sheet-note">
            Hand the phone round. Each person taps their own name, reads it, and hides it again.
          </p>
          {open ? (
            <div className="santa-reveal" role="status">
              <span>{open}, you’re giving a gift to</span>
              <strong>{pairs.find((pair) => pair.from === open)?.to}</strong>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSeen((list) => (list.includes(open) ? list : list.concat(open)))
                  setOpen(null)
                }}
              >
                <EyeOff size={16} aria-hidden="true" /> Hide and pass on
              </button>
            </div>
          ) : (
            <div className="santa-names">
              {pairs.map((pair) => (
                <button
                  key={pair.from}
                  type="button"
                  className="santa-name"
                  data-seen={seen.includes(pair.from) || undefined}
                  onClick={() => setOpen(pair.from)}
                >
                  {seen.includes(pair.from) ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <Eye size={16} aria-hidden="true" />
                  )}
                  {pair.from}
                </button>
              ))}
            </div>
          )}
          {pairs.length && !open ? (
            <p className="sheet-note">
              {seen.length} of {pairs.length} have looked.
            </p>
          ) : null}
        </div>
      ) : (
        <ol className="santa-list">
          {pairs.map((pair) => (
            <li key={pair.from}>
              <span>{pair.from}</span>
              <i aria-hidden="true">→</i>
              <strong>{pair.to}</strong>
            </li>
          ))}
        </ol>
      )}
    </Layout>
  )
}

/* ---------- Bingo ---------- */

type Count = '1' | '2' | '4' | '6'
const COUNTS: { value: Count; label: string }[] = [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '4', label: '4' },
  { value: '6', label: '6' },
]

function NumberBingo({ seed, shuffle }: SheetProps) {
  const [count, setCount] = useState<Count>('2')
  const cards = useMemo(
    () => Array.from({ length: Number(count) }, (_, i) => bingoCard(seed + i * 7919)),
    [seed, count],
  )
  return (
    <Layout
      title="Bingo"
      subtitle="B 1–15 · I 16–30 · N 31–45 · G 46–60 · O 61–75"
      controls={<Segmented label="Cards" value={count} onChange={setCount} options={COUNTS} />}
      actions={
        <>
          <DrawButton onClick={shuffle} label="New cards" />
          <PrintButton />
        </>
      }
    >
      <div className="bingo-cards">
        {cards.map((card, index) => (
          <div key={index} className="bingo-card">
            {['B', 'I', 'N', 'G', 'O'].map((letter) => (
              <span key={letter} className="bingo-head">
                {letter}
              </span>
            ))}
            {card.flat().map((n, cell) =>
              n === 0 ? (
                <span key={cell} className="bingo-cell is-free">
                  Free
                </span>
              ) : (
                <span key={cell} className="bingo-cell">
                  {n}
                </span>
              ),
            )}
          </div>
        ))}
      </div>
    </Layout>
  )
}

function WordBingo({ seed, shuffle }: SheetProps) {
  const [source, setSource] = useState<'holiday' | 'own'>('holiday')
  const [words, setWords] = useState(CHRISTMAS_WORDS.slice(0, 12).join('\n'))
  useDraft('party:bingo', words, (saved) => {
    setSource('own')
    setWords(saved)
  })
  const [count, setCount] = useState<Count>('2')
  const list = useMemo(() => (source === 'holiday' ? CHRISTMAS_WORDS : lines(words)), [source, words])
  const unique = new Set(list.map((word) => word.toLowerCase())).size
  const built = useMemo(
    () => attempt(() => Array.from({ length: Number(count) }, (_, i) => wordBingo(list, seed + i * 7919))),
    [seed, count, list],
  )
  return (
    <Layout
      title="Word bingo"
      subtitle={source === 'holiday' ? 'Holiday words' : undefined}
      error={source === 'own' && unique < 24 ? `Add ${24 - unique} more different words (24 needed).` : built.error}
      controls={
        <>
          <Segmented
            label="Words"
            value={source}
            onChange={setSource}
            options={[
              { value: 'holiday', label: 'Holiday' },
              { value: 'own', label: 'Your own' },
            ]}
          />
          {source === 'own' ? (
            <NameList
              label="Words, one per line"
              hint="At least 24 different words. More gives more varied cards."
              value={words}
              onChange={setWords}
            />
          ) : null}
          <Segmented label="Cards" value={count} onChange={setCount} options={COUNTS} />
        </>
      }
      actions={
        <>
          <DrawButton onClick={shuffle} label="New cards" />
          <PrintButton disabled={!built.value} />
        </>
      }
    >
      {built.value ? (
        <div className="bingo-cards">
          {built.value.map((card, index) => (
            <div key={index} className="bingo-card is-words">
              {card.flat().map((word, cell) =>
                word === null ? (
                  <span key={cell} className="bingo-cell is-free">
                    Free
                  </span>
                ) : (
                  <span key={cell} className="bingo-cell">
                    {word}
                  </span>
                ),
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="sheet-empty">The cards appear once there are 24 different words.</p>
      )}
    </Layout>
  )
}

/* ---------- Word search ---------- */

function Search({ seed, shuffle }: SheetProps) {
  const [words, setWords] = useState(DEFAULT_SEARCH)
  useDraft('party:search', words, setWords)
  const [size, setSize] = useState<'10' | '12' | '15'>('12')
  const [level, setLevel] = useState<'easy' | 'hard'>('easy')
  const [answers, setAnswers] = useState(false)
  const puzzle = useMemo(
    () => wordSearch(lines(words), Number(size), seed, level === 'easy'),
    [words, size, seed, level],
  )
  const hits = useMemo(() => {
    const set = new Set<string>()
    if (answers) for (const cells of Object.values(puzzle.spots)) for (const [r, c] of cells) set.add(`${r},${c}`)
    return set
  }, [answers, puzzle])
  const wanted = lines(words).map((word) => word.toUpperCase().replace(/[^A-Z]/g, ''))
  const missing = wanted.filter((word) => word.length >= 2 && !puzzle.placed.includes(word))

  return (
    <Layout
      title="Word search"
      subtitle={
        level === 'easy' ? 'Words run across, down, and diagonally.' : 'Words run in every direction, even backwards.'
      }
      error={missing.length ? `Didn’t fit: ${missing.join(', ')}. Try a bigger grid or shorter words.` : null}
      controls={
        <>
          <NameList label="Words, one per line" value={words} onChange={setWords} />
          <Segmented
            label="Grid"
            value={size}
            onChange={setSize}
            options={[
              { value: '10', label: '10 × 10' },
              { value: '12', label: '12 × 12' },
              { value: '15', label: '15 × 15' },
            ]}
          />
          <Segmented
            label="Difficulty"
            value={level}
            onChange={setLevel}
            options={[
              { value: 'easy', label: 'Forwards' },
              { value: 'hard', label: 'Any direction' },
            ]}
          />
        </>
      }
      actions={
        <>
          <DrawButton onClick={shuffle} label="New grid" />
          <button type="button" className="btn" aria-pressed={answers} onClick={() => setAnswers(!answers)}>
            {answers ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            {answers ? 'Hide answers' : 'Show answers'}
          </button>
          <PrintButton />
        </>
      }
    >
      <div
        className="search-grid"
        style={{ gridTemplateColumns: `repeat(${puzzle.grid.length}, 1fr)` }}
        role="img"
        aria-label={`Word search grid, ${puzzle.grid.length} by ${puzzle.grid.length}`}
      >
        {puzzle.grid.flatMap((row, r) =>
          row.map((letter, c) => (
            <span key={`${r},${c}`} data-hit={hits.has(`${r},${c}`) || undefined}>
              {letter}
            </span>
          )),
        )}
      </div>
      <ul className="search-words">
        {puzzle.placed.map((word) => (
          <li key={word}>{word}</li>
        ))}
      </ul>
    </Layout>
  )
}

/* ---------- Maze ---------- */

function Maze({ seed, shuffle }: SheetProps) {
  const [size, setSize] = useState<keyof typeof MAZE_SIZES>('medium')
  const [path, setPath] = useState(false)
  const n = MAZE_SIZES[size]
  const walls = useMemo(() => maze(n, n, seed), [n, seed])
  const route = useMemo(() => (path ? solveMaze(walls) : []), [path, walls])
  const w = walls[0].length
  const h = walls.length

  return (
    <Layout
      title="Maze"
      subtitle="Start on the left, find the way out on the right."
      controls={
        <Segmented
          label="Size"
          value={size}
          onChange={setSize}
          options={[
            { value: 'small', label: 'Small' },
            { value: 'medium', label: 'Medium' },
            { value: 'large', label: 'Large' },
          ]}
        />
      }
      actions={
        <>
          <DrawButton onClick={shuffle} label="New maze" />
          <button type="button" className="btn" aria-pressed={path} onClick={() => setPath(!path)}>
            {path ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            {path ? 'Hide the way' : 'Show the way'}
          </button>
          <PrintButton />
        </>
      }
    >
      <svg
        className="maze-svg"
        viewBox={`-1 0 ${w + 2} ${h}`}
        role="img"
        aria-label={`Maze, ${w} by ${h} cells${path ? ', with the way through drawn' : ''}`}
        shapeRendering="crispEdges"
      >
        {walls.flatMap((row, r) =>
          row.map((wall, c) => (wall ? <rect key={`${r},${c}`} x={c} y={r} width={1.02} height={1.02} /> : null)),
        )}
        {route.length ? (
          <polyline
            className="maze-route"
            points={route.map(([r, c]) => `${c + 0.5},${r + 0.5}`).join(' ')}
            shapeRendering="geometricPrecision"
          />
        ) : null}
        <path className="maze-arrow" d={`M -0.9 1.2 L -0.1 1.5 L -0.9 1.8 Z`} shapeRendering="geometricPrecision" />
        <path
          className="maze-arrow"
          d={`M ${w + 0.1} ${h - 1.8} L ${w + 0.9} ${h - 1.5} L ${w + 0.1} ${h - 1.2} Z`}
          shapeRendering="geometricPrecision"
        />
      </svg>
    </Layout>
  )
}

/* ---------- Seating ---------- */

function Seats({ seed, shuffle }: SheetProps) {
  const [names, setNames] = useState('Asha\nDev\nMina\nRohit\nLeena\nOmar\nPriya\nSam\nTara\nYusuf')
  useDraft('party:seats', names, setNames)
  const [per, setPer] = useState(4)
  const plan = useMemo(() => attempt(() => seatNames(lines(names), per, seed)), [names, per, seed])
  const tables = plan.value ?? []
  const text = tables.map((table, index) => `Table ${index + 1}: ${table.join(', ')}`).join('\n')
  const people = lines(names).length

  return (
    <Layout
      title="Seating plan"
      subtitle={
        tables.length ? `${people} guests at ${tables.length} ${tables.length === 1 ? 'table' : 'tables'}` : undefined
      }
      error={plan.error}
      controls={
        <>
          <NameList label="Guests, one per line" value={names} onChange={setNames} />
          <div className="field">
            <span id="seats-per">Seats per table</span>
            <div className="sheet-stepper" role="group" aria-labelledby="seats-per">
              <button
                type="button"
                className="icon-btn"
                aria-label="Fewer seats"
                disabled={per <= 2}
                onClick={() => setPer(per - 1)}
              >
                −
              </button>
              <output aria-live="polite">{per}</output>
              <button
                type="button"
                className="icon-btn"
                aria-label="More seats"
                disabled={per >= 12}
                onClick={() => setPer(per + 1)}
              >
                +
              </button>
            </div>
          </div>
        </>
      }
      actions={
        <>
          <DrawButton onClick={shuffle} label="Shuffle seats" />
          <CopyButton text={text} label="Copy plan" />
          <PrintButton disabled={!tables.length} />
        </>
      }
    >
      <div className="seat-tables">
        {tables.map((table, index) => (
          <div key={index} className="seat-table">
            <h3>Table {index + 1}</h3>
            <ol>
              {table.map((name, seat) => (
                <li key={seat}>{name}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Layout>
  )
}
