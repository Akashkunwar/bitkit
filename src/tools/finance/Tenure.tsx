import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { NumberBox } from './NumberBox'
import { MOST_YEARS, type TimeUnit } from './settings'
import { termText } from './words'

type Props = {
  label: string
  years: number
  unit: TimeUnit
  onChange: (years: number) => void
  onUnit: (unit: TimeUnit) => void
  /** How far the slider goes, in years. */
  slide?: number
}

/** The length of a loan, in years or in months. It is kept in years, so switching never changes the loan. */
export function Tenure({ label, years, unit, onChange, onUnit, slide = 30 }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const inMonths = unit === 'months'
  const months = Math.round(years * 12)
  return (
    <div className="tenure">
      <NumberBox
        label={label}
        suffix={inMonths ? L('months', 'महीने') : L('years', 'साल')}
        value={inMonths ? months : Math.round(years * 100) / 100}
        onChange={(next) => onChange(inMonths ? next / 12 : next)}
        whole={inMonths}
        max={inMonths ? MOST_YEARS * 12 : MOST_YEARS}
        hint={months % 12 || inMonths ? termText(months, L) : undefined}
        slider={inMonths ? { min: 1, max: slide * 12, step: 1 } : { min: 1, max: slide, step: 1 }}
      />
      <Segmented
        label={L('Count in', 'किसमें गिनें')}
        hideLabel
        value={unit}
        onChange={onUnit}
        options={[
          { value: 'years', label: L('Years', 'साल') },
          { value: 'months', label: L('Months', 'महीने') },
        ]}
      />
    </div>
  )
}
