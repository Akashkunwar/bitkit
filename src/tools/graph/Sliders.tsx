import { useEffect, useId, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { tryCalculate } from '../../lib/calc'
import { useI18n } from '../../lib/i18n'
import { NEW_SLIDER, type SliderValue } from './sliderValue'

const tidy = (value: number) => String(Number(value.toPrecision(10)))

type BoxProps = { label: string; value: number; onChange: (value: number) => void; className?: string }

/** Takes a number, or a sum such as pi/2. Half-typed text waits, and the last good number stays in use. */
export function NumberBox({ label, value, onChange, className = 'text-input' }: BoxProps) {
  const [typed, setTyped] = useState<string | null>(null)
  const wrong = typed !== null && tryCalculate(typed) === null
  return (
    <input
      className={className}
      // Not "decimal": the number pad of an iPhone has no minus.
      inputMode="text"
      autoCapitalize="none"
      autoComplete="off"
      spellCheck={false}
      aria-label={label}
      aria-invalid={wrong || undefined}
      value={typed ?? tidy(value)}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        setTyped(event.target.value)
        const next = tryCalculate(event.target.value)
        if (next !== null) onChange(next)
      }}
      onBlur={() => setTyped(null)}
    />
  )
}

type Props = {
  letters: readonly string[]
  sliders: Record<string, SliderValue>
  onChange: (letter: string, change: (slider: SliderValue) => SliderValue) => void
}

/** One slider for each letter in the lines that has no value yet. */
export function Sliders({ letters, sliders, onChange }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (!letters.length) return null
  return (
    <section className="graph-sliders" aria-label={L('Sliders', 'स्लाइडर')}>
      <h2>{L('Sliders', 'स्लाइडर')}</h2>
      {letters.map((letter) => (
        <LetterSlider
          key={letter}
          letter={letter}
          slider={sliders[letter] ?? NEW_SLIDER}
          onChange={(change) => onChange(letter, change)}
        />
      ))}
    </section>
  )
}

function LetterSlider({
  letter,
  slider,
  onChange,
}: {
  letter: string
  slider: SliderValue
  onChange: (change: (slider: SliderValue) => SliderValue) => void
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const id = useId()
  const [playing, setPlaying] = useState(false)
  const { value, min, max } = slider
  const range = max - min
  const step = range > 0 ? 10 ** Math.floor(Math.log10(range / 50)) : 0.1

  const latest = useRef(onChange)
  latest.current = onChange
  const way = useRef(1)
  useEffect(() => {
    if (!playing) return undefined
    let frame = 0
    let before = performance.now()
    const run = (time: number) => {
      // Eight seconds from one end to the other, also after a pause in another tab.
      const part = Math.min(50, time - before) / 8000
      before = time
      latest.current((now) => {
        const size = now.max - now.min
        let next = now.value + way.current * part * size
        if (next >= now.max) [next, way.current] = [now.max, -1]
        if (next <= now.min) [next, way.current] = [now.min, 1]
        return { ...now, value: next }
      })
      frame = window.requestAnimationFrame(run)
    }
    frame = window.requestAnimationFrame(run)
    return () => window.cancelAnimationFrame(frame)
  }, [playing])

  return (
    <div className="graph-slider">
      <div className="graph-slider-head">
        <label htmlFor={id}>
          <var>{letter}</var> =
        </label>
        <NumberBox
          label={L(`Value of ${letter}`, `${letter} का मान`)}
          value={Number(value.toPrecision(4))}
          onChange={(next) =>
            onChange((now) => ({ value: next, min: Math.min(now.min, next), max: Math.max(now.max, next) }))
          }
        />
        <button
          type="button"
          className="icon-btn"
          aria-pressed={playing}
          aria-label={
            playing
              ? L(`Stop moving ${letter}`, `${letter} को रोकें`)
              : L(`Move ${letter} by itself`, `${letter} को अपने आप चलाएँ`)
          }
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
      </div>
      <div className="graph-slider-track">
        <NumberBox
          label={L(`Lowest ${letter}`, `${letter} कम से कम`)}
          value={min}
          onChange={(next) =>
            next < max && onChange((now) => ({ ...now, min: next, value: Math.max(next, now.value) }))
          }
        />
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => {
            setPlaying(false)
            const next = Number(event.target.value)
            onChange((now) => ({ ...now, value: next }))
          }}
        />
        <NumberBox
          label={L(`Highest ${letter}`, `${letter} ज़्यादा से ज़्यादा`)}
          value={max}
          onChange={(next) =>
            next > min && onChange((now) => ({ ...now, max: next, value: Math.min(next, now.value) }))
          }
        />
      </div>
    </div>
  )
}
