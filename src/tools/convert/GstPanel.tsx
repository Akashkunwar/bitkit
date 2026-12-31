import { useId, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { divide, exact, showExact, type Exact } from '../../lib/exact'
import { GST_RATES, gstBill, readAmount, readRate, rupees } from '../../lib/gst'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'

const percent = (value: Exact) => `${showExact(value).text}%`

/** GST on a price, or the GST already inside it, with the CGST and SGST or the IGST a bill has to name. */
export function GstPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const ratesId = useId()
  const [amount, setAmount] = useState('1000')
  const [rate, setRate] = useState('18')
  const [way, setWay] = useState<'add' | 'remove'>('add')
  const [place, setPlace] = useState<'same' | 'other'>('same')

  const price = readAmount(amount)
  const share = readRate(rate)
  const bill = price && share ? gstBill(price, share, { inside: way === 'remove', sameState: place === 'same' }) : null

  const lines: [string, string][] =
    bill && share
      ? [
          [L('Price without GST', 'GST के बिना कीमत'), rupees(bill.base)],
          ...(bill.half
            ? (['CGST', 'SGST'].map((name) => [
                `${name} (${percent(divide(share, exact(2)))})`,
                rupees(bill.half!),
              ]) as [string, string][])
            : [[`IGST (${percent(share)})`, rupees(bill.tax)] as [string, string]]),
          ...(bill.half ? [[L('GST in all', 'कुल GST'), rupees(bill.tax)] as [string, string]] : []),
        ]
      : []
  const total = bill ? rupees(bill.total) : ''
  const totalName = L('Price with GST', 'GST के साथ कीमत')
  const text = bill ? [...lines, [totalName, total]].map(([name, value]) => `${name}: ${value}`).join('\n') : ''

  return (
    <div className="split">
      <section className="panel stack">
        <Segmented
          block
          label={L('What to do', 'क्या करना है')}
          value={way}
          options={[
            { value: 'add', label: L('Add GST', 'GST जोड़ें') },
            { value: 'remove', label: L('Take GST out', 'GST अलग करें') },
          ]}
          onChange={setWay}
        />
        <label className="field">
          <span>
            {way === 'add' ? L('Price without GST', 'GST के बिना कीमत') : L('Price with GST', 'GST के साथ कीमत')}
          </span>
          <input
            className="text-input"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <div className="field">
          <span id={ratesId}>{L('GST rate', 'GST की दर')}</span>
          <div className="conv-rates" role="group" aria-labelledby={ratesId}>
            {GST_RATES.map((each) => (
              <button
                key={each}
                type="button"
                className="btn"
                aria-pressed={rate.trim() === each}
                onClick={() => setRate(each)}
              >
                {each}%
              </button>
            ))}
            <label className="conv-rate">
              <input
                className="text-input"
                inputMode="decimal"
                aria-label={L('GST rate in percent', 'GST की दर, प्रतिशत में')}
                value={rate}
                onChange={(event) => setRate(event.target.value)}
              />
              <span aria-hidden="true">%</span>
            </label>
          </div>
        </div>
        <Segmented
          block
          label={L('Buyer and seller', 'ख़रीदार और विक्रेता')}
          value={place}
          options={[
            { value: 'same', label: L('Same state', 'एक ही राज्य में') },
            { value: 'other', label: L('Different states', 'अलग राज्यों में') },
          ]}
          onChange={setPlace}
        />
        <p className="hint">
          {place === 'same'
            ? L(
                'Inside one state the tax is split in two equal parts: CGST for the centre and SGST for the state.',
                'एक ही राज्य में टैक्स दो बराबर हिस्सों में बँटता है: केंद्र का CGST और राज्य का SGST।',
              )
            : L(
                'Between two states the whole tax is IGST. The rate stays the same.',
                'दो राज्यों के बीच पूरा टैक्स IGST होता है। दर वही रहती है।',
              )}
        </p>
      </section>
      <aside className="panel stack">
        <div role="status">
          {bill ? (
            <div className="conv-stats">
              {lines.map(([name, value]) => (
                <div key={name} className="stat">
                  <span className="stat-label">{name}</span>
                  <span className="stat-value">{value}</span>
                </div>
              ))}
              <div className="stat" data-tone="accent">
                <span className="stat-label">{totalName}</span>
                <span className="stat-value">{total}</span>
              </div>
            </div>
          ) : null}
        </div>
        <ErrorText>
          {!price
            ? L('Type the price as a number, such as 1000 or 1,00,000.', 'कीमत अंकों में लिखें, जैसे 1000 या 1,00,000।')
            : !share
              ? L('Type a rate from 0 to 100.', '0 से 100 के बीच की दर लिखें।')
              : null}
        </ErrorText>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={!text} onClick={() => void copy(text)}>
            {copied ? L('Copied', 'कॉपी हुआ') : L('Copy the lines', 'सब पंक्तियाँ कॉपी करें')}
          </button>
        </div>
        <SendTo from="convert" text={text || undefined} />
      </aside>
    </div>
  )
}
