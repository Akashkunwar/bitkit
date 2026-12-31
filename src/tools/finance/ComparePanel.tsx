import { Plus, X } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { Peek, PeekArea, PeekBar } from '../../components/Peek'
import { useI18n } from '../../lib/i18n'
import { DEFAULT_OFFERS, MAX_LOAN_MONTHS, offerCost, readOffers, writeOffers, type Offer } from '../../lib/loan'
import { attempt } from '../../lib/moneyError'
import { useRemoval } from '../../lib/useRemoval'
import type { Money } from './money'
import { NumberBox } from './NumberBox'
import { Problem } from './parts'
import { MOST_MONEY, type Settings, type Update } from './settings'
import { termText } from './words'

const NAMES = ['A', 'B', 'C']

export function ComparePanel({ s, update, money }: { s: Settings; update: Update; money: Money }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const offers = readOffers(s.offers) ?? DEFAULT_OFFERS
  const save = (next: Offer[]) => update({ offers: writeOffers(next) })
  const change = (at: number, patch: Partial<Offer>) =>
    save(offers.map((offer, i) => (i === at ? { ...offer, ...patch } : offer)))

  const name = (at: number) => L(`Loan ${NAMES[at]}`, `लोन ${NAMES[at]}`)
  const costs = offers.map((offer) => attempt(() => offerCost(offer)))
  const worked = costs.flatMap(({ value }, at) => (value ? [{ at, ...value }] : []))
  const complete = worked.length === offers.length
  /** Every loan that shares the lowest number, unless they all do. */
  const lowest = (of: (cost: (typeof worked)[number]) => number | null) => {
    if (!complete) return []
    const least = Math.min(...worked.map((cost) => of(cost) ?? Infinity))
    const best = worked.filter((cost) => Math.abs((of(cost) ?? Infinity) - least) < 0.005).map(({ at }) => at)
    return best.length === worked.length ? [] : best
  }
  const sameLoan = offers.every((offer) => offer.amount === offers[0].amount && offer.months === offers[0].months)
  const cheapest = lowest(({ cost, trueRate }) => (sameLoan ? cost : trueRate))
  const saving = complete
    ? Math.max(...worked.map(({ cost }) => cost)) - Math.min(...worked.map(({ cost }) => cost))
    : 0
  const verdict = !complete
    ? ''
    : !cheapest.length
      ? L('They cost the same.', 'सब की लागत बराबर है।')
      : cheapest.length > 1
        ? L(`${cheapest.map(name).join(' and ')} cost the least.`, `${cheapest.map(name).join(' और ')} सबसे सस्ते हैं।`)
        : sameLoan
          ? L(
              `${name(cheapest[0])} costs the least. It saves ${money.show(saving)} against the dearest.`,
              `${name(cheapest[0])} सबसे सस्ता है। सबसे महँगे के मुकाबले ${money.show(saving)} बचते हैं।`,
            )
          : L(
              `${name(cheapest[0])} has the lowest real rate. The loans differ in size or time, so compare the rate, not the total.`,
              `${name(cheapest[0])} की असली दर सबसे कम है। लोन की रकम या समय अलग है, इसलिए कुल रकम नहीं, दर की तुलना करें।`,
            )

  const lines: { label: string; value: (at: number) => string; best: number[] }[] = [
    { label: L('EMI', 'EMI'), value: (at) => money.show(costs[at].value!.payment), best: lowest((c) => c.payment) },
    {
      label: L('Total interest', 'कुल ब्याज'),
      value: (at) => money.show(costs[at].value!.interest),
      best: sameLoan ? lowest((c) => c.interest) : [],
    },
    { label: L('Fee', 'फ़ीस'), value: (at) => money.show(costs[at].value!.fee), best: [] },
    {
      label: L('Interest and fee', 'ब्याज और फ़ीस'),
      value: (at) => money.show(costs[at].value!.cost),
      best: sameLoan ? lowest((c) => c.cost) : [],
    },
    {
      label: L('Everything you pay', 'कुल भुगतान'),
      value: (at) => money.show(costs[at].value!.paid),
      best: sameLoan ? lowest((c) => c.paid) : [],
    },
    {
      label: L('Real yearly rate', 'असली सालाना दर'),
      value: (at) => {
        const rate = costs[at].value!.trueRate
        return rate === null ? '—' : `${rate.toFixed(2)}%`
      },
      best: lowest((c) => c.trueRate),
    },
  ]

  return (
    <PeekArea className="compare">
      <div className="compare-inputs">
        <PeekBar />
        <div className="compare-cards">
          {offers.map((offer, at) => (
            <section key={at} className="panel" aria-label={name(at)}>
              <div className="compare-head">
                <h2>{name(at)}</h2>
                {offers.length > 2 ? (
                  <button
                    type="button"
                    className="icon-btn btn-ghost"
                    aria-label={L(`Remove ${name(at)}`, `${name(at)} हटाएँ`)}
                    onClick={() =>
                      takeOut(
                        s.offers,
                        (next) => update({ offers: next(s.offers) }),
                        writeOffers(offers.filter((_, i) => i !== at)),
                        { name: name(at) },
                      )
                    }
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <NumberBox
                label={L('Loan amount', 'लोन की रकम')}
                prefix={money.symbol}
                locale={money.locale}
                value={offer.amount}
                onChange={(amount) => change(at, { amount })}
                max={MOST_MONEY}
              />
              <NumberBox
                label={L('Interest rate (per year)', 'ब्याज दर (सालाना)')}
                suffix="%"
                value={offer.rate}
                onChange={(rate) => change(at, { rate })}
                max={100}
              />
              <Segmented
                block
                label={L('Kind of rate', 'दर किस तरह की है')}
                value={offer.kind}
                onChange={(kind) => change(at, { kind })}
                options={[
                  { value: 'reducing', label: L('Reducing', 'घटते बैलेंस पर') },
                  { value: 'flat', label: L('Flat', 'फ़्लैट') },
                ]}
              />
              <NumberBox
                label={L('Tenure', 'समय')}
                suffix={L('months', 'महीने')}
                whole
                value={offer.months}
                onChange={(months) => change(at, { months })}
                max={MAX_LOAN_MONTHS}
                hint={termText(offer.months, L)}
              />
              <NumberBox
                label={L('Fees, with tax', 'फ़ीस, टैक्स के साथ')}
                prefix={money.symbol}
                locale={money.locale}
                value={offer.fee}
                onChange={(fee) => change(at, { fee })}
                max={MOST_MONEY}
              />
              <Problem problem={costs[at].problem} />
            </section>
          ))}
        </div>
        {offers.length < 3 ? (
          <button type="button" className="btn" onClick={() => save([...offers, { ...offers[offers.length - 1] }])}>
            <Plus size={16} aria-hidden="true" />
            {L('Add a third loan', 'तीसरा लोन जोड़ें')}
          </button>
        ) : null}
      </div>

      <section className="panel finance-results" data-result>
        {complete ? (
          <>
            {cheapest.length === 1 ? (
              <Peek label={sameLoan ? L('Costs the least', 'सबसे सस्ता') : L('Lowest real rate', 'सबसे कम असली दर')}>
                {name(cheapest[0])}
                {', '}
                {costs[cheapest[0]].value!.trueRate?.toFixed(2)}%
              </Peek>
            ) : (
              <Peek label={L('Result', 'नतीजा')}>{verdict}</Peek>
            )}
            <p className="compare-verdict">{verdict}</p>
            <table className="compare-table" data-count={offers.length}>
              <thead>
                <tr>
                  <td />
                  {offers.map((_, at) => (
                    <th key={at} scope="col">
                      {name(at)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.label}>
                    <th scope="row">{line.label}</th>
                    {offers.map((_, at) => (
                      <td key={at} data-loan={name(at)} data-best={line.best.includes(at) || undefined}>
                        {line.value(at)}
                        {line.best.includes(at) ? (
                          <span className="visually-hidden"> {L('(lowest)', '(सबसे कम)')}</span>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">
              {L(
                'A flat rate charges interest on the whole loan until the end, even on what you have paid back, so it costs far more than the same reducing rate. The real rate turns both into one kind and counts the fee.',
                'फ़्लैट दर में आख़िर तक पूरे लोन पर ब्याज लगता है, चुकाए हुए हिस्से पर भी, इसलिए यह उतनी ही घटते बैलेंस वाली दर से बहुत महँगी पड़ती है। असली दर दोनों को एक जैसा बनाती है और फ़ीस भी गिनती है।',
              )}
            </p>
          </>
        ) : (
          <p className="hint">{L('Fill in each loan to compare them.', 'तुलना के लिए हर लोन की जानकारी भरें।')}</p>
        )}
      </section>
    </PeekArea>
  )
}
