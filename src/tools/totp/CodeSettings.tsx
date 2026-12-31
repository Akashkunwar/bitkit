import { useI18n } from '../../lib/i18n'
import { OTP_ALGORITHMS, OTP_DIGITS, type OtpAlgorithm, type OtpSettings } from '../../lib/totp'
import { ALGORITHM_NAMES } from './words'

const PERIODS = [15, 30, 60, 90, 120]
type Props = { value: OtpSettings; onChange: (value: OtpSettings) => void }

export function CodeSettings({ value, onChange }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const periods = [...new Set([...PERIODS, value.period])].sort((a, b) => a - b)
  return (
    <div className="totp-settings">
      <label className="field">
        <span>{L('Digits', 'अंक')}</span>
        <select
          className="text-input"
          value={value.digits}
          onChange={(event) => onChange({ ...value, digits: Number(event.target.value) })}
        >
          {OTP_DIGITS.map((digits) => (
            <option key={digits} value={digits}>
              {digits}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{L('New code every', 'नया कोड हर')}</span>
        <select
          className="text-input"
          value={value.period}
          onChange={(event) => onChange({ ...value, period: Number(event.target.value) })}
        >
          {periods.map((period) => (
            <option key={period} value={period}>
              {L(`${period} seconds`, `${period} सेकंड`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{L('Algorithm', 'एल्गोरिदम')}</span>
        <select
          className="text-input"
          value={value.algorithm}
          onChange={(event) => onChange({ ...value, algorithm: event.target.value as OtpAlgorithm })}
        >
          {OTP_ALGORITHMS.map((algorithm) => (
            <option key={algorithm} value={algorithm}>
              {ALGORITHM_NAMES[algorithm]}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
