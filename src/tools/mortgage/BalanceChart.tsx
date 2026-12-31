import type { LoanPlan } from '../../lib/loan'
import type { Money } from '../finance/money'
import type { Words } from '../finance/words'

type Props = {
  plan: LoanPlan
  /** The same loan without anything extra. Null when nothing extra is paid. */
  plain: LoanPlan | null
  principal: number
  money: Money
  L: Words
}

const W = 600
const H = 200

/** What is still owed over time, with and without the extra payments. */
export function BalanceChart({ plan, plain, principal, money, L }: Props) {
  const months = Math.max(plain?.rows.length ?? 0, plan.rows.length)
  const path = (rows: LoanPlan['rows']) =>
    [
      `M0 0`,
      ...rows.map(
        (row) => `L${((row.month / months) * W).toFixed(1)} ${(H - (row.balance / principal) * H).toFixed(1)}`,
      ),
    ].join(' ')
  const main = path(plan.rows)
  const end = ((plan.rows.length / months) * W).toFixed(1)
  return (
    <figure className="balance-chart">
      <svg
        viewBox={`0 -4 ${W} ${H + 6}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={
          plain
            ? L(
                `What you still owe falls from ${money.show(principal)} to zero in ${plan.rows.length} months, and in ${plain.rows.length} months without the extra payments.`,
                `बाकी लोन ${money.show(principal)} से ${plan.rows.length} महीनों में शून्य होता है, और अतिरिक्त भुगतान के बिना ${plain.rows.length} महीनों में।`,
              )
            : L(
                `What you still owe falls from ${money.show(principal)} to zero in ${plan.rows.length} months.`,
                `बाकी लोन ${money.show(principal)} से ${plan.rows.length} महीनों में शून्य होता है।`,
              )
        }
      >
        <path d={`${main} L${end} ${H} L0 ${H} Z`} className="balance-area" />
        {plain ? <path d={path(plain.rows)} className="balance-plain" /> : null}
        <path d={main} className="balance-line" />
      </svg>
      <figcaption>
        <span className="balance-key" data-kind="plan" /> {L('Still owed', 'बाकी लोन')}
        {plain ? (
          <>
            <span className="balance-key" data-kind="plain" /> {L('Without extra payments', 'अतिरिक्त भुगतान के बिना')}
          </>
        ) : null}
      </figcaption>
    </figure>
  )
}
