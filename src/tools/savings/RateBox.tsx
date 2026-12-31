import { parseDate } from '../../lib/dates'
import { showDate } from '../../lib/numberStyle'
import { RATES_CHECKED } from '../../lib/savings'
import { useI18n } from '../../lib/i18n'
import { NumberBox } from '../finance/NumberBox'

type Props = {
  value: number
  onChange: (rate: number) => void
  official: number
  /** The time the official rate is for, in words. */
  period: string
}

/** An interest rate the government sets: what it is now, when that was checked, and a way back to it. */
export function RateBox({ value, onChange, official, period }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const checked = showDate(parseDate(RATES_CHECKED)!, { day: 'numeric', month: 'long', year: 'numeric' }, language)
  return (
    <div className="rate-box">
      <NumberBox
        label={L('Interest rate (per year)', 'ब्याज दर (सालाना)')}
        suffix="%"
        value={value}
        onChange={onChange}
        max={100}
        slider={{ min: 4, max: 12, step: 0.05 }}
        hint={L(
          `The official rate is ${official}%, for ${period}. Last checked on ${checked}. It can change.`,
          `सरकारी दर ${official}% है, ${period} के लिए। आखिरी बार ${checked} को जाँची गई। यह बदल सकती है।`,
        )}
      />
      {value === official ? null : (
        <button type="button" className="btn" onClick={() => onChange(official)}>
          {L(`Use ${official}%`, `${official}% रखें`)}
        </button>
      )}
    </div>
  )
}
