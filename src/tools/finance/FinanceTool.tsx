import { useEffect } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { PresetBar } from '../../components/PresetBar'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { MONEY_CODES } from '../../lib/currency'
import { useI18n } from '../../lib/i18n'
import { encodeSettingsToHash, usableSettings, useToolSettings } from '../../lib/prefs'
import { useShareLink } from '../../lib/shareLink'
import { moveTaxSettings } from '../../lib/taxSettings'
import { useSavedMode } from '../../lib/useQueryMode'
import { ComparePanel } from './ComparePanel'
import { CagrPanel, CompoundPanel, DiscountPanel } from './GrowthPanels'
import { InvestPanel } from './InvestPanel'
import { LoanPanel } from './LoanPanel'
import { useMoneyMenu } from './money'
import { CurrencyMenu } from './parts'
import { XirrPanel } from './XirrPanel'
import { BASIC, DEFAULTS, EXTRA, LATER, MODES, pick, RULES, type Settings } from './settings'

const TAX_PAGE = '/income-tax'

export default function FinanceTool() {
  const [params] = useSearchParams()
  const { hash } = useLocation()
  // Income tax was a tab here once. Old links bring their numbers along.
  if (params.get('mode') === 'tax') return <Navigate replace to={{ pathname: TAX_PAGE, hash }} />
  return <Calculators />
}

function Calculators() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const navigate = useNavigate()
  const { settings, update, preview } = useToolSettings('finance', DEFAULTS, RULES)
  const { currency, money } = useMoneyMenu()
  // The next change here is saved without them.
  useEffect(() => void moveTaxSettings(), [])
  useShareLink({
    // Before there was a choice, every link was worked out with a twelfth.
    settings: [pick(settings, BASIC) as typeof BASIC, (linked) => preview({ sipWay: LATER.sipWay, ...linked })],
    more: [pick(settings, EXTRA) as typeof EXTRA, preview],
    later: [pick(settings, LATER) as typeof LATER, preview],
    currency: [currency.code, currency.show, MONEY_CODES],
  })
  const [mode, setMode] = useSavedMode(MODES, DEFAULTS.mode, settings.mode, (next) => update({ mode: next }))
  const s: Settings = { ...settings, mode }
  const Panel = {
    emi: LoanPanel,
    compare: ComparePanel,
    sip: InvestPanel,
    compound: CompoundPanel,
    cagr: CagrPanel,
    xirr: XirrPanel,
    discount: DiscountPanel,
  }[mode]

  return (
    <ToolLayout
      title={L('Finance calculators', 'वित्त कैलकुलेटर')}
      lede={L(
        'Loan EMI, loans side by side, SIP and investment plans, compound interest, CAGR, XIRR and discounts.',
        'लोन EMI, लोन की तुलना, SIP और निवेश, चक्रवृद्धि ब्याज, CAGR, XIRR और छूट।',
      )}
    >
      <div className="toolbar finance-toolbar">
        <Segmented
          label={L('Calculator', 'कैलकुलेटर')}
          hideLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: 'emi', label: L('Loan EMI', 'लोन EMI') },
            { value: 'compare', label: L('Compare loans', 'लोन की तुलना') },
            { value: 'sip', label: L('SIP and goals', 'SIP और लक्ष्य') },
            { value: 'compound', label: L('Compound interest', 'चक्रवृद्धि ब्याज') },
            { value: 'cagr', label: 'CAGR' },
            { value: 'xirr', label: 'XIRR' },
            { value: 'discount', label: L('Discount', 'छूट') },
          ]}
        />
        <CurrencyMenu code={currency.code} onChange={currency.set} />
      </div>

      <Panel s={s} update={update} money={money} />

      <PresetBar
        toolId="finance"
        example={L('Home loan, 20 years', 'होम लोन, 20 साल')}
        snapshot={{ ...s, currency: currency.code }}
        onApply={({ currency: code, ...value }) => {
          if (value.mode === 'tax') {
            void navigate({ pathname: TAX_PAGE, hash: encodeSettingsToHash(value) })
            return
          }
          if (typeof code === 'string' && MONEY_CODES.includes(code)) currency.show(code)
          update(usableSettings(value, DEFAULTS, RULES))
          const next = MODES.find((item) => item === value.mode)
          if (next) setMode(next)
        }}
      />
    </ToolLayout>
  )
}
