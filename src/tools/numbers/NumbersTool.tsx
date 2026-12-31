import { ToolLayout } from '../../components/ToolLayout'
import { FormulaDesk } from '../../components/FormulaDesk'
import { NUMBER_FORMULAS } from '../../lib/deskNumbers'
import { formulasIn } from '../../lib/formulaHi'
import { useI18n } from '../../lib/i18n'

export default function NumbersTool() {
  const { language } = useI18n()
  return (
    <ToolLayout
      title="Fractions, primes & statistics"
      lede="Roman numerals, factors, fractions, combinations, and the shape of a list of numbers."
    >
      <FormulaDesk formulas={formulasIn(language, NUMBER_FORMULAS)} />
    </ToolLayout>
  )
}
