import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import type { RegimeResult } from '../../lib/tax'
import type { Money } from '../finance/money'

type Regime = 'new' | 'old'
type Props = {
  regime: Regime
  onRegime: (regime: Regime) => void
  result: RegimeResult
  money: Money
}

const percent = (rate: number) => `${Number((rate * 100).toFixed(2))}%`

/** Slab by slab, then what is taken off and put on, down to the total. */
export function SlabTable({ regime, onRegime, result, money }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { show } = money
  const top = result.slabs.findLast(({ amount }) => amount > 0)
  const relieved = result.slabTax - result.rebate

  const range = (from: number, upto: number) =>
    from === 0
      ? L(`Up to ${show(upto)}`, `${show(upto)} तक`)
      : upto === Number.POSITIVE_INFINITY
        ? L(`Above ${show(from)}`, `${show(from)} से ऊपर`)
        : L(`${show(from)} to ${show(upto)}`, `${show(from)} से ${show(upto)}`)

  const after = [
    { label: L('Rebate for residents', 'निवासी को छूट (रिबेट)'), value: result.rebate, sign: '−' },
    {
      label: L(`Surcharge, ${percent(result.surchargeRate)}`, `सरचार्ज, ${percent(result.surchargeRate)}`),
      value: result.surcharge + result.relief,
      sign: '+',
    },
    { label: L('Marginal relief', 'सीमांत राहत'), value: result.relief, sign: '−' },
    {
      label: L('Health and education cess, 4%', 'स्वास्थ्य और शिक्षा उपकर, 4%'),
      value: result.cess,
      sign: '+',
    },
  ].filter(({ value }) => value > 0)

  return (
    <section className="tax-slabs" aria-labelledby="tax-slabs">
      <h2 id="tax-slabs">{L('Slab by slab', 'हर स्लैब का हिसाब')}</h2>
      <Segmented
        label={L('Regime to show', 'कौन सी व्यवस्था दिखाएँ')}
        value={regime}
        onChange={onRegime}
        options={[
          { value: 'new', label: L('New regime', 'नई व्यवस्था') },
          { value: 'old', label: L('Old regime', 'पुरानी व्यवस्था') },
        ]}
      />
      <p>
        {!top
          ? L('There is no taxable income.', 'कोई कर योग्य आय नहीं है।')
          : L(
              `Taxable income ${show(result.taxable)}. Your top rate is ${percent(top.rate)}, on the last ${show(top.amount)} only.`,
              `कर योग्य आय ${show(result.taxable)}। आपकी सबसे ऊँची दर ${percent(top.rate)} है, और वह सिर्फ़ आखिरी ${show(top.amount)} पर लगती है।`,
            )}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">{L('Slab', 'स्लैब')}</th>
            <th scope="col">{L('Your income in it', 'इसमें आपकी आय')}</th>
            <th scope="col">{L('Tax', 'टैक्स')}</th>
          </tr>
        </thead>
        <tbody>
          {result.slabs.map((line) => (
            <tr key={line.from} data-empty={line.amount === 0 || undefined} data-top={line === top || undefined}>
              <th scope="row">
                {range(line.from, line.upto)} <span className="tax-rate">{percent(line.rate)}</span>
              </th>
              <td>{show(line.amount)}</td>
              <td>{show(line.tax)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr data-strong>
            <th scope="row" colSpan={2}>
              {L('Tax by slabs', 'स्लैब से टैक्स')}
            </th>
            <td>{show(result.slabTax)}</td>
          </tr>
          {after.map((line) => (
            <tr key={line.label}>
              <th scope="row" colSpan={2}>
                {line.label}
              </th>
              <td>
                {line.sign} {show(line.value)}
              </td>
            </tr>
          ))}
          <tr data-strong>
            <th scope="row" colSpan={2}>
              {L('Total tax', 'कुल टैक्स')}
            </th>
            <td>{show(result.total)}</td>
          </tr>
        </tfoot>
      </table>
      {result.rebate > 0 && relieved === 0 ? (
        <p className="hint">
          {L(
            'The rebate takes the whole slab tax off, so nothing is due.',
            'रिबेट से स्लैब का पूरा टैक्स माफ़ हो जाता है, इसलिए कुछ देना नहीं है।',
          )}
        </p>
      ) : null}
    </section>
  )
}
