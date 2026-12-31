import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { problemText, type MoneyError } from '../../lib/moneyError'
import { numberIn } from './numbers'

export function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        inputMode="decimal"
        autoComplete="off"
        maxLength={24}
        aria-invalid={Number.isNaN(numberIn(value)) || undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

export function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="stat" data-tone={accent ? 'accent' : undefined} data-long={value.length > 9 || undefined}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  )
}

export function Problem({ problem }: { problem: MoneyError | null }) {
  const { language } = useI18n()
  return problem ? <ErrorText report={false}>{problemText(problem, language)}</ErrorText> : null
}
