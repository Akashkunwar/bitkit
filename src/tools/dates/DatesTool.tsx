import { useMemo } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { FormulaDesk } from '../../components/FormulaDesk'
import { dateFormulas } from '../../lib/dateMath'
import { useI18n } from '../../lib/i18n'

export default function DatesTool() {
  const { language } = useI18n()
  const formulas = useMemo(() => dateFormulas(language), [language])
  return (
    <ToolLayout
      title="Date maths"
      lede="ISO week, day of year, leap years, the span between two dates, relative time, and ISO 8601 dates and durations."
    >
      <div className="dtm-desk">
        <FormulaDesk formulas={formulas} />
      </div>
    </ToolLayout>
  )
}
