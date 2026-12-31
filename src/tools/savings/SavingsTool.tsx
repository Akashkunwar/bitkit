import { PresetBar } from '../../components/PresetBar'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { usableSettings, useToolSettings } from '../../lib/prefs'
import { useShareLink } from '../../lib/shareLink'
import { useSavedMode } from '../../lib/useQueryMode'
import { toInput } from '../../lib/dates'
import { useMoney } from '../finance/money'
import { FixedPanel, RecurringPanel } from './DepositPanels'
import { EpfPanel, PpfPanel, SukanyaPanel } from './SchemePanels'
import { DEFAULTS, MODES, RULES } from './settings'
import './savings.css'

export default function SavingsTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update, preview } = useToolSettings('savings', DEFAULTS, RULES)
  useShareLink({ settings: [{ ...settings, start: settings.start || toInput(new Date()) }, preview] })
  const [mode, setMode] = useSavedMode(MODES, DEFAULTS.mode, settings.mode, (next) => update({ mode: next }))
  // These schemes are all in rupees.
  const money = useMoney('INR')
  const Panel = { fd: FixedPanel, rd: RecurringPanel, ppf: PpfPanel, epf: EpfPanel, ssy: SukanyaPanel }[mode]

  return (
    <ToolLayout
      title="FD, RD, PPF and EPF calculator"
      lede="What a fixed or recurring deposit, PPF, EPF or Sukanya Samriddhi account is worth at the end, year by year."
    >
      <Segmented
        className="savings-modes"
        label={L('Account', 'खाता')}
        hideLabel
        value={mode}
        onChange={setMode}
        options={[
          { value: 'fd', label: L('Fixed deposit', 'एफ़डी (FD)') },
          { value: 'rd', label: L('Recurring deposit', 'आरडी (RD)') },
          { value: 'ppf', label: 'PPF' },
          { value: 'epf', label: 'EPF' },
          { value: 'ssy', label: L('Sukanya Samriddhi', 'सुकन्या समृद्धि') },
        ]}
      />
      <Panel s={settings} update={update} money={money} />
      <PresetBar
        toolId="savings"
        example={L('PPF, ₹5,000 a month', 'PPF, ₹5,000 महीना')}
        snapshot={{ ...settings, mode }}
        onApply={(value) => {
          update(usableSettings(value, DEFAULTS, RULES))
          const next = MODES.find((item) => item === value.mode)
          if (next) setMode(next)
        }}
      />
    </ToolLayout>
  )
}
