import { useEffect, useRef } from 'react'
import { announce } from '../lib/announce'
import { useI18n } from '../lib/i18n'

type Props = {
  /** What is happening, such as "Shrinking page 3 of 40". */
  label: string
  /** From 0 to 1. Leave out when there is no way to tell. */
  value?: number
  /** Adds a Stop button. */
  onStop?: () => void
}

/**
 * A job in progress: the label, a bar and, if it can be stopped, a button.
 * The label is spoken at the start and at each quarter, not for every page.
 */
export function JobProgress({ label, value, onStop }: Props) {
  const { language } = useI18n()
  const percent = value === undefined ? undefined : Math.round(Math.min(1, Math.max(0, value)) * 100)
  const quarter = percent === undefined ? 0 : Math.floor(percent / 25)
  const latest = useRef(label)
  latest.current = label
  useEffect(() => announce(latest.current), [quarter])

  return (
    <div className="job-progress">
      <div className="job-progress-text">
        <span>{label}</span>
        {percent === undefined ? null : <span aria-hidden="true">{percent}%</span>}
      </div>
      <div
        className="progress"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        data-unknown={percent === undefined || undefined}
      >
        <span style={percent === undefined ? undefined : { width: `${percent}%` }} />
      </div>
      {onStop ? (
        <button type="button" className="btn btn-sm" onClick={onStop}>
          {language === 'hi' ? 'रोकें' : 'Stop'}
        </button>
      ) : null}
    </div>
  )
}
