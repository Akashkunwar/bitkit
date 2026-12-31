import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, Eye, EyeOff, Plus, X } from 'lucide-react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { calcMessage, type AngleMode } from '../../lib/calc'
import { downloadNamed } from '../../lib/download'
import { useDraft } from '../../lib/drafts'
import {
  fitHeight,
  frameOf,
  HOME,
  HOME_DEGREES,
  inSight,
  MOST_POINTS,
  pointsOf,
  placeText,
  pointText,
  readSheet,
  sameLines,
  usable,
  viewOf,
  type Curve,
  type Frame,
  type GraphPoint,
} from '../../lib/graph'
import { useI18n } from '../../lib/i18n'
import { useShareLink } from '../../lib/shareLink'
import { useCopied } from '../../lib/useCopied'
import { useTouch } from '../../lib/useMedia'
import { useRemoval } from '../../lib/useRemoval'
import { useThemeColors } from '../audio/useThemeColors'
import { drawPicture, type Line, type Scene, type Size } from './draw'
import { GraphCanvas, type Spot } from './GraphCanvas'
import { NumberBox, Sliders } from './Sliders'
import { NEW_SLIDER, type SliderValue } from './sliderValue'
import { ValueTable } from './ValueTable'
import './graph.css'

type Row = { id: number; text: string; hidden: boolean }

const MOST_ROWS = 12
const COLORS = ['developer', 'document', 'data', 'media', 'calculators', 'writing', 'image', 'business']

let counter = 0
const row = (text: string, hidden = false): Row => ({ id: (counter += 1), text, hidden })

const EXAMPLES: { en: string; hi: string; lines: string[]; degrees?: boolean }[] = [
  { en: 'Straight line', hi: 'सीधी रेखा', lines: ['y = mx + c'] },
  { en: 'Parabola', hi: 'परवलय', lines: ['y = a(x - h)^2 + k'] },
  { en: 'Where two lines meet', hi: 'दो रेखाएँ कहाँ मिलती हैं', lines: ['2x + y = 7', 'x - y = 2'] },
  { en: 'Sine and cosine', hi: 'साइन और कोसाइन', lines: ['sin(x)', 'cos(x)'], degrees: true },
  { en: 'Circle', hi: 'वृत्त', lines: ['x^2 + y^2 = r^2', 'y = x'] },
  { en: 'Inequality', hi: 'असमिका', lines: ['y < 2x + 1', 'y >= x^2 - 4'] },
]

/** The signs a phone keyboard hides, or that are quicker to press. */
const KEYS: { label: string; insert: string; en?: string; hi?: string }[] = [
  { label: 'x', insert: 'x' },
  { label: 'y', insert: 'y' },
  { label: '=', insert: ' = ', en: 'Equals', hi: 'बराबर' },
  { label: 'x²', insert: '^2', en: 'Squared', hi: 'वर्ग' },
  { label: 'xʸ', insert: '^', en: 'Power', hi: 'घात' },
  { label: '√', insert: '√(', en: 'Square root', hi: 'वर्गमूल' },
  { label: 'π', insert: 'π', en: 'Pi', hi: 'पाई' },
  { label: '(', insert: '(', en: 'Open bracket', hi: 'कोष्ठक खोलें' },
  { label: ')', insert: ')', en: 'Close bracket', hi: 'कोष्ठक बंद करें' },
  { label: '|x|', insert: '|', en: 'Absolute value bar', hi: 'निरपेक्ष मान की रेखा' },
  { label: '<', insert: ' < ', en: 'Less than', hi: 'से कम' },
  { label: '≥', insert: ' ≥ ', en: 'Greater than or equal to', hi: 'से ज़्यादा या बराबर' },
  { label: 'sin', insert: 'sin(' },
  { label: 'cos', insert: 'cos(' },
  { label: 'tan', insert: 'tan(' },
  { label: 'ln', insert: 'ln(' },
]

const SHOWN_POINTS = 30

/** "a;2;-10;10", for a link. */
const packSliders = (sliders: Record<string, SliderValue>, letters: readonly string[]) =>
  letters.map((letter) => {
    const { value, min, max } = sliders[letter] ?? NEW_SLIDER
    return [letter, value, min, max].join(';')
  })

function unpackSliders(list: readonly string[]): Record<string, SliderValue> {
  const found: Record<string, SliderValue> = {}
  for (const item of list) {
    const [letter, ...parts] = item.split(';')
    const [value, min, max] = parts.map(Number)
    if (/^[a-z]$/.test(letter) && [value, min, max].every(Number.isFinite) && min < max) {
      found[letter] = { value: Math.min(max, Math.max(min, value)), min, max }
    }
  }
  return found
}

const packFrame = ({ x0, x1, middle, stretch }: Frame) => [x0, x1, middle, stretch].join(';')

function unpackFrame(text: string): Frame | null {
  const [x0, x1, middle, stretch] = text.split(';').map(Number)
  const frame = { x0, x1, middle, stretch }
  return stretch > 0 && usable(viewOf(frame, 100, 100)) ? frame : null
}

export default function GraphTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const uid = useId()
  const touch = useTouch()
  const takeOut = useRemoval()
  const [rows, setRows] = useState<Row[]>(() => [row('y = x^2'), row('y = x + 2')])
  const [sliders, setSliders] = useState<Record<string, SliderValue>>({})
  const [angle, setAngle] = useState<AngleMode>('rad')
  const [frame, setFrame] = useState<Frame>(HOME)
  const [size, setSize] = useState<Size>({ width: 640, height: 420 })
  const [spot, setSpot] = useState<Spot | null>(null)
  const [failed, setFailed] = useState(false)
  const scene = useRef<Scene | null>(null)
  const { copied, copy } = useCopied(1600)

  const texts = useMemo(() => rows.map((item) => item.text), [rows])
  const values = useMemo(
    () => Object.fromEntries(Object.entries(sliders).map(([letter, slider]) => [letter, slider.value])),
    [sliders],
  )
  const { plots, letters } = useMemo(() => readSheet(texts, values, angle), [texts, values, angle])

  const colors = useThemeColors()
  const { look, palette } = useMemo(() => {
    const style = getComputedStyle(document.documentElement)
    return {
      look: {
        surface: colors.surface,
        ink: colors.ink,
        muted: colors.muted,
        line: colors.line,
        font: style.getPropertyValue('--font-ui').trim() || 'sans-serif',
      },
      palette: COLORS.map((name) => style.getPropertyValue(`--cat-${name}`).trim() || colors.accent),
    }
  }, [colors])
  const colorOf = (index: number) => palette[index % palette.length]

  const lines = useMemo(
    () =>
      rows.flatMap((item, index): Line[] => {
        const plot = plots[index]
        if (item.hidden || (plot?.kind !== 'curve' && plot?.kind !== 'relation')) return []
        return [{ number: index + 1, text: item.text.trim(), color: palette[index % palette.length], plot }]
      }),
    [rows, plots, palette],
  )

  // Finding the crossings takes longer than drawing, so it waits until the graph is still.
  const [found, setFound] = useState<{
    lines: Line[]
    points: GraphPoint[]
    unseen: number[]
    same: [number, number] | null
  }>({
    lines: [],
    points: [],
    unseen: [],
    same: null,
  })
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const drawn = lines.map(({ plot, number }) => ({ plot, line: number - 1 }))
      const view = viewOf(frame, size.width, size.height)
      setFound({
        lines,
        points: pointsOf(drawn, view),
        unseen: lines.filter((l) => !inSight(l.plot, view)).map((l) => l.number),
        same: sameLines(drawn, view),
      })
    }, 180)
    return () => window.clearTimeout(timer)
  }, [lines, frame, size])
  // The points of the lines as they were would be wrong for a moment.
  const current = found.lines === lines ? found.points : []

  // Half a line is not a mistake yet: complaints wait for a pause in typing.
  const [settled, setSettled] = useState(texts)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(texts), 700)
    return () => window.clearTimeout(timer)
  }, [texts])

  const setTexts = (next: string[]) => {
    setRows((old) =>
      next.slice(0, MOST_ROWS).map((text, index) => ({ ...row(text), ...(old[index] && { id: old[index].id }) })),
    )
    setSpot(null)
  }

  useShareLink({
    lines: [texts, setTexts, (list: string[]) => list.length > 0 && list.length <= MOST_ROWS],
    hidden: [
      rows.flatMap((item, index) => (item.hidden ? [index] : [])).join(','),
      (list: string) => {
        const gone = new Set(list.split(',').filter(Boolean).map(Number))
        setRows((old) => old.map((item, index) => ({ ...item, hidden: gone.has(index) })))
      },
    ],
    sliders: [packSliders(sliders, letters), (list: string[]) => setSliders(unpackSliders(list))],
    angle: [angle, setAngle, ['rad', 'deg']],
    view: [
      packFrame(frame),
      (text: string) => {
        const found = unpackFrame(text)
        if (found) setFrame(found)
      },
    ],
  })
  useDraft('graph', { texts, sliders, angle }, (kept) => {
    setTexts(kept.texts)
    setSliders(kept.sliders)
    setAngle(kept.angle)
  })

  const inputId = (id: number) => `${uid}-line-${id}`
  const focusRow = (id: number, at?: number) =>
    window.requestAnimationFrame(() => {
      const input = document.getElementById(inputId(id)) as HTMLInputElement | null
      input?.focus()
      if (at !== undefined) input?.setSelectionRange(at, at)
    })

  const write = (id: number, text: string) => {
    setRows((old) => old.map((item) => (item.id === id ? { ...item, text } : item)))
    setSpot(null)
  }

  const addRow = (after = rows.length) => {
    if (rows.length >= MOST_ROWS) return
    const fresh = row('')
    setRows((old) => [...old.slice(0, after), fresh, ...old.slice(after)])
    focusRow(fresh.id)
  }

  const removeRow = (item: Row, index: number) => {
    const next = rows.filter((other) => other !== item)
    takeOut(rows, setRows, next.length ? next : [row('')], {
      label: item.text.trim()
        ? L(`Removed ${item.text.trim()}`, `${item.text.trim()} हटाया गया`)
        : L(`Removed line ${index + 1}`, `पंक्ति ${index + 1} हटाई गई`),
    })
    setSpot(null)
  }

  const lastRow = useRef<number | null>(null)
  const insert = (text: string) => {
    const target = rows.find((item) => item.id === lastRow.current) ?? rows[rows.length - 1]
    const input = document.getElementById(inputId(target.id)) as HTMLInputElement | null
    const from = input?.selectionStart ?? target.text.length
    const to = input?.selectionEnd ?? target.text.length
    write(target.id, target.text.slice(0, from) + text + target.text.slice(to))
    focusRow(target.id, from + text.length)
  }

  const changeAngle = (next: AngleMode) => {
    setAngle(next)
    // Twenty degrees of a sine is a flat line, so a view nobody moved changes along.
    setFrame((old) =>
      old === HOME && next === 'deg' ? HOME_DEGREES : old === HOME_DEGREES && next === 'rad' ? HOME : old,
    )
  }

  const goHome = () => {
    setFrame(angle === 'deg' ? HOME_DEGREES : HOME)
    setSpot(null)
  }

  const curves = lines.flatMap(({ plot }) => (plot.kind === 'curve' ? [plot as Curve] : []))
  const fit = () => {
    const found = fitHeight(curves, frame.x0, frame.x1)
    if (!found) return goHome()
    const next = { x0: frame.x0, x1: frame.x1, ...found }
    if (usable(next)) setFrame(frameOf(next, size.width, size.height))
  }

  const openExample = ({ lines: next, degrees }: (typeof EXAMPLES)[number]) => {
    const before = { sliders, angle, frame }
    takeOut(
      rows,
      setRows,
      next.map((text) => row(text)),
      {
        label: L('Example opened in place of your lines', 'आपकी पंक्तियों की जगह उदाहरण खुला'),
        restore: () => {
          setRows(rows)
          setSliders(before.sliders)
          setAngle(before.angle)
          setFrame(before.frame)
        },
      },
    )
    setSliders({ r: { value: 5, min: 0, max: 10 } })
    setAngle(degrees ? 'deg' : 'rad')
    setFrame(degrees ? HOME_DEGREES : HOME)
    setSpot(null)
  }

  /** Without these, "y = ax" on a picture could be any line. */
  const used = [
    ...letters.map((letter) => `${letter} = ${pointText((sliders[letter] ?? NEW_SLIDER).value, 1)}`),
    ...plots.flatMap((plot) => (plot.kind === 'value' ? [`${plot.name} = ${pointText(plot.value, 1)}`] : [])),
  ].join(',  ')
  const picture = lines.length
    ? () => (scene.current ? drawPicture({ ...scene.current, points: current }, used) : Promise.resolve(null))
    : null
  const download = async () => {
    const blob = await picture?.()
    setFailed(!blob)
    if (blob) await downloadNamed(blob, 'graph.png')
  }

  const view = viewOf(frame, size.width, size.height)
  const setEdge = (edge: keyof typeof view) => (value: number) => {
    const next = { ...view, [edge]: value }
    if (next.x0 < next.x1 && next.y0 < next.y1 && usable(next)) setFrame(frameOf(next, size.width, size.height))
  }

  const at = (point: { x: number; y: number }) => placeText(point, view)
  const nameOf = ({ kind, lines: on }: GraphPoint) => {
    const [a, b] = on.map((index) => index + 1)
    switch (kind) {
      case 'cross':
        return L(`Lines ${a} and ${b} cross`, `रेखा ${a} और ${b} मिलती हैं`)
      case 'zero':
        return L(`Line ${a} meets the x axis`, `रेखा ${a} x-अक्ष से मिलती है`)
      case 'start':
        return L(`Line ${a} meets the y axis`, `रेखा ${a} y-अक्ष से मिलती है`)
      case 'high':
        return L(`Highest point of line ${a} nearby`, `आसपास रेखा ${a} का सबसे ऊँचा बिंदु`)
      case 'low':
        return L(`Lowest point of line ${a} nearby`, `आसपास रेखा ${a} का सबसे नीचा बिंदु`)
    }
  }
  const crossings = current.filter((point) => point.kind === 'cross').length
  const settledView = found.lines === lines
  const [unseen] = settledView ? found.unseen : []
  const same = settledView ? found.same : null
  const summary = !lines.length
    ? L('Nothing to draw yet.', 'अभी बनाने को कुछ नहीं है।')
    : unseen
      ? L(
          `Line ${unseen} is out of sight, or has no value here. Zoom out, or press “Fit the lines”.`,
          `रेखा ${unseen} दिख नहीं रही, या यहाँ उसका कोई मान नहीं है। दूर करें, या “पूरी रेखा दिखाएँ” दबाएँ।`,
        )
      : same
        ? L(
            `Lines ${same[0] + 1} and ${same[1] + 1} are the same line, so every point on it is shared.`,
            `रेखा ${same[0] + 1} और ${same[1] + 1} एक ही रेखा हैं, इसलिए उसका हर बिंदु दोनों पर है।`,
          )
        : crossings === 1
          ? L('The lines cross at 1 point in view.', 'दिख रहे हिस्से में रेखाएँ 1 जगह मिलती हैं।')
          : crossings
            ? L(
                `The lines cross at ${crossings} points in view.`,
                `दिख रहे हिस्से में रेखाएँ ${crossings} जगह मिलती हैं।`,
              )
            : lines.length > 1 && settledView
              ? L('The lines do not cross in this view.', 'दिख रहे हिस्से में रेखाएँ कहीं नहीं मिलतीं।')
              : null

  return (
    <ToolLayout
      title="Graphing calculator"
      lede="Type a function or an equation and see its graph. Zoom in, move sliders, and read where lines cross."
    >
      <div className="graph-layout">
        <div className="graph-left">
          <section className="panel graph-main" aria-label={L('Graph', 'ग्राफ़')}>
            <GraphCanvas
              lines={lines}
              frame={frame}
              onFrame={setFrame}
              size={size}
              onSize={(next) => setSize((old) => (old.width === next.width && old.height === next.height ? old : next))}
              points={current}
              spot={spot}
              onSpot={setSpot}
              look={look}
              degrees={angle === 'deg'}
              label={
                lines.length
                  ? L(
                      `Graph of ${lines.map((l) => l.text).join(', ')}`,
                      `${lines.map((l) => l.text).join(', ')} का ग्राफ़`,
                    )
                  : L('Empty graph', 'खाली ग्राफ़')
              }
              onHome={goHome}
              onFit={fit}
              scene={scene}
            />
          </section>
          <div className="graph-notes">
            <p className="hint graph-help">
              {touch
                ? L(
                    'Drag to move, pinch to zoom, and drag along a line to read its values.',
                    'हिलाने के लिए खींचें, पास या दूर के लिए दो उँगलियाँ चलाएँ, और मान पढ़ने के लिए रेखा पर उँगली फेरें।',
                  )
                : L(
                    'Drag to move. Click the graph, then use the wheel, the arrow keys, + and −. Point at a line to read its values.',
                    'हिलाने के लिए खींचें। ग्राफ़ पर क्लिक करें, फिर माउस का पहिया, तीर वाली कुंजियाँ, + और − चलाएँ। मान पढ़ने के लिए रेखा पर जाएँ।',
                  )}
            </p>
            <StatusText tone="quiet">{summary}</StatusText>
          </div>
        </div>

        <div className="graph-column">
          <section className="panel graph-side" aria-label={L('What to draw', 'क्या बनाना है')}>
            <ol className="graph-lines">
              {rows.map((item, index) => {
                const plot = plots[index]
                const wrong =
                  plot?.kind === 'error' && settled[index] === item.text ? calcMessage(plot.error, language) : null
                return (
                  <li key={item.id}>
                    <div className="graph-line">
                      <button
                        type="button"
                        className="graph-eye"
                        style={{ borderColor: colorOf(index) }}
                        aria-pressed={!item.hidden}
                        aria-label={L(`Show line ${index + 1}`, `पंक्ति ${index + 1} दिखाएँ`)}
                        title={item.hidden ? L('Show', 'दिखाएँ') : L('Hide', 'छिपाएँ')}
                        onClick={() =>
                          setRows((old) =>
                            old.map((other) => (other.id === item.id ? { ...other, hidden: !other.hidden } : other)),
                          )
                        }
                      >
                        <span>{index + 1}</span>
                        {item.hidden ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                      </button>
                      <input
                        id={inputId(item.id)}
                        className="text-input"
                        value={item.text}
                        maxLength={300}
                        placeholder="y = 2x + 1"
                        inputMode="text"
                        enterKeyHint="next"
                        autoCapitalize="none"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        dir="ltr"
                        aria-label={L(`Line ${index + 1}`, `पंक्ति ${index + 1}`)}
                        aria-invalid={wrong ? true : undefined}
                        aria-describedby={wrong ? `${inputId(item.id)}-error` : undefined}
                        onFocus={() => (lastRow.current = item.id)}
                        onChange={(event) => write(item.id, event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault()
                            const next = rows[index + 1]
                            if (next && !next.text) focusRow(next.id)
                            else addRow(index + 1)
                          } else if (event.key === 'Backspace' && !item.text && rows.length > 1) {
                            event.preventDefault()
                            setRows((old) => old.filter((other) => other.id !== item.id))
                            const before = rows[index - 1] ?? rows[1]
                            focusRow(before.id, before.text.length)
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="icon-btn btn-ghost"
                        aria-label={L(`Remove line ${index + 1}`, `पंक्ति ${index + 1} हटाएँ`)}
                        onClick={() => removeRow(item, index)}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                    {wrong ? (
                      <div id={`${inputId(item.id)}-error`}>
                        <ErrorText report={false}>{wrong}</ErrorText>
                      </div>
                    ) : plot?.kind === 'value' ? (
                      <p className="hint">
                        {plot.name} = {pointText(plot.value, 1)}
                      </p>
                    ) : null}
                  </li>
                )
              })}
            </ol>
            <button
              type="button"
              className="btn btn-block"
              disabled={rows.length >= MOST_ROWS}
              onClick={() => addRow()}
            >
              <Plus size={16} aria-hidden="true" />
              {rows.length >= MOST_ROWS
                ? L(`${MOST_ROWS} lines is the most`, `ज़्यादा से ज़्यादा ${MOST_ROWS} पंक्तियाँ`)
                : L('Add a line', 'पंक्ति जोड़ें')}
            </button>
            <div className="graph-keys" role="group" aria-label={L('Signs to insert', 'चिह्न डालें')}>
              {KEYS.map(({ label, insert: text, en, hi }) => (
                <button
                  key={label}
                  type="button"
                  className="graph-key"
                  aria-label={en && hi ? L(en, hi) : label}
                  // Keeps the keyboard of a phone open.
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => insert(text)}
                >
                  {label}
                </button>
              ))}
            </div>

            <Sliders
              letters={letters}
              sliders={sliders}
              onChange={(letter, change) =>
                setSliders((old) => ({ ...old, [letter]: change(old[letter] ?? NEW_SLIDER) }))
              }
            />

            <Segmented
              label={L('Angles in sin, cos and tan', 'sin, cos और tan में कोण')}
              value={angle}
              onChange={changeAngle}
              options={[
                { value: 'rad', label: L('Radians', 'रेडियन') },
                { value: 'deg', label: L('Degrees', 'डिग्री') },
              ]}
            />

            <div className="graph-examples">
              <h2>{L('Examples', 'उदाहरण')}</h2>
              <div className="chip-row">
                {EXAMPLES.map((example) => (
                  <button key={example.en} type="button" className="chip" onClick={() => openExample(example)}>
                    {L(example.en, example.hi)}
                  </button>
                ))}
              </div>
            </div>
          </section>
          <section className="panel graph-out" aria-label={L('Save or send', 'सेव करें या भेजें')}>
            <div className="row graph-actions">
              <button type="button" className="btn btn-primary" disabled={!picture} onClick={() => void download()}>
                <Download size={16} aria-hidden="true" />
                {L('Download picture', 'तस्वीर डाउनलोड करें')}
              </button>
              <CopyImageButton image={picture} />
              <SendMade from="graph" name="graph.png" make={picture} />
            </div>
            {failed ? (
              <ErrorText>
                {L('The picture could not be made. Try again.', 'तस्वीर नहीं बन सकी। फिर कोशिश करें।')}
              </ErrorText>
            ) : null}
          </section>
        </div>
      </div>

      {current.length ? (
        <section className="panel graph-points">
          <div className="panel-title">
            <h2>{L('Points in view', 'दिख रहे खास बिंदु')}</h2>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void copy(current.map((point) => `${nameOf(point)}: ${at(point)}`).join('\n'))}
            >
              {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied ? L('Copied', 'कॉपी हो गया') : L('Copy points', 'बिंदु कॉपी करें')}
            </button>
          </div>
          <ul>
            {current.slice(0, SHOWN_POINTS).map((point, index) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() =>
                    setSpot({
                      x: point.x,
                      y: point.y,
                      number: point.lines.length > 1 ? undefined : point.lines[0] + 1,
                      color: colorOf(point.lines[0]),
                    })
                  }
                >
                  <span>{nameOf(point)}</span>
                  <strong>{at(point)}</strong>
                </button>
              </li>
            ))}
          </ul>
          {current.length > SHOWN_POINTS ? (
            <p className="hint">
              {L(
                `Showing ${SHOWN_POINTS} of ${current.length}. Zoom in to see fewer. At most ${MOST_POINTS} of a kind are looked for on each line.`,
                `${current.length} में से ${SHOWN_POINTS} दिख रहे हैं। कम देखने के लिए पास लाएँ। हर रेखा पर एक तरह के ज़्यादा से ज़्यादा ${MOST_POINTS} बिंदु खोजे जाते हैं।`,
              )}
            </p>
          ) : null}
        </section>
      ) : null}

      <ValueTable lines={lines} />

      <details className="panel graph-window">
        <summary>{L('Set the window by numbers', 'संख्याओं से दृश्य तय करें')}</summary>
        <div className="graph-fields">
          {(
            [
              ['x0', L('Left edge, x', 'बाईं सीमा, x')],
              ['x1', L('Right edge, x', 'दाईं सीमा, x')],
              ['y0', L('Bottom, y', 'नीचे, y')],
              ['y1', L('Top, y', 'ऊपर, y')],
            ] as const
          ).map(([edge, label]) => (
            <div className="field" key={edge}>
              <span aria-hidden="true">{label}</span>
              <NumberBox label={label} value={Number(view[edge].toPrecision(6))} onChange={setEdge(edge)} />
            </div>
          ))}
          <button type="button" className="btn btn-sm" onClick={() => setFrame((old) => ({ ...old, stretch: 1 }))}>
            {L('Same scale on both axes', 'दोनों अक्षों पर एक ही पैमाना')}
          </button>
        </div>
      </details>
    </ToolLayout>
  )
}
