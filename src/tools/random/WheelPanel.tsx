import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { showNumber } from '../../lib/numberStyle'
import {
  angleForCentre,
  joinEntries,
  parseEntries,
  pickWeighted,
  readWeight,
  wheelSlices,
  type Slice,
} from '../../lib/randomize'
import { playCheer, playTicks, SPIN_CURVE, SPIN_SECONDS, tickTimes } from '../../lib/wheelSound'
import { useFullscreen } from '../games/engine/fullscreen'

/** More slices than this are too thin for a name. */
const MOST_LABELS = 90
/** More than this are thinner than a line, so the wheel is drawn with fewer. */
const MOST_SLICES = 360
const STAND_IN = Array.from({ length: 72 }, () => '')

/** Keeps a slice label readable: text on the left half is turned the other way round. */
function uprightDeg(mid: number) {
  const deg = ((((mid * 180) / Math.PI) % 360) + 360) % 360
  return deg > 90 && deg < 270 ? deg + 180 : deg
}

const isStill = () =>
  document.documentElement.dataset.motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Cuts between whole letters, so a Hindi vowel sign or an emoji is not torn off. */
function shorten(text: string, most: number): string {
  const letters =
    typeof Intl.Segmenter === 'function'
      ? [...new Intl.Segmenter().segment(text)].map((part) => part.segment)
      : [...text]
  return letters.length > most ? `${letters.slice(0, most - 1).join('')}…` : text
}

function SliceArt({ slice, only, label }: { slice: Slice; only: boolean; label: boolean }) {
  const { start, end } = slice
  const point = (angle: number) => `${(Math.cos(angle) * 100).toFixed(2)},${(Math.sin(angle) * 100).toFixed(2)}`
  const mid = (start + end) / 2
  // As tall as the slice is wide where the name stands.
  const size = Math.min(9, Math.max(2.4, (end - start) * 52))
  const x = Math.cos(mid) * 62
  const y = Math.sin(mid) * 62
  return (
    <g>
      <path
        d={
          only
            ? 'M-100,0 a100,100 0 1,0 200,0 a100,100 0 1,0 -200,0'
            : `M0,0 L${point(start)} A100,100 0 ${end - start > Math.PI ? 1 : 0},1 ${point(end)} Z`
        }
        fill={slice.colour}
      />
      {label ? (
        <text
          x={x}
          y={y}
          fill="#fff"
          fontSize={size.toFixed(1)}
          textAnchor="middle"
          dominantBaseline="middle"
          transform={`rotate(${uprightDeg(mid)}, ${x}, ${y})`}
        >
          {shorten(slice.label, Math.floor(120 / size))}
        </text>
      ) : null}
    </g>
  )
}

type Props = {
  text: string
  onText: (text: string) => void
  /** The box with the list, which the teams use as well. */
  entriesField: (locked: boolean) => ReactNode
  removeWinner: boolean
  onRemoveWinner: (on: boolean) => void
  sound: boolean
  onSound: (on: boolean) => void
  winner: string | null
  onWinner: (name: string | null) => void
  children: ReactNode
}

export function WheelPanel({
  text,
  onText,
  entriesField,
  removeWinner,
  onRemoveWinner,
  sound,
  onSound,
  winner,
  onWinner,
  children,
}: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [spinning, setSpinning] = useState(false)
  const [angle, setAngle] = useState(0)
  /** What the wheel stopped on. It stays drawn after the winner has left the list, under the pointer. */
  const [stopped, setStopped] = useState<{ drawn: string; next: string } | null>(null)
  const spinTimer = useRef<number | undefined>(undefined)
  const hush = useRef<() => void>(() => undefined)
  const stage = useRef<HTMLDivElement>(null)
  const full = useFullscreen(stage)

  const lines = useMemo(() => parseEntries(text), [text])
  // Any other change of the list, by hand or by a saved wheel, draws the wheel anew.
  const drawnText = stopped?.next === text ? stopped.drawn : text
  const entries = useMemo(() => parseEntries(drawnText).map(readWeight), [drawnText])
  const slices = useMemo(
    () =>
      wheelSlices(
        entries.map(({ label }) => label),
        entries.map(({ weight }) => weight),
      ),
    [entries],
  )
  const shown = useMemo(() => (slices.length > MOST_SLICES ? wheelSlices(STAND_IN) : slices), [slices])
  const weighted = useMemo(() => lines.some((line) => readWeight(line).weight > 1), [lines])

  useEffect(
    () => () => {
      window.clearTimeout(spinTimer.current)
      hush.current()
    },
    [],
  )

  const spin = () => {
    if (!lines.length || spinning) return
    const list = lines.map(readWeight)
    const index = pickWeighted(list.map(({ weight }) => weight))
    const fresh = wheelSlices(
      list.map(({ label }) => label),
      list.map(({ weight }) => weight),
    )
    const { start, end } = fresh[index]
    const to = angleForCentre(((start + end) / 2) * (180 / Math.PI), 5, angle)
    const still = isStill()
    setSpinning(true)
    onWinner(null)
    setStopped(null)
    setAngle(to)
    if (sound && !still)
      hush.current = playTicks(tickTimes(fresh.length > MOST_SLICES ? wheelSlices(STAND_IN) : fresh, angle, to))
    // Must not end before the transition on the wheel does. With motion off there is nothing to wait for.
    spinTimer.current = window.setTimeout(
      () => {
        setSpinning(false)
        onWinner(list[index].label)
        if (sound) playCheer()
        if (removeWinner) {
          const next = joinEntries(lines.filter((_, i) => i !== index))
          setStopped({ drawn: text, next })
          onText(next)
        }
      },
      still ? 200 : SPIN_SECONDS * 1000 + 100,
    )
  }

  const count = showNumber(lines.length)
  return (
    <div className="random-wheel">
      <section className="panel">
        {entriesField(spinning)}
        <p className="hint">
          {L(
            'Write * 3 after a name to give it three chances instead of one.',
            'किसी नाम को एक की जगह तीन मौके देने हों तो उसके बाद * 3 लिखें।',
          )}
        </p>
        <label className="random-check">
          <input type="checkbox" checked={removeWinner} onChange={(event) => onRemoveWinner(event.target.checked)} />
          {L('Remove the winner after each spin', 'हर बार विजेता को हटाएँ')}
        </label>
        <p className="hint">
          {stopped?.next === text
            ? L(
                `Winner removed. ${count} left for the next spin.`,
                `विजेता हटा दिया गया। अगले स्पिन के लिए ${count} बाकी।`,
              )
            : weighted
              ? L(
                  `${count} ${lines.length === 1 ? 'entry' : 'entries'} on the wheel. A wider slice has more chances.`,
                  `पहिए पर ${count} नाम। जिसका हिस्सा चौड़ा है, उसके मौके ज़्यादा हैं।`,
                )
              : L(
                  `${count} ${lines.length === 1 ? 'entry' : 'entries'} on the wheel. Each has the same chance.`,
                  `पहिए पर ${count} नाम। सबका मौका बराबर है।`,
                )}
        </p>
        {children}
      </section>
      <div ref={stage} className="random-wheel-stage" data-full={full.active} data-pseudo={full.pseudo}>
        <div className="wheel-wrap">
          <div className="wheel-pointer" aria-hidden="true" />
          <svg
            className="wheel"
            viewBox="-105 -105 210 210"
            role="img"
            aria-label={L(`Wheel with ${entries.length} entries`, `${entries.length} नामों वाला पहिया`)}
          >
            {/* The slices turn, not the picture: a turned square is wider and pushed phones sideways. */}
            <g
              style={{
                transform: `rotate(${angle}deg)`,
                transition: spinning ? `transform ${SPIN_SECONDS}s cubic-bezier(${SPIN_CURVE.join(',')})` : 'none',
              }}
            >
              {shown.map((slice, i) => (
                <SliceArt key={i} slice={slice} only={shown.length === 1} label={shown.length <= MOST_LABELS} />
              ))}
            </g>
          </svg>
        </div>
        <div className="random-wheel-side">
          <button
            type="button"
            className="btn btn-primary btn-lg random-spin"
            disabled={!lines.length || spinning}
            onClick={spin}
          >
            {spinning ? L('Spinning…', 'घूम रहा है…') : winner ? L('Spin again', 'फिर घुमाएँ') : L('Spin', 'घुमाएँ')}
          </button>
          <p className="random-winner" role="status">
            {winner ? (
              <strong dir="auto">{winner}</strong>
            ) : spinning ? null : (
              <span>
                {lines.length
                  ? L('Press Spin to pick one.', 'एक चुनने के लिए “घुमाएँ” दबाएँ।')
                  : L('Add some entries first.', 'पहले कुछ नाम जोड़ें।')}
              </span>
            )}
          </p>
          <div className="row">
            <button type="button" className="btn" aria-pressed={sound} onClick={() => onSound(!sound)}>
              {sound ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
              {sound ? L('Sound on', 'आवाज़ चालू') : L('Sound off', 'आवाज़ बंद')}
            </button>
            <button type="button" className="btn" onClick={full.toggle}>
              {full.active ? <Minimize2 size={17} aria-hidden="true" /> : <Maximize2 size={17} aria-hidden="true" />}
              {full.active ? L('Exit full screen', 'पूरी स्क्रीन से बाहर') : L('Full screen', 'पूरी स्क्रीन')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
