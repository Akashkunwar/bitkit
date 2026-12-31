import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { Signed } from '../../components/SignButton'
import { ErrorText } from '../../components/ErrorText'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import {
  amountToWords,
  CURRENCIES,
  groupDigits,
  integerToWords,
  moneyWord,
  titleCase,
  type WordScale,
} from '../../lib/numwords'
import { useCurrency } from '../../lib/currency'
import { useI18n } from '../../lib/i18n'
import { useShareLink } from '../../lib/shareLink'
import { readTyped } from '../../lib/typedNumber'

const CODES = CURRENCIES.map((entry) => entry.code)

export default function NumWordsTool() {
  const [raw, setRaw] = useState('125000.50')
  const { code: currencyCode, set: setCurrencyCode, show: showCurrency } = useCurrency(CODES)
  const [scale, setScale] = useState<WordScale>(
    () => CURRENCIES.find((entry) => entry.code === currencyCode)?.scale ?? 'indian',
  )
  const [chequeStyle, setChequeStyle] = useState(true)
  useShareLink({
    amount: [raw, setRaw],
    currency: [currencyCode, showCurrency, CODES],
    scale: [scale, setScale, ['indian', 'international']],
    cheque: [chequeStyle, setChequeStyle],
  })
  const { copied, copy } = useCopied()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const wordLanguage = language === 'hi' ? 'hi' : 'en'

  useHandoff((payload) => {
    const text = payload.text?.trim() ?? ''
    if (readTyped(text)) return setRaw(text)
    const value = text.replace(/[^\d.-]/g, '')
    if (value && Number.isFinite(Number(value))) setRaw(value)
  })

  const currency = CURRENCIES.find((c) => c.code === currencyCode) ?? CURRENCIES[0]
  // Kept exact: past 90 lakh crore an ordinary number no longer holds the paise.
  const value = useMemo(() => readTyped(raw), [raw])

  const output = useMemo(() => {
    if (!value) return null
    try {
      return {
        money: amountToWords(value, {
          scale,
          language: wordLanguage,
          major: currency.major,
          minor: currency.minor,
          chequeStyle,
        }),
        plain: integerToWords(Number(value.n / value.d), scale, wordLanguage),
        grouped: groupDigits(value, scale),
      }
    } catch {
      return { error: true }
    }
  }, [value, scale, currency, chequeStyle, wordLanguage])

  const rows =
    output && !('error' in output)
      ? [
          { label: L('Amount in words', 'शब्दों में राशि'), value: titleCase(output.money) },
          ...(language === 'hi' ? [] : [{ label: 'Lowercase', value: output.money }]),
          { label: L('Whole number only', 'सिर्फ़ पूरी संख्या'), value: titleCase(output.plain) },
          { label: L('Grouped digits', 'कॉमा के साथ अंक'), value: `${currency.symbol}${output.grouped}` },
        ]
      : []

  return (
    <ToolLayout
      title="Number to words"
      lede="Spell out an amount for a cheque or an invoice, in the Indian or international scale."
    >
      <div className="grid-2">
        <div className="field">
          <label className="field-label" htmlFor="numwords-amount">
            {L('Amount', 'राशि')}
          </label>
          <Signed label={L('Amount', 'राशि')} value={raw} onChange={setRaw}>
            <input
              id="numwords-amount"
              className="text-input tabular"
              inputMode="decimal"
              value={raw}
              aria-invalid={!value || undefined}
              onChange={(e) => setRaw(e.target.value)}
            />
          </Signed>
        </div>
        <label className="field">
          <span>{L('Currency', 'मुद्रा')}</span>
          <select
            className="text-input"
            value={currencyCode}
            onChange={(e) => {
              const next = CURRENCIES.find((c) => c.code === e.target.value)
              setCurrencyCode(e.target.value)
              if (next) setScale(next.scale)
            }}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.symbol} {c.code}, {moneyWord(c.major, 2, wordLanguage)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="numwords-options">
        <Segmented
          label={L('Scale', 'गिनने का तरीका')}
          value={scale}
          onChange={setScale}
          options={[
            { value: 'indian', label: L('Indian: lakh, crore', 'भारतीय: लाख, करोड़') },
            { value: 'international', label: L('International: million', 'अंतरराष्ट्रीय: मिलियन') },
          ]}
        />
        <label className="row numwords-only">
          <input type="checkbox" checked={chequeStyle} onChange={(e) => setChequeStyle(e.target.checked)} />
          {L('Add “only”, as cheques expect', 'अंत में “मात्र” जोड़ें, जैसा चेक पर लिखते हैं')}
        </label>
      </div>

      {!value ? (
        <ErrorText>
          {/\d,\d/.test(raw)
            ? L('Use a point for paise, as in 125.50.', 'पैसे के लिए बिंदु लिखें, जैसे 125.50।')
            : L('Type an amount in digits, such as 1,25,000.50.', 'राशि अंकों में लिखें, जैसे 1,25,000.50।')}
        </ErrorText>
      ) : output && 'error' in output ? (
        <ErrorText>
          {L(
            'That number is too large to spell out exactly.',
            'यह संख्या इतनी बड़ी है कि शब्दों में सही-सही नहीं लिखी जा सकती।',
          )}
        </ErrorText>
      ) : (
        <div className="result-list">
          {rows.map((row) => (
            <div key={row.label} className="result-row numwords-row">
              <span className="numwords-label">{row.label}</span>
              <span className="numwords-value">{row.value}</span>
              <button type="button" className="btn btn-sm" onClick={() => void copy(row.value, row.label)}>
                {copied === row.label ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
              </button>
            </div>
          ))}
        </div>
      )}

      <SendTo from="numwords" text={rows[0]?.value ?? raw} />
    </ToolLayout>
  )
}
