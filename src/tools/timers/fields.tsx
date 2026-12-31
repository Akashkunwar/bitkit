import { useEffect, useId, useRef, useState } from 'react'
import { plainDigits } from '../../lib/digits'
import { useI18n } from '../../lib/i18n'
import { HOUR, LONGEST, MINUTE, SECOND } from '../../lib/timers'

/** The number in a box, or 0 for an empty one. Digits of any keyboard count. */
const read = (text: string): number => Number(plainDigits(text).replace(/\D/g, '')) || 0

type CountProps = {
  label: string
  value: number
  low: number
  high: number
  onChange: (value: number) => void
  /** Said after the number, such as "min". */
  unit?: string
}

/** A whole number. It can be emptied while typing, and settles inside its limits when the box is left. */
export function CountField({ label, value, low, high, onChange, unit }: CountProps) {
  const [text, setText] = useState<string | null>(null)
  return (
    <label className="field">
      <span>
        {label}
        {unit ? <small className="timer-unit"> ({unit})</small> : null}
      </span>
      <input
        className="text-input"
        inputMode="numeric"
        maxLength={4}
        value={text ?? String(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setText(event.target.value)
          const typed = read(event.target.value)
          if (typed >= low && typed <= high) onChange(typed)
        }}
        onBlur={() => {
          if (text !== null) onChange(Math.min(high, Math.max(low, read(text))))
          setText(null)
        }}
      />
    </label>
  )
}

type Props = {
  /** What the time is for, when the boxes stand next to others. */
  label: string
  ms: number
  onChange: (ms: number) => void
  hours?: boolean
  most?: number
}

/**
 * A length of time in boxes of its own. 90 may be typed as minutes: it becomes
 * 1 hour 30 minutes once the boxes are left.
 */
export function DurationFields({ label, ms, onChange, hours = true, most = LONGEST }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [typed, setTyped] = useState<string[] | null>(null)
  const sent = useRef(ms)
  const labelId = useId()
  // Set from elsewhere, such as a preset: what was half typed is out of date.
  useEffect(() => {
    if (ms !== sent.current) setTyped(null)
    sent.current = ms
  }, [ms])

  const parts = hours
    ? [Math.floor(ms / HOUR), Math.floor((ms % HOUR) / MINUTE), Math.floor((ms % MINUTE) / SECOND)]
    : [Math.floor(ms / MINUTE), Math.floor((ms % MINUTE) / SECOND)]
  const shown = typed ?? parts.map(String)
  const names = [...(hours ? [L('Hours', 'घंटे')] : []), L('Minutes', 'मिनट'), L('Seconds', 'सेकंड')]
  const sizes = [...(hours ? [HOUR] : []), MINUTE, SECOND]

  const change = (index: number, text: string) => {
    const next = shown.map((part, i) => (i === index ? text : part))
    setTyped(next)
    const total = Math.min(
      most,
      next.reduce((sum, part, i) => sum + read(part) * sizes[i], 0),
    )
    sent.current = total
    onChange(total)
  }

  return (
    <div
      className="timer-duration"
      role="group"
      aria-labelledby={labelId}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setTyped(null)
      }}
    >
      <span id={labelId} className={hours ? 'visually-hidden' : 'timer-duration-label'}>
        {label}
      </span>
      {names.map((name, index) => (
        <label key={name} className="field">
          <span>{name}</span>
          <input
            className="text-input"
            inputMode="numeric"
            maxLength={4}
            value={shown[index]}
            onFocus={(event) => event.target.select()}
            onChange={(event) => change(index, event.target.value)}
          />
        </label>
      ))}
    </div>
  )
}
