import { ToolLayout } from '../../components/ToolLayout'
import { FormulaDesk } from '../../components/FormulaDesk'
import { WORKSHOP_FORMULAS } from '../../lib/workshop'
import { formulasIn } from '../../lib/formulaHi'
import { useI18n } from '../../lib/i18n'

export default function WorkshopTool() {
  const { language } = useI18n()
  return (
    <ToolLayout
      title="Tips, prices & DIY calculators"
      lede="Tips, prices, savings, paint, tiles, concrete, freight weight, and a recipe scaled to new servings."
    >
      <FormulaDesk formulas={formulasIn(language, WORKSHOP_FORMULAS)} />
    </ToolLayout>
  )
}
