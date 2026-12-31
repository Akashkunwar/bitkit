import { useEffect, useId, useState } from 'react'
import { parseDecimal } from '../../lib/health'
import { useI18n } from '../../lib/i18n'
import { numberLocale } from '../../lib/numberStyle'

type Props = {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max: number
  /** Whole numbers only, such as months. */
  whole?: boolean
  prefix?: string
  suffix?: string
  hint?: string
  /** The locale digits are grouped in. */
  locale?: string
  /** Adds a slider for a rough choice. It may reach less far than what can be typed. */
  slider?: { min?: number; max: number; step: number }
}

const write = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(value)

/**
 * A number typed the way people write it, 10,00,000 or १०,००,०००, or dragged.
 * What cannot be used stays in the box with a note under it, and the last good
 * number goes on being used until it is put right.
 */
export function NumberBox({
  label,
  value,
  onChange,
  min = 0,
  max,
  whole,
  prefix,
  suffix,
  hint,
  locale,
  slider,
}: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const id = useId()
  const noteId = useId()
  const grouping = locale ?? numberLocale()
  /** What is in the box while it is being typed in, or when it cannot be used. */
  const [draft, setDraft] = useState<string | null>(null)

  const read = (text: string): { value: number; problem: string | null } => {
    const typed = text.trim() ? parseDecimal(text) : 0
    if (typed === null) return { value: 0, problem: L('Type a number here.', 'यहाँ संख्या लिखें।') }
    if (whole && !Number.isInteger(typed)) {
      return { value: 0, problem: L('Type a whole number.', 'पूरी संख्या लिखें।') }
    }
    if (typed < min) {
      return {
        value: 0,
        problem: L(`The least is ${write(min, grouping)}.`, `कम से कम ${write(min, grouping)} लिखें।`),
      }
    }
    if (typed > max) {
      return {
        value: 0,
        problem: L(`The most is ${write(max, grouping)}.`, `ज़्यादा से ज़्यादा ${write(max, grouping)} लिखें।`),
      }
    }
    return { value: typed, problem: null }
  }
  const now = draft === null ? null : read(draft)
  const problem = now?.problem ?? null

  // A saved set, a link or Undo changed the number: show that one.
  useEffect(() => {
    setDraft((text) => {
      if (text === null) return null
      const typed = text.trim() ? parseDecimal(text) : 0
      return typed === value ? text : typed === null || typed < min || typed > max ? text : null
    })
  }, [value, min, max])

  return (
    <div className="field number-slider money-box" data-slider={!!slider}>
      <div className="number-slider-head">
        <label htmlFor={id}>{label}</label>
        <div className="number-slider-input" data-invalid={problem ? true : undefined}>
          {prefix ? <span aria-hidden="true">{prefix.trim()}</span> : null}
          <input
            id={id}
            type="text"
            inputMode={whole ? 'numeric' : 'decimal'}
            autoComplete="off"
            maxLength={24}
            value={draft ?? write(value, grouping)}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem || hint ? noteId : undefined}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              const text = event.target.value
              setDraft(text)
              const typed = read(text)
              if (!typed.problem) onChange(typed.value)
            }}
            onBlur={() => {
              if (!problem) setDraft(null)
            }}
          />
          {suffix ? <span aria-hidden="true">{suffix}</span> : null}
        </div>
      </div>
      {slider ? (
        <input
          type="range"
          aria-label={L(`${label}, slider`, `${label}, स्लाइडर`)}
          min={slider.min ?? min}
          max={slider.max}
          step={slider.step}
          value={Math.min(slider.max, Math.max(slider.min ?? min, value))}
          onChange={(event) => {
            setDraft(null)
            onChange(Number(event.target.value))
          }}
        />
      ) : null}
      {problem ? (
        <p id={noteId} className="status-bad" role="alert">
          {problem}
        </p>
      ) : hint ? (
        <p id={noteId} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
