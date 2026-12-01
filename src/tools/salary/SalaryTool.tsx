import { useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { formatMoney, type MoneyFormat } from '../../lib/finance'
import {
  APPLIANCE_PRESETS,
  EXAMPLE_SLABS,
  PAY_UNITS,
  convertPay,
  electricityCost,
  freelanceRate,
  overtime,
  type Appliance,
  type PayUnit,
} from '../../lib/salary'

type Tab = 'pay' | 'freelance' | 'power'

const PER: Record<PayUnit, string> = { hourly: 'Hour', daily: 'Day', weekly: 'Week', monthly: 'Month', yearly: 'Year' }

const CURRENCIES: Record<string, MoneyFormat & { label: string }> = {
  INR: { locale: 'en-IN', currency: 'INR', label: '₹ Rupee' },
  USD: { locale: 'en-US', currency: 'USD', label: '$ Dollar' },
  EUR: { locale: 'en-IE', currency: 'EUR', label: '€ Euro' },
  GBP: { locale: 'en-GB', currency: 'GBP', label: '£ Pound' },
  AED: { locale: 'en-AE', currency: 'AED', label: 'AED Dirham' },
  NONE: { locale: 'en-US', currency: null, label: 'No symbol' },
}

const n0 = (text: string) => {
  const n = Number(text.replace(/,/g, '').trim())
  return Number.isFinite(n) ? n : 0
}
const plain = (n: number, digits = 2) => n.toLocaleString('en-US', { maximumFractionDigits: digits })

function attempt<T>(fn: () => T): { value: T | null; error: string | null } {
  try {
    return { value: fn(), error: null }
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : 'Check the numbers.' }
  }
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="text-input" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="stat" data-tone={accent ? 'accent' : undefined}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  )
}

function Problem({ message }: { message: string | null }) {
  return message ? (
    <p className="status-bad" role="alert">
      {message}
    </p>
  ) : null
}

type Row = Omit<Appliance, 'watts'> & { power: number; kw: boolean }

let rowCounter = 0
const rowId = () => {
  rowCounter += 1
  return `ap${rowCounter}`
}

const preset = (name: string, quantity = 1): Row => {
  const p = APPLIANCE_PRESETS.find((a) => a.name === name) ?? APPLIANCE_PRESETS[0]
  return {
    id: rowId(),
    name: p.name,
    power: p.watts >= 1000 ? p.watts / 1000 : p.watts,
    kw: p.watts >= 1000,
    hoursPerDay: p.hoursPerDay,
    daysPerMonth: 30,
    quantity,
  }
}

export default function SalaryTool() {
  const [tab, setTab] = useState<Tab>('pay')
  const [currency, setCurrency] = useState('INR')
  const fmt = CURRENCIES[currency] ?? CURRENCIES.INR
  const money = (n: number, digits = 0) => formatMoney(n, fmt, digits)

  // Pay converter
  const [pay, setPay] = useState({ amount: '1200000', hoursPerDay: '8', daysPerWeek: '5', weeksPerYear: '52' })
  const [unit, setUnit] = useState<PayUnit>('yearly')
  const [ot, setOt] = useState({ multiplier: '1.5', hours: '0' })

  // Freelance
  const [fr, setFr] = useState({
    takeHome: '1200000',
    expenses: '200000',
    taxPct: '20',
    vacationWeeks: '4',
    holidayDays: '10',
    sickDays: '5',
    hoursPerDay: '8',
    daysPerWeek: '5',
    billablePct: '70',
  })

  // Electricity
  const [rows, setRows] = useState<Row[]>(() => [
    preset('Ceiling fan', 3),
    preset('LED bulb', 6),
    preset('Refrigerator'),
    preset('Air conditioner 1.5 t'),
  ])
  const [tariffKind, setTariffKind] = useState<'slab' | 'flat'>('slab')
  const [flatRate, setFlatRate] = useState('7')
  const [fixed, setFixed] = useState('50')
  const [slabs, setSlabs] = useState(
    EXAMPLE_SLABS.map((s) => ({ upTo: s.upTo === null ? '' : String(s.upTo), rate: String(s.rate) })),
  )
  const [addPick, setAddPick] = useState('')

  const pattern = {
    hoursPerDay: n0(pay.hoursPerDay),
    daysPerWeek: n0(pay.daysPerWeek),
    weeksPerYear: n0(pay.weeksPerYear),
  }
  const converted = attempt(() => convertPay(n0(pay.amount), unit, pattern))
  const overtimeResult = attempt(() =>
    converted.value ? overtime(converted.value.hourly, n0(ot.multiplier), n0(ot.hours), pattern.weeksPerYear) : null,
  )
  const freelance = attempt(() =>
    freelanceRate({
      takeHome: n0(fr.takeHome),
      expenses: n0(fr.expenses),
      taxPct: n0(fr.taxPct),
      vacationWeeks: n0(fr.vacationWeeks),
      holidayDays: n0(fr.holidayDays),
      sickDays: n0(fr.sickDays),
      hoursPerDay: n0(fr.hoursPerDay),
      daysPerWeek: n0(fr.daysPerWeek),
      billablePct: n0(fr.billablePct),
    }),
  )
  const power = attempt(() =>
    electricityCost(
      rows.map((r) => ({ ...r, watts: r.kw ? r.power * 1000 : r.power })),
      tariffKind === 'flat'
        ? { kind: 'flat', rate: n0(flatRate), fixed: n0(fixed) }
        : {
            kind: 'slab',
            slabs: slabs.map((s) => ({ upTo: s.upTo.trim() ? n0(s.upTo) : null, rate: n0(s.rate) })),
            fixed: n0(fixed),
          },
    ),
  )

  const setRow = (id: string, patch: Partial<Row>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  return (
    <ToolLayout title="Salary & rates" lede="Hourly to yearly pay, a freelance rate, and electricity cost.">
      <div className="row sal-top">
        <Segmented
          label="Calculator"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pay', label: 'Pay converter' },
            { value: 'freelance', label: 'Freelance rate' },
            { value: 'power', label: 'Electricity cost' },
          ]}
        />
        <label className="field sal-currency">
          <span>Currency</span>
          <select className="text-input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {Object.entries(CURRENCIES).map(([code, cur]) => (
              <option key={code} value={code}>
                {cur.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {tab === 'pay' ? (
        <>
          <div className="sal-fields">
            <Field label="Amount" value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} />
            <label className="field">
              <span>Per</span>
              <select className="text-input" value={unit} onChange={(e) => setUnit(e.target.value as PayUnit)}>
                {PAY_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {PER[u.value]}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Hours per day" value={pay.hoursPerDay} onChange={(v) => setPay({ ...pay, hoursPerDay: v })} />
            <Field label="Days per week" value={pay.daysPerWeek} onChange={(v) => setPay({ ...pay, daysPerWeek: v })} />
            <Field
              label="Paid weeks per year"
              value={pay.weeksPerYear}
              onChange={(v) => setPay({ ...pay, weeksPerYear: v })}
            />
          </div>
          <Problem message={converted.error} />
          {converted.value ? (
            <div className="stat-grid">
              {PAY_UNITS.map((u) => (
                <Stat
                  key={u.value}
                  label={u.label}
                  value={money(converted.value?.[u.value] ?? 0, u.value === 'hourly' ? 2 : 0)}
                  accent={u.value === unit}
                />
              ))}
            </div>
          ) : null}
          <p className="hint">A month is a twelfth of the year. Paid weeks include paid leave.</p>

          <h2 className="sal-h">Overtime</h2>
          <div className="sal-fields">
            <Field
              label="Overtime multiplier"
              value={ot.multiplier}
              onChange={(v) => setOt({ ...ot, multiplier: v })}
            />
            <Field label="Overtime hours per week" value={ot.hours} onChange={(v) => setOt({ ...ot, hours: v })} />
          </div>
          <Problem message={overtimeResult.error} />
          {overtimeResult.value && converted.value ? (
            <div className="stat-grid">
              <Stat label="Overtime hourly" value={money(overtimeResult.value.otHourly, 2)} />
              <Stat label="Overtime per week" value={money(overtimeResult.value.weekly)} />
              <Stat label="Overtime per month" value={money(overtimeResult.value.monthly)} />
              <Stat
                label="Year with overtime"
                value={money(converted.value.yearly + overtimeResult.value.yearly)}
                accent
              />
            </div>
          ) : null}
        </>
      ) : null}

      {tab === 'freelance' ? (
        <>
          <div className="sal-fields">
            <Field
              label="Take-home wanted per year"
              value={fr.takeHome}
              onChange={(v) => setFr({ ...fr, takeHome: v })}
            />
            <Field
              label="Business expenses per year"
              value={fr.expenses}
              onChange={(v) => setFr({ ...fr, expenses: v })}
            />
            <Field label="Tax on profit %" value={fr.taxPct} onChange={(v) => setFr({ ...fr, taxPct: v })} />
            <Field
              label="Vacation weeks"
              value={fr.vacationWeeks}
              onChange={(v) => setFr({ ...fr, vacationWeeks: v })}
            />
            <Field
              label="Public holidays (days)"
              value={fr.holidayDays}
              onChange={(v) => setFr({ ...fr, holidayDays: v })}
            />
            <Field label="Sick days" value={fr.sickDays} onChange={(v) => setFr({ ...fr, sickDays: v })} />
            <Field label="Hours per day" value={fr.hoursPerDay} onChange={(v) => setFr({ ...fr, hoursPerDay: v })} />
            <Field label="Days per week" value={fr.daysPerWeek} onChange={(v) => setFr({ ...fr, daysPerWeek: v })} />
            <Field
              label="Billable share of time %"
              value={fr.billablePct}
              onChange={(v) => setFr({ ...fr, billablePct: v })}
            />
          </div>
          <Problem message={freelance.error} />
          {freelance.value ? (
            <>
              <div className="stat-grid">
                <Stat label="Hourly rate" value={money(freelance.value.hourly)} accent />
                <Stat label="Day rate" value={money(freelance.value.daily)} />
                <Stat label="Monthly retainer equivalent" value={money(freelance.value.monthlyRetainer)} />
              </div>
              <div className="table-wrap sal-table">
                <table className="data-table">
                  <caption className="visually-hidden">How the rate is built</caption>
                  <tbody>
                    <tr>
                      <td>Take-home</td>
                      <td className="mono-val">{money(n0(fr.takeHome))}</td>
                    </tr>
                    <tr>
                      <td>Tax at {plain(n0(fr.taxPct))}%</td>
                      <td className="mono-val">+ {money(freelance.value.tax)}</td>
                    </tr>
                    <tr>
                      <td>Business expenses</td>
                      <td className="mono-val">+ {money(n0(fr.expenses))}</td>
                    </tr>
                    <tr>
                      <td>
                        <strong>Revenue needed per year</strong>
                      </td>
                      <td className="mono-val">
                        <strong>{money(freelance.value.revenue)}</strong>
                      </td>
                    </tr>
                    <tr>
                      <td>Working days after time off</td>
                      <td className="mono-val">{plain(freelance.value.workingDays, 1)}</td>
                    </tr>
                    <tr>
                      <td>Billable days</td>
                      <td className="mono-val">{plain(freelance.value.billableDays, 1)}</td>
                    </tr>
                    <tr>
                      <td>Billable hours</td>
                      <td className="mono-val">{plain(freelance.value.billableHours, 0)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          <p className="hint">
            Tax is a flat share of profit here. Real tax uses slabs, so treat the result as a starting point.
          </p>
        </>
      ) : null}

      {tab === 'power' ? (
        <>
          <p className="field-label">Appliances</p>
          <div className="table-wrap sal-table">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Appliance</th>
                  <th>Power</th>
                  <th>Unit</th>
                  <th>Hours / day</th>
                  <th>Days / month</th>
                  <th>Qty</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={row.id}>
                    <td>
                      <input
                        className="grid-input"
                        aria-label={`Appliance ${i + 1} name`}
                        value={row.name}
                        onChange={(e) => setRow(row.id, { name: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="grid-input"
                        type="number"
                        step="any"
                        min={0}
                        aria-label={`Appliance ${i + 1} power`}
                        value={row.power}
                        onChange={(e) => setRow(row.id, { power: Number(e.target.value) || 0 })}
                      />
                    </td>
                    <td>
                      <select
                        className="grid-input"
                        aria-label={`Appliance ${i + 1} power unit`}
                        value={row.kw ? 'kw' : 'w'}
                        onChange={(e) => setRow(row.id, { kw: e.target.value === 'kw' })}
                      >
                        <option value="w">W</option>
                        <option value="kw">kW</option>
                      </select>
                    </td>
                    {(
                      [
                        ['hoursPerDay', 'hours per day', 24],
                        ['daysPerMonth', 'days per month', 31],
                        ['quantity', 'quantity', 999],
                      ] as const
                    ).map(([key, label, max]) => (
                      <td key={key}>
                        <input
                          className="grid-input"
                          type="number"
                          step="any"
                          min={0}
                          max={max}
                          aria-label={`Appliance ${i + 1} ${label}`}
                          value={row[key]}
                          onChange={(e) => setRow(row.id, { [key]: Number(e.target.value) || 0 })}
                        />
                      </td>
                    ))}
                    <td>
                      <button
                        type="button"
                        className="btn-ghost"
                        aria-label={`Remove ${row.name || `appliance ${i + 1}`}`}
                        onClick={() => setRows(rows.filter((r) => r.id !== row.id))}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row sal-add">
            <label className="field">
              <span>Add an appliance</span>
              <select
                className="text-input"
                value={addPick}
                onChange={(e) => {
                  const name = e.target.value
                  setAddPick('')
                  if (!name) return
                  setRows([
                    ...rows,
                    name === '__blank'
                      ? { id: rowId(), name: '', power: 100, kw: false, hoursPerDay: 1, daysPerMonth: 30, quantity: 1 }
                      : preset(name),
                  ])
                }}
              >
                <option value="">Choose…</option>
                <option value="__blank">Blank row</option>
                {APPLIANCE_PRESETS.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} ({p.watts} W)
                  </option>
                ))}
              </select>
            </label>
          </div>

          <h2 className="sal-h">Tariff</h2>
          <Segmented
            label="Tariff type"
            value={tariffKind}
            onChange={setTariffKind}
            options={[
              { value: 'slab', label: 'Slabs' },
              { value: 'flat', label: 'One rate' },
            ]}
          />
          <div className="sal-fields">
            {tariffKind === 'flat' ? (
              <Field label="Rate per kWh (unit)" value={flatRate} onChange={setFlatRate} />
            ) : null}
            <Field label="Fixed charge per month" value={fixed} onChange={setFixed} />
          </div>
          {tariffKind === 'slab' ? (
            <>
              {slabs.map((slab, i) => (
                <div className="row sal-slab" key={i}>
                  <label className="field">
                    <span>Units up to (blank = above)</span>
                    <input
                      className="text-input"
                      inputMode="decimal"
                      value={slab.upTo}
                      onChange={(e) => setSlabs(slabs.map((s, j) => (j === i ? { ...s, upTo: e.target.value } : s)))}
                    />
                  </label>
                  <label className="field">
                    <span>Rate per unit</span>
                    <input
                      className="text-input"
                      inputMode="decimal"
                      value={slab.rate}
                      onChange={(e) => setSlabs(slabs.map((s, j) => (j === i ? { ...s, rate: e.target.value } : s)))}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={`Remove slab ${i + 1}`}
                    disabled={slabs.length < 2}
                    onClick={() => setSlabs(slabs.filter((_, j) => j !== i))}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div className="row">
                <button type="button" className="btn" onClick={() => setSlabs([...slabs, { upTo: '', rate: '0' }])}>
                  Add slab
                </button>
              </div>
              <p className="hint">
                The slabs shown are an example of an Indian domestic tariff. Use the rates on your own bill; each slice
                of units is charged at its slab’s rate.
              </p>
            </>
          ) : null}

          <Problem message={power.error} />
          {power.value ? (
            <>
              <div className="stat-grid sal-stats">
                <Stat label="Units per month" value={`${plain(power.value.kwhPerMonth, 1)} kWh`} />
                <Stat label="Bill per month" value={money(power.value.monthly)} accent />
                <Stat label="Per day (average)" value={money(power.value.daily, 2)} />
                <Stat label="Per year" value={money(power.value.yearly)} />
                <Stat label="Average per unit" value={money(power.value.effectiveRate, 2)} />
              </div>
              <div className="table-wrap sal-table">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Appliance</th>
                      <th>kWh / day</th>
                      <th>kWh / month</th>
                      <th>Cost / month</th>
                      <th>Cost / year</th>
                    </tr>
                  </thead>
                  <tbody>
                    {power.value.appliances.map((a) => (
                      <tr key={a.id}>
                        <td>{a.name || 'Appliance'}</td>
                        <td className="mono-val">{plain(a.kwhPerDay, 2)}</td>
                        <td className="mono-val">{plain(a.kwhPerMonth, 1)}</td>
                        <td className="mono-val">{money(a.costPerMonth)}</td>
                        <td className="mono-val">{money(a.costPerMonth * 12)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="hint">
                Energy charges are shared between appliances by their units; the fixed charge of{' '}
                {money(power.value.fixed)} is on top. Real appliances often draw less than their rated power.
              </p>
            </>
          ) : null}
        </>
      ) : null}
    </ToolLayout>
  )
}
