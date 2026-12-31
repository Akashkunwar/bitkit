import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { splitList } from './shared'

export type RosterProps = {
  names: string[]
  roster: string
  onRoster: (value: string) => void
}

export function NamesField({
  value,
  onChange,
  label,
  rows = 6,
}: {
  value: string
  onChange: (value: string) => void
  label: string
  rows?: number
}) {
  const count = splitList(value).length
  return (
    <label className="field">
      <span className="room-field-head">
        {label} <em>{count}</em>
      </span>
      <textarea rows={rows} value={value} spellCheck={false} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

/** Controls on the left (or above on phones) and a big display stage. */
export function ModeShell({
  controls,
  result,
  title,
  wide,
}: {
  controls?: ReactNode
  result: ReactNode
  title: string
  /** Stage-first modes put the controls under the stage. */
  wide?: boolean
}) {
  return (
    <div className="room-layout" data-wide={wide || !controls || undefined}>
      {controls ? <section className="panel room-controls">{controls}</section> : null}
      <Stage title={title}>{result}</Stage>
    </div>
  )
}

function Stage({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const [full, setFull] = useState(false)
  const supported = typeof document !== 'undefined' && !!document.fullscreenEnabled
  useEffect(() => {
    const sync = () => setFull(!!ref.current && document.fullscreenElement === ref.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void ref.current?.requestFullscreen?.().catch(() => undefined)
  }
  return (
    <section ref={ref} className="room-stage" aria-label={title} data-full={full || undefined}>
      <header className="room-stage-head">
        <h2>{title}</h2>
        {supported ? (
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={toggle}
            aria-label={full ? 'Exit full screen' : 'Full screen'}
            title={full ? 'Exit full screen' : 'Full screen, for a projector or a TV'}
          >
            {full ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
          </button>
        ) : null}
      </header>
      <div className="room-stage-body">{children}</div>
    </section>
  )
}

/** A progress ring around a big readout. */
export function Ring({
  value,
  tone,
  small,
  children,
}: {
  value: number
  tone?: string
  small?: boolean
  children: ReactNode
}) {
  const r = 46
  const c = 2 * Math.PI * r
  return (
    <div className="room-ring" data-tone={tone} data-small={small || undefined}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={r} className="room-ring-track" />
        <circle
          cx="50"
          cy="50"
          r={r}
          className="room-ring-fill"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))}
        />
      </svg>
      <div className="room-ring-text">{children}</div>
    </div>
  )
}
