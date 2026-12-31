import { ToolLayout } from '../../components/ToolLayout'
import { FormulaDesk } from '../../components/FormulaDesk'
import { PHYSICS_FORMULAS } from '../../lib/physics'
import { formulasIn } from '../../lib/formulaHi'
import { useI18n } from '../../lib/i18n'

export default function PhysicsTool() {
  const { language } = useI18n()
  return (
    <ToolLayout
      title="Physics desk"
      lede="Ohm’s law, waves, energy, force, the ideal gas law, and half-life. Textbook formulas, solved for you."
    >
      <section className="panel phys-desk">
        <FormulaDesk formulas={formulasIn(language, PHYSICS_FORMULAS)} />
      </section>
    </ToolLayout>
  )
}
