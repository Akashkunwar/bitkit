type Props = { label: string; fraction?: number; onCancel?: () => void }

/** A progress line for long audio work. */
export function Busy({ label, fraction, onCancel }: Props) {
  const pct = fraction === undefined ? undefined : Math.round(Math.max(0, Math.min(1, fraction)) * 100)
  return (
    <div className="aud-busy" role="status" aria-live="polite">
      <div className="row">
        <span className="spinner" aria-hidden="true" />
        <span>
          {label}
          {pct === undefined ? '…' : ` — ${pct}%`}
        </span>
        {onCancel ? (
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
      {pct === undefined ? null : (
        <div className="progress">
          <span style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  )
}
