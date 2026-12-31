import { useState, type ReactNode } from 'react'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import { APPLIANCE_PRESETS, checkedElectricityCost, EXAMPLE_SLABS } from '../../lib/salary'
import { useRemoval } from '../../lib/useRemoval'
import { numberIn, plain, type ShowMoney } from './numbers'
import { Field, Problem, Stat } from './parts'

const APPLIANCE_HI: Record<string, string> = {
  'Ceiling fan': 'छत का पंखा',
  'LED bulb': 'LED बल्ब',
  'Tube light': 'ट्यूब लाइट',
  Refrigerator: 'फ़्रिज',
  'Air conditioner 1.5 t': 'एसी 1.5 टन',
  Geyser: 'गीज़र',
  'Washing machine': 'वॉशिंग मशीन',
  Television: 'टीवी',
  Laptop: 'लैपटॉप',
  'Wi-Fi router': 'Wi-Fi राउटर',
  Microwave: 'माइक्रोवेव',
  'Water pump': 'पानी की मोटर',
}

/** Numbers stay as typed, so a box can be emptied and filled again. */
type Row = {
  id: number
  /** The preset it came from. Its name follows the language until it is typed over. */
  preset: string
  typed: string | null
  power: string
  kw: boolean
  hoursPerDay: string
  daysPerMonth: string
  quantity: string
}

let lastId = 0
const nextId = () => (lastId += 1)

function presetRow(name: string, quantity = 1): Row {
  const found = APPLIANCE_PRESETS.find((item) => item.name === name) ?? APPLIANCE_PRESETS[0]
  const kw = found.watts >= 1000
  return {
    id: nextId(),
    preset: found.name,
    typed: null,
    power: String(kw ? found.watts / 1000 : found.watts),
    kw,
    hoursPerDay: String(found.hoursPerDay),
    daysPerMonth: '30',
    quantity: String(quantity),
  }
}

const blankRow = (): Row => ({
  id: nextId(),
  preset: '',
  typed: '',
  power: '100',
  kw: false,
  hoursPerDay: '1',
  daysPerMonth: '30',
  quantity: '1',
})

/** A cell with its own name, which a phone shows because it has no header row. */
function Cell({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <td className={mono ? 'sal-line mono-val' : 'sal-line'}>
      <span className="sal-line-label" aria-hidden="true">
        {label}
      </span>
      {children}
    </td>
  )
}

/** What a home's appliances cost to run, on a slab tariff or at one rate. */
export function PowerPanel({ money }: { money: ShowMoney }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [rows, setRows] = useState<Row[]>(() => [
    presetRow('Ceiling fan', 3),
    presetRow('LED bulb', 6),
    presetRow('Refrigerator'),
    presetRow('Air conditioner 1.5 t'),
  ])
  const [kind, setKind] = useState<'slab' | 'flat'>('slab')
  const [flatRate, setFlatRate] = useState('7')
  const [fixed, setFixed] = useState('50')
  const [slabs, setSlabs] = useState(
    EXAMPLE_SLABS.map((slab) => ({ upTo: slab.upTo === null ? '' : String(slab.upTo), rate: String(slab.rate) })),
  )

  const presetName = (name: string) => L(name, APPLIANCE_HI[name] ?? name)
  const nameOf = (row: Row, at: number) =>
    (row.typed ?? presetName(row.preset)).trim() || L(`Appliance ${at + 1}`, `उपकरण ${at + 1}`)
  const setRow = (id: number, patch: Partial<Row>) =>
    setRows((now) => now.map((row) => (row.id === id ? { ...row, ...patch } : row)))

  const { value: bill, problem } = attempt(() =>
    checkedElectricityCost(
      rows.map((row, at) => ({
        id: String(row.id),
        name: nameOf(row, at),
        watts: numberIn(row.power) * (row.kw ? 1000 : 1),
        hoursPerDay: numberIn(row.hoursPerDay),
        daysPerMonth: numberIn(row.daysPerMonth),
        quantity: numberIn(row.quantity),
      })),
      kind === 'flat'
        ? { kind, rate: numberIn(flatRate), fixed: numberIn(fixed) }
        : {
            kind,
            slabs: slabs.map((slab) => ({
              upTo: slab.upTo.trim() ? numberIn(slab.upTo) : null,
              rate: numberIn(slab.rate),
            })),
            fixed: numberIn(fixed),
          },
    ),
  )

  const words = {
    name: L('Appliance', 'उपकरण'),
    power: L('Power', 'पावर'),
    unit: L('Unit', 'इकाई'),
    hoursPerDay: L('Hours / day', 'घंटे / दिन'),
    daysPerMonth: L('Days / month', 'दिन / महीना'),
    quantity: L('How many', 'कितने'),
    perDay: L('kWh / day', 'kWh / दिन'),
    perMonth: L('kWh / month', 'kWh / महीना'),
    costMonth: L('Cost / month', 'ख़र्च / महीना'),
    costYear: L('Cost / year', 'ख़र्च / साल'),
  }

  return (
    <>
      <h2 className="sal-h">{L('Appliances', 'उपकरण')}</h2>
      <div className="table-wrap sal-table sal-cards sal-inputs">
        <table className="data-table">
          <thead>
            <tr>
              <th>{words.name}</th>
              <th>{words.power}</th>
              <th>{words.unit}</th>
              <th>{words.hoursPerDay}</th>
              <th>{words.daysPerMonth}</th>
              <th>{words.quantity}</th>
              <th aria-label={L('Remove', 'हटाएँ')} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, at) => {
              const name = nameOf(row, at)
              const box = (key: 'power' | 'hoursPerDay' | 'daysPerMonth' | 'quantity') => (
                <Cell key={key} label={words[key]}>
                  <input
                    className="grid-input"
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={12}
                    aria-label={`${name}: ${words[key]}`}
                    aria-invalid={!(numberIn(row[key]) >= 0) || undefined}
                    value={row[key]}
                    onChange={(event) => setRow(row.id, { [key]: event.target.value })}
                  />
                </Cell>
              )
              return (
                <tr key={row.id}>
                  <Cell label={words.name}>
                    <input
                      className="grid-input"
                      maxLength={60}
                      aria-label={L(`Appliance ${at + 1} name`, `उपकरण ${at + 1} का नाम`)}
                      value={row.typed ?? presetName(row.preset)}
                      onChange={(event) => setRow(row.id, { typed: event.target.value })}
                    />
                  </Cell>
                  {box('power')}
                  <Cell label={words.unit}>
                    <select
                      className="grid-input"
                      aria-label={`${name}: ${words.unit}`}
                      value={row.kw ? 'kw' : 'w'}
                      onChange={(event) => setRow(row.id, { kw: event.target.value === 'kw' })}
                    >
                      <option value="w">W</option>
                      <option value="kw">kW</option>
                    </select>
                  </Cell>
                  {box('hoursPerDay')}
                  {box('daysPerMonth')}
                  {box('quantity')}
                  <td>
                    <button
                      type="button"
                      className="btn-ghost"
                      aria-label={L(`Remove ${name}`, `${name} हटाएँ`)}
                      onClick={() =>
                        takeOut(
                          rows,
                          setRows,
                          rows.filter((item) => item.id !== row.id),
                          { name },
                        )
                      }
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rows.length ? null : (
        <p className="hint">{L('Add an appliance to see its cost.', 'ख़र्च देखने के लिए उपकरण जोड़ें।')}</p>
      )}
      <div className="row sal-add">
        <label className="field">
          <span>{L('Add an appliance', 'उपकरण जोड़ें')}</span>
          <select
            className="text-input"
            value=""
            onChange={(event) => {
              const name = event.target.value
              if (name) setRows([...rows, name === '__blank' ? blankRow() : presetRow(name)])
            }}
          >
            <option value="">{L('Choose…', 'चुनें…')}</option>
            <option value="__blank">{L('Something else', 'कुछ और')}</option>
            {APPLIANCE_PRESETS.map((item) => (
              <option key={item.name} value={item.name}>
                {presetName(item.name)} ({item.watts} W)
              </option>
            ))}
          </select>
        </label>
      </div>

      <h2 className="sal-h">{L('Tariff', 'बिजली की दर')}</h2>
      <Segmented
        label={L('Kind of tariff', 'दर किस तरह की है')}
        value={kind}
        onChange={setKind}
        options={[
          { value: 'slab', label: L('Slabs', 'स्लैब') },
          { value: 'flat', label: L('One rate', 'एक ही दर') },
        ]}
      />
      <div className="sal-fields">
        {kind === 'flat' ? (
          <Field label={L('Rate per kWh (unit)', 'दर प्रति kWh (यूनिट)')} value={flatRate} onChange={setFlatRate} />
        ) : null}
        <Field label={L('Fixed charge per month', 'हर महीने तय शुल्क')} value={fixed} onChange={setFixed} />
      </div>
      {kind === 'slab' ? (
        <>
          {slabs.map((slab, at) => {
            const change = (patch: Partial<typeof slab>) =>
              setSlabs(slabs.map((item, i) => (i === at ? { ...item, ...patch } : item)))
            return (
              <div className="row sal-slab" key={at}>
                <Field
                  label={L('Units up to (blank = above)', 'यूनिट तक (खाली = इससे ऊपर)')}
                  value={slab.upTo}
                  onChange={(upTo) => change({ upTo })}
                />
                <Field
                  label={L('Rate per unit', 'दर प्रति यूनिट')}
                  value={slab.rate}
                  onChange={(rate) => change({ rate })}
                />
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label={L(`Remove slab ${at + 1}`, `स्लैब ${at + 1} हटाएँ`)}
                  disabled={slabs.length < 2}
                  onClick={() =>
                    takeOut(
                      slabs,
                      setSlabs,
                      slabs.filter((_, i) => i !== at),
                    )
                  }
                >
                  ✕
                </button>
              </div>
            )
          })}
          <div className="row">
            <button type="button" className="btn" onClick={() => setSlabs([...slabs, { upTo: '', rate: '0' }])}>
              {L('Add slab', 'स्लैब जोड़ें')}
            </button>
          </div>
          <p className="hint">
            {L(
              'The slabs shown are an example of an Indian home tariff. Use the rates on your own bill. Each slice of units is charged at its slab’s rate.',
              'दिखाई गई स्लैब भारत की घरेलू दरों का एक उदाहरण हैं। अपने बिल की दरें भरें। यूनिट के हर हिस्से पर उसकी स्लैब की दर लगती है।',
            )}
          </p>
        </>
      ) : null}

      <Problem problem={problem} />
      {bill ? (
        <>
          <div className="stat-grid sal-stats" role="status">
            <Stat label={L('Bill per month', 'हर महीने का बिल')} value={money(bill.monthly)} accent />
            <Stat label={L('Units per month', 'हर महीने यूनिट')} value={`${plain(bill.kwhPerMonth, 1)} kWh`} />
            <Stat label={L('Per day (average)', 'हर दिन (औसत)')} value={money(bill.daily, 2)} />
            <Stat label={L('Average per unit', 'औसत प्रति यूनिट')} value={money(bill.effectiveRate, 2)} />
            <Stat label={L('Per year', 'साल भर में')} value={money(bill.yearly)} />
          </div>
          {bill.appliances.length ? (
            <div className="table-wrap sal-table sal-cards sal-costs">
              <table className="data-table">
                <caption className="visually-hidden">{L('Cost of each appliance', 'हर उपकरण का ख़र्च')}</caption>
                <thead>
                  <tr>
                    <th>{words.name}</th>
                    <th>{words.costMonth}</th>
                    <th>{words.costYear}</th>
                    <th>{words.perDay}</th>
                    <th>{words.perMonth}</th>
                  </tr>
                </thead>
                <tbody>
                  {bill.appliances.map((item) => (
                    <tr key={item.id}>
                      <td>{item.name}</td>
                      <Cell mono label={words.costMonth}>
                        {money(item.costPerMonth)}
                      </Cell>
                      <Cell mono label={words.costYear}>
                        {money(item.costPerMonth * 12)}
                      </Cell>
                      <Cell mono label={words.perDay}>
                        {plain(item.kwhPerDay, 2)}
                      </Cell>
                      <Cell mono label={words.perMonth}>
                        {plain(item.kwhPerMonth, 1)}
                      </Cell>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <p className="hint">
            {L(
              `The cost of the units is shared between the appliances. The fixed charge of ${money(bill.fixed)} is on top. Appliances often draw less than the power written on them.`,
              `यूनिट का ख़र्च उपकरणों में बाँटा गया है। ${money(bill.fixed)} का तय शुल्क अलग से है। उपकरण अक्सर उन पर लिखी पावर से कम बिजली लेते हैं।`,
            )}
          </p>
        </>
      ) : null}
    </>
  )
}
