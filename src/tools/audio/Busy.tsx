import { useI18n } from '../../lib/i18n'

type Props = { label: string; fraction?: number; onCancel?: () => void }

/** A progress line for long audio work. */
export function Busy({ label, fraction, onCancel }: Props) {
  const { language } = useI18n()
  const pct = fraction === undefined ? undefined : Math.round(Math.max(0, Math.min(1, fraction)) * 100)
  return (
    <div className="aud-busy">
      <div className="row">
        <span className="spinner" aria-hidden="true" />
        <span role="status">
          {label.replace(/[.…]+$/, '')}
          {/* Read out in steps of ten, so a screen reader is not flooded. */}
          <span className="visually-hidden">{pct === undefined ? '' : ` ${Math.floor(pct / 10) * 10}%`}</span>
        </span>
        {pct === undefined ? null : <span aria-hidden="true">{pct}%</span>}
        {onCancel ? (
          <button type="button" className="btn" onClick={onCancel}>
            {language === 'hi' ? 'रोकें' : 'Cancel'}
          </button>
        ) : null}
      </div>
      {pct === undefined ? null : (
        <div className="progress" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  )
}
