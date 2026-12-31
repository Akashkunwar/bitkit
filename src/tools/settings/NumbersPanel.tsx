import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { MONEY, MONEY_CODES, saveCurrency, startCurrency } from '../../lib/currency'
import { useI18n } from '../../lib/i18n'
import { setNumberStyle, showDate, showNumber, useNumberStyle, type NumberStyle } from '../../lib/numberStyle'

/** How every tool writes numbers and dates, and the currency the money tools start in. */
export function NumbersPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const style = useNumberStyle()
  const [currency, setCurrency] = useState(() => startCurrency(MONEY_CODES))
  const today = showDate(new Date(), { day: 'numeric', month: 'long', year: 'numeric' }, language)
  return (
    <section className="panel" id="numbers" aria-labelledby="numbers-title">
      <h2 id="numbers-title">{L('Numbers and money', 'अंक और पैसे')}</h2>
      <Segmented<NumberStyle>
        label={L('Commas in large numbers', 'बड़ी संख्याओं में अल्पविराम')}
        value={style}
        options={[
          { value: 'auto', label: L('Match this device', 'डिवाइस जैसे') },
          { value: 'indian', label: '10,00,000' },
          { value: 'international', label: '1,000,000' },
        ]}
        onChange={setNumberStyle}
      />
      <p className="hint" role="status">
        {L(
          `Now: ${showNumber(1234567.5)}, and dates as ${today}.`,
          `अभी: ${showNumber(1234567.5)}, और तारीख़ ऐसे: ${today}।`,
        )}{' '}
        {style === 'auto'
          ? L(
              'Rupees are written in lakhs and other money in thousands.',
              'रुपये लाख में और बाकी मुद्राएँ हज़ार में लिखी जाती हैं।',
            )
          : null}
      </p>
      <label className="field settings-currency">
        <span>{L('Money tools start in', 'पैसे वाले उपकरण इस मुद्रा से शुरू हों')}</span>
        <select
          value={currency}
          onChange={(event) => {
            setCurrency(event.target.value)
            saveCurrency(event.target.value)
          }}
        >
          {MONEY_CODES.map((code) => (
            <option key={code} value={code}>
              {MONEY[code].label[language]}
            </option>
          ))}
        </select>
      </label>
    </section>
  )
}
