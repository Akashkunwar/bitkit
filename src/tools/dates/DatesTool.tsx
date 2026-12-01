import { ToolLayout } from '../../components/ToolLayout'
import { FormulaDesk } from '../../components/FormulaDesk'
import { DATE_FORMULAS } from '../../lib/dateMath'

export default function DatesTool() {
  return (
    <ToolLayout
      title="Date maths"
      lede="ISO week, day of year, leap years, the span between two dates, relative time, and ISO 8601 dates and durations."
    >
      <div className="dtm-desk">
        <FormulaDesk formulas={DATE_FORMULAS} />
      </div>
    </ToolLayout>
  )
}
