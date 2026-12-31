import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { DateField } from '../../components/DateField'
import { Segmented } from '../../components/Segmented'
import { parseDate, toInput } from '../../lib/dates'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import { dateLocale, numberLocale, showDate } from '../../lib/numberStyle'
import { usualOrder, type DateOrder } from '../../lib/time'
import { useRemoval } from '../../lib/useRemoval'
import {
  EXAMPLE_FLOWS,
  MOST_FLOWS,
  nextMonth,
  pasteFlows,
  readFlows,
  writeFlows,
  xirr,
  type Flow,
} from '../../lib/xirr'
import type { Money } from './money'
import { NumberBox } from './NumberBox'
import { Panels, Problem, Stat } from './parts'
import { ScheduleTable } from './ScheduleTable'
import { MOST_MONEY, type Settings, type Update } from './settings'
import { termText, type Words } from './words'
import './xirr.css'

/** Each row has a calendar and boxes, so a long list shows its newest rows and keeps the rest folded. */
const AT_ONCE = 12

const percent = (value: number) =>
  `${new Intl.NumberFormat(numberLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value * 100)}%`

/** The yearly return of amounts that went in and came out on any day. */
export function XirrPanel({ s, update, money }: { s: Settings; update: Update; money: Money }) {
  const { language } = useI18n()
  const L: Words = (en, hi) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [whole, setWhole] = useState(false)
  const flows = readFlows(s.flows) ?? EXAMPLE_FLOWS
  const save = (next: Flow[]) => update({ flows: writeFlows(next) })
  const change = (at: number, patch: Partial<Flow>) =>
    save(flows.map((flow, i) => (i === at ? { ...flow, ...patch } : flow)))
  const remove = (next: Flow[], name?: string) =>
    takeOut(s.flows, (edit) => update({ flows: edit(s.flows) }), writeFlows(next), name ? { name } : {})
  const day = (iso: string) => {
    const date = parseDate(iso)
    return date
      ? showDate(date, { day: 'numeric', month: 'short', year: 'numeric' }, language)
      : L('No date', 'तारीख़ नहीं')
  }
  const hidden = whole ? 0 : Math.max(0, flows.length - AT_ONCE)
  const full = flows.length >= MOST_FLOWS
  const isExample = s.flows === writeFlows(EXAMPLE_FLOWS)

  return (
    <Panels
      inputs={
        <>
          <p className="hint">
            {L(
              'Add every amount on the day it moved. The last row is usually what it is all worth today.',
              'हर रकम उस दिन की तारीख़ के साथ जोड़ें जब वह गई या आई। आख़िरी पंक्ति में अक्सर आज की कुल कीमत होती है।',
            )}
            {isExample ? ` ${L('These rows are an example.', 'ये पंक्तियाँ एक उदाहरण हैं।')}` : ''}
          </p>
          {hidden ? (
            <button type="button" className="btn" onClick={() => setWhole(true)}>
              {L(
                hidden === 1 ? 'Show the first row' : `Show the first ${hidden} rows`,
                hidden === 1 ? 'पहली पंक्ति दिखाएँ' : `पहली ${hidden} पंक्तियाँ दिखाएँ`,
              )}
            </button>
          ) : null}
          <ol className="flow-list">
            {flows.map((flow, at) =>
              at < hidden ? null : (
                <li key={at} className="flow-row">
                  <DateField
                    label={L(`Date of row ${at + 1}`, `पंक्ति ${at + 1} की तारीख़`)}
                    value={flow.day}
                    onChange={(next) => change(at, { day: next })}
                  />
                  <select
                    className="select-inline"
                    aria-label={L(`Row ${at + 1}: put in or got back`, `पंक्ति ${at + 1}: लगाया या वापस मिला`)}
                    value={flow.way}
                    onChange={(event) => change(at, { way: event.target.value as Flow['way'] })}
                  >
                    <option value="in">{L('Put in', 'लगाया')}</option>
                    <option value="out">{L('Got back', 'मिला')}</option>
                  </select>
                  <NumberBox
                    label={L(`Amount of row ${at + 1}`, `पंक्ति ${at + 1} की रकम`)}
                    prefix={money.symbol}
                    locale={money.locale}
                    value={flow.amount}
                    onChange={(amount) => change(at, { amount })}
                    max={MOST_MONEY}
                  />
                  <button
                    type="button"
                    className="icon-btn btn-ghost"
                    aria-label={L(`Remove row ${at + 1}`, `पंक्ति ${at + 1} हटाएँ`)}
                    onClick={() =>
                      remove(
                        flows.filter((_, i) => i !== at),
                        `${day(flow.day)}, ${money.show(flow.amount)}`,
                      )
                    }
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </li>
              ),
            )}
          </ol>
          <div className="row finance-out">
            <button
              type="button"
              className="btn"
              disabled={full}
              onClick={() =>
                save([
                  ...flows,
                  { day: flows.at(-1)?.day ? nextMonth(flows.at(-1)!.day) : toInput(new Date()), way: 'in', amount: 0 },
                ])
              }
            >
              <Plus size={16} aria-hidden="true" />
              {L('Add a row', 'पंक्ति जोड़ें')}
            </button>
            {flows.length ? (
              <button type="button" className="btn btn-ghost" onClick={() => remove([])}>
                {L('Clear all', 'सब हटाएँ')}
              </button>
            ) : null}
          </div>
          {full ? (
            <p className="hint">
              {L(`${MOST_FLOWS} rows is the most.`, `ज़्यादा से ज़्यादा ${MOST_FLOWS} पंक्तियाँ।`)}
            </p>
          ) : null}
          <AddMonthly {...{ flows, save, money, L, isExample }} />
          <Paste {...{ flows, save, L, isExample }} />
        </>
      }
      results={<Answer {...{ flows, money, L, day }} />}
    />
  )
}

function Answer({ flows, money, L, day }: { flows: Flow[]; money: Money; L: Words; day: (iso: string) => string }) {
  const result = attempt(() => xirr(flows))
  const found = result.value
  if (!found) return <Problem problem={result.problem} />
  const { show, words } = money
  const months = Math.max(1, Math.round(found.days / 30.4375))
  const sorted = flows.filter(({ amount }) => amount > 0).sort((a, b) => a.day.localeCompare(b.day))
  return (
    <>
      <div className="stat-grid">
        <Stat label="XIRR" value={percent(found.rate)} sub={L('Return a year', 'सालाना रिटर्न')} tone="accent" peek />
        <Stat label={L('You put in', 'आपने लगाया')} value={show(found.put)} sub={words(found.put)} />
        <Stat label={L('You got back', 'आपको वापस मिला')} value={show(found.back)} sub={words(found.back)} />
        <Stat
          label={found.gain < 0 ? L('Loss', 'नुकसान') : L('Gain', 'फ़ायदा')}
          value={show(Math.abs(found.gain))}
          sub={L(
            `${percent(found.gain / found.put)} of what you put in`,
            `लगाई रकम का ${percent(found.gain / found.put)}`,
          )}
        />
        <Stat
          label={L('First to last date', 'पहली से आख़िरी तारीख़')}
          value={found.days < 31 ? L(`${found.days} days`, `${found.days} दिन`) : termText(months, L)}
        />
      </div>
      {found.several ? (
        <p className="finance-warning" role="status">
          {L(
            'More than one yearly return fits these amounts, because money went in again after coming out. This is the one nearest to zero, so read it with care.',
            'इन रकमों पर एक से ज़्यादा सालाना रिटर्न बैठते हैं, क्योंकि पैसा निकलने के बाद फिर लगा। यह शून्य के सबसे पास वाला है, इसलिए इसे सावधानी से देखें।',
          )}
        </p>
      ) : null}
      <p className="hint">
        {found.days < 365
          ? L(
              'All this happened in less than a year. The figure shows what a full year at the same pace would give, so it looks larger than what you made.',
              'यह सब एक साल से कम में हुआ। यह आँकड़ा बताता है कि इसी रफ़्तार से पूरे साल में कितना होता, इसलिए असली बदलाव से बड़ा दिखता है।',
            )
          : L(
              'XIRR counts how long each amount was invested. It is the same sum as XIRR in Excel and Google Sheets, with 365 days to a year.',
              'XIRR गिनता है कि हर रकम कितने समय लगी रही। Excel और Google Sheets का XIRR भी यही हिसाब करता है, साल के 365 दिन मानकर।',
            )}
      </p>
      <ScheduleTable
        title={L('All amounts by date', 'तारीख़ के हिसाब से सारी रकमें')}
        fileName="xirr"
        money={money}
        columns={[
          { label: L('Date', 'तारीख़') },
          { label: L('Put in', 'लगाया'), money: true },
          { label: L('Got back', 'वापस मिला'), money: true },
        ]}
        rows={sorted.map(({ day: on, way, amount }) => [
          day(on),
          way === 'in' ? amount : '',
          way === 'out' ? amount : '',
        ])}
      />
    </>
  )
}

type AddProps = { flows: Flow[]; save: (next: Flow[]) => void; L: Words; isExample: boolean }

/** A SIP without typing sixty rows. */
function AddMonthly({ flows, save, money, L, isExample }: AddProps & { money: Money }) {
  const [amount, setAmount] = useState(5_000)
  const [first, setFirst] = useState(() => `${new Date().getFullYear() - 1}-01-05`)
  const [last, setLast] = useState(() => toInput(new Date()))
  const kept = isExample ? [] : flows
  const start = parseDate(first)
  const made: Flow[] = []
  if (start && parseDate(last) && amount > 0) {
    // Counted from the first day each time, so a SIP on the 31st stays on the last day of the month.
    for (let month = 0; made.length <= MOST_FLOWS; month += 1) {
      const end = new Date(start.getFullYear(), start.getMonth() + month + 1, 0).getDate()
      const on = toInput(new Date(start.getFullYear(), start.getMonth() + month, Math.min(start.getDate(), end)))
      if (on > last) break
      made.push({ day: on, way: 'in', amount })
    }
  }
  const tooMany = kept.length + made.length > MOST_FLOWS
  return (
    <details className="finance-more flow-add">
      <summary>{L('Add a payment made every month', 'हर महीने की किस्त जोड़ें')}</summary>
      <NumberBox
        label={L('Paid each month', 'हर महीने की रकम')}
        prefix={money.symbol}
        locale={money.locale}
        value={amount}
        onChange={setAmount}
        max={MOST_MONEY}
      />
      <div className="flow-dates">
        <label className="field">
          <span>{L('First payment', 'पहली किस्त')}</span>
          <DateField value={first} onChange={setFirst} />
        </label>
        <label className="field">
          <span>{L('Last payment', 'आख़िरी किस्त')}</span>
          <DateField value={last} onChange={setLast} />
        </label>
      </div>
      <button
        type="button"
        className="btn"
        disabled={!made.length || tooMany}
        onClick={() => save([...kept, ...made].sort((a, b) => a.day.localeCompare(b.day)))}
      >
        {made.length && !tooMany
          ? made.length === 1
            ? L('Add 1 payment', '1 किस्त जोड़ें')
            : L(`Add ${made.length} payments`, `${made.length} किस्तें जोड़ें`)
          : L('Add payments', 'किस्तें जोड़ें')}
      </button>
      {tooMany ? (
        <p className="hint" role="status">
          {L(`That makes more than ${MOST_FLOWS} rows.`, `इससे ${MOST_FLOWS} से ज़्यादा पंक्तियाँ हो जाएँगी।`)}
        </p>
      ) : made.length ? null : (
        <p className="hint" role="status">
          {L('The last payment has to be after the first.', 'आख़िरी किस्त पहली के बाद की होनी चाहिए।')}
        </p>
      )}
    </details>
  )
}

function Paste({ flows, save, L, isExample }: AddProps) {
  const { language } = useI18n()
  const [text, setText] = useState('')
  const [order, setOrder] = useState<DateOrder>(() => usualOrder(dateLocale(language) ?? 'en-IN'))
  const [skipped, setSkipped] = useState<string[]>([])
  const read = pasteFlows(text, order)
  /** Stays after adding, so the rows that were left out can still be seen. */
  const unread = text ? read.skipped : skipped
  const kept = isExample ? [] : flows
  const room = MOST_FLOWS - kept.length
  return (
    <details className="finance-more flow-add">
      <summary>{L('Paste rows from a sheet', 'शीट से पंक्तियाँ चिपकाएँ')}</summary>
      <label className="field">
        <span>{L('One row on each line: date, amount', 'हर लाइन में एक पंक्ति: तारीख़, रकम')}</span>
        <textarea
          rows={5}
          value={text}
          spellCheck={false}
          placeholder={'05/01/2025, -5000\n05/02/2025, -5000\n31/12/2026, 11500'}
          onChange={(event) => {
            setText(event.target.value)
            setSkipped([])
          }}
        />
      </label>
      <p className="hint">
        {L(
          'Money you put in has a minus. If no amount has one, all of them count as put in.',
          'लगाए हुए पैसे के आगे माइनस लिखें। किसी में भी माइनस न हो, तो सब लगाया हुआ माना जाएगा।',
        )}
      </p>
      <Segmented
        label={L('05/01/2025 means', '05/01/2025 यानी')}
        value={order}
        onChange={setOrder}
        options={[
          { value: 'dmy', label: L('5 January', '5 जनवरी') },
          { value: 'mdy', label: L('May 1', '1 मई') },
        ]}
      />
      <button
        type="button"
        className="btn"
        disabled={!read.flows.length || read.flows.length > room}
        onClick={() => {
          save([...kept, ...read.flows].sort((a, b) => a.day.localeCompare(b.day)))
          setText('')
          setSkipped(read.skipped)
        }}
      >
        {read.flows.length
          ? read.flows.length === 1
            ? L('Add 1 row', '1 पंक्ति जोड़ें')
            : L(`Add ${read.flows.length} rows`, `${read.flows.length} पंक्तियाँ जोड़ें`)
          : L('Add rows', 'पंक्तियाँ जोड़ें')}
      </button>
      {read.flows.length > room ? (
        <p className="hint" role="status">
          {L(`Only ${room} more rows fit.`, `सिर्फ़ ${room} और पंक्तियाँ आ सकती हैं।`)}
        </p>
      ) : null}
      {unread.length ? (
        <p className="hint" role="status">
          {L('Could not read: ', 'पढ़ा नहीं जा सका: ')}
          {unread
            .slice(0, 3)
            .map((line) => `“${line.slice(0, 40)}”`)
            .join(', ')}
          {unread.length > 3 ? L(` and ${unread.length - 3} more`, ` और ${unread.length - 3}`) : ''}
        </p>
      ) : null}
    </details>
  )
}
