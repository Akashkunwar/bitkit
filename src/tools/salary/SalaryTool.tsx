import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { MONEY, MONEY_CODES, moneyFormat, useCurrency } from '../../lib/currency'
import { formatMoney } from '../../lib/finance'
import { useI18n } from '../../lib/i18n'
import { useToolSettings } from '../../lib/prefs'
import { useShareLink } from '../../lib/shareLink'
import { useQueryMode } from '../../lib/useQueryMode'
import { pick } from '../finance/settings'
import { FreelancePanel } from './FreelancePanel'
import { GratuityPanel } from './GratuityPanel'
import { InHandPanel } from './InHandPanel'
import { PayPanel } from './PayPanel'
import { PowerPanel } from './PowerPanel'
import type { ShowMoney } from './numbers'
import { GRATUITY, IN_HAND, INDIA, INDIA_RULES } from './settings'
import './salary.css'

const TABS = ['pay', 'inhand', 'gratuity', 'freelance', 'power'] as const
type Tab = (typeof TABS)[number]

export default function SalaryTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'pay')
  const { settings, update, preview } = useToolSettings('salary', INDIA, INDIA_RULES)
  useShareLink({
    inhand: [pick(settings, IN_HAND) as typeof IN_HAND, preview],
    gratuity: [pick(settings, GRATUITY) as typeof GRATUITY, preview],
  })
  /** The two tabs about jobs in India are in rupees only. */
  const india = tab === 'inhand' || tab === 'gratuity'
  const { code: currency, set: setCurrency } = useCurrency(MONEY_CODES)
  const format = moneyFormat(currency)
  // Whole amounts stay short; anything with cents or paise shows both, so a $0.19 bulb is not $0.
  const money: ShowMoney = (value, digits = Math.round(value * 100) % 100 ? 2 : 0) => formatMoney(value, format, digits)

  return (
    <ToolLayout
      title="Salary & rates"
      lede={L(
        'In-hand pay from a CTC, gratuity, hourly to yearly pay, a freelance rate and electricity cost.',
        'CTC से हाथ में आने वाला वेतन, ग्रेच्युटी, घंटे से सालाना वेतन, फ़्रीलांस दर और बिजली का ख़र्च।',
      )}
    >
      <div className="row sal-top">
        <Segmented
          label={L('Calculator', 'कैलकुलेटर')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pay', label: L('Pay converter', 'वेतन बदलें') },
            { value: 'inhand', label: L('In-hand from CTC', 'CTC से हाथ में') },
            { value: 'gratuity', label: L('Gratuity', 'ग्रेच्युटी') },
            { value: 'freelance', label: L('Freelance rate', 'फ़्रीलांस दर') },
            { value: 'power', label: L('Electricity cost', 'बिजली का ख़र्च') },
          ]}
        />
        {india ? null : (
          <label className="field sal-currency">
            <span>{L('Currency', 'मुद्रा')}</span>
            <select className="text-input" value={currency} onChange={(event) => setCurrency(event.target.value)}>
              {MONEY_CODES.map((code) => (
                <option key={code} value={code}>
                  {MONEY[code].label[language]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Hidden, not removed, so that a look at another tab does not lose what was typed. */}
      <div hidden={tab !== 'pay'}>
        <PayPanel money={money} />
      </div>
      {tab === 'inhand' ? <InHandPanel s={settings} update={update} /> : null}
      {tab === 'gratuity' ? <GratuityPanel s={settings} update={update} /> : null}
      <div hidden={tab !== 'freelance'}>
        <FreelancePanel money={money} />
      </div>
      <div hidden={tab !== 'power'}>
        <PowerPanel money={money} />
      </div>
    </ToolLayout>
  )
}
