import { PresetBar } from '../../components/PresetBar'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { MONEY_CODES } from '../../lib/currency'
import { useI18n } from '../../lib/i18n'
import { usableSettings, useToolSettings } from '../../lib/prefs'
import { useShareLink } from '../../lib/shareLink'
import { useSavedMode } from '../../lib/useQueryMode'
import { useMoneyMenu } from '../finance/money'
import { CurrencyMenu } from '../finance/parts'
import { pick } from '../finance/settings'
import { NeedPanel } from './NeedPanel'
import { NpsPanel } from './NpsPanel'
import { DEFAULTS, MODES, NEED, NPS, RULES } from './settings'

export default function RetirementTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update, preview } = useToolSettings('retirement', DEFAULTS, RULES)
  const { currency, money } = useMoneyMenu()
  useShareLink({
    need: [pick(settings, NEED) as typeof NEED, preview],
    nps: [pick(settings, NPS) as typeof NPS, preview],
    currency: [currency.code, currency.show, MONEY_CODES],
  })
  const [mode, setMode] = useSavedMode(MODES, DEFAULTS.mode, settings.mode, (next) => update({ mode: next }))

  return (
    <ToolLayout
      title="Retirement and NPS calculator"
      lede="How much money life after work will take, what to invest for it, and the pension an NPS account buys."
    >
      <div className="toolbar finance-toolbar">
        <Segmented
          label={L('Calculator', 'कैलकुलेटर')}
          hideLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: 'need', label: L('How much you need', 'कितना चाहिए') },
            { value: 'nps', label: L('NPS pension', 'NPS पेंशन') },
          ]}
        />
        {mode === 'need' ? <CurrencyMenu code={currency.code} onChange={currency.set} /> : null}
      </div>
      {mode === 'need' ? (
        <NeedPanel s={settings} update={update} money={money} />
      ) : (
        <NpsPanel s={settings} update={update} />
      )}
      <PresetBar
        toolId="retirement"
        example={L('Retire at 55', '55 में रिटायर')}
        snapshot={{ ...settings, mode, currency: currency.code }}
        onApply={({ currency: code, ...value }) => {
          if (typeof code === 'string' && MONEY_CODES.includes(code)) currency.show(code)
          update(usableSettings(value, DEFAULTS, RULES))
          const next = MODES.find((item) => item === value.mode)
          if (next) setMode(next)
        }}
      />
    </ToolLayout>
  )
}
