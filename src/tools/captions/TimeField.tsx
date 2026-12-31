import { useId, useState } from 'react'
import { Minus, Plus, Timer } from 'lucide-react'
import { parseClock, showClock } from '../../lib/captions'
import type { Translate } from '../audio/messages'
import './timefield.css'

type Props = {
  label: string
  value: number
  onChange: (seconds: number) => void
  /** Takes the time shown in the player. */
  onNow?: () => void
  L: Translate
}

/** A time that can be typed, nudged by a tenth of a second, or taken from the player. */
export function TimeField({ label, value, onChange, onNow, L }: Props) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const typed = draft === null ? value : parseClock(draft)

  const commit = () => {
    if (draft === null || typed === null) return
    setDraft(null)
    if (Math.abs(typed - value) > 0.0005) onChange(typed)
  }

  return (
    <div className="cap-timefield">
      <label htmlFor={id}>{label}</label>
      <div className="cap-timefield-row">
        <button
          type="button"
          className="icon-btn"
          aria-label={L(`${label}: 0.1 seconds earlier`, `${label}: 0.1 सेकंड पहले`)}
          onClick={() => onChange(Math.max(0, value - 0.1))}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <input
          id={id}
          className="text-input"
          value={draft ?? showClock(value)}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={typed === null}
          aria-describedby={typed === null ? `${id}-bad` : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            else if (e.key === 'Escape') setDraft(null)
          }}
        />
        <button
          type="button"
          className="icon-btn"
          aria-label={L(`${label}: 0.1 seconds later`, `${label}: 0.1 सेकंड बाद`)}
          onClick={() => onChange(value + 0.1)}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        {onNow ? (
          <button
            type="button"
            className="icon-btn"
            aria-label={L(`${label}: use the time in the player`, `${label}: प्लेयर का समय लें`)}
            title={L('Use the time in the player', 'प्लेयर का समय लें')}
            onClick={onNow}
          >
            <Timer size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {typed === null ? (
        <p id={`${id}-bad`} className="status-bad" role="alert">
          {L('Write a time like 1:23.5', 'समय ऐसे लिखें: 1:23.5')}
        </p>
      ) : null}
    </div>
  )
}
