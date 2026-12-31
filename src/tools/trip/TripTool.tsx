import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { SendTo } from '../../components/SendTo'
import { useCopied } from '../../lib/useCopied'
import { saveSymbol, startSymbol } from '../../lib/currency'
import { moneyLocale, showNumber } from '../../lib/numberStyle'
import { groupDigits } from '../../lib/numwords'
import { useI18n } from '../../lib/i18n'
import { useRemoval } from '../../lib/useRemoval'

type Extra = { id: string; label: string; amount: number }

let extraId = 0
const nextId = () => `x${(extraId += 1)}`

export default function TripTool() {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const [distance, setDistance] = useState(250)
  const [roundTrip, setRoundTrip] = useState(true)
  const [efficiency, setEfficiency] = useState(18)
  const [fuelPrice, setFuelPrice] = useState(105)
  const [people, setPeople] = useState(4)
  const [currency, setCurrency] = useState(startSymbol)
  const [extras, setExtras] = useState<Extra[]>([
    { id: nextId(), label: 'Tolls', amount: 400 },
    { id: nextId(), label: 'Parking', amount: 100 },
  ])
  const { copied, copy } = useCopied()

  const totals = useMemo(() => {
    const km = distance * (roundTrip ? 2 : 1)
    const litres = efficiency > 0 ? km / efficiency : 0
    const fuel = litres * fuelPrice
    const extrasTotal = extras.reduce((sum, e) => sum + (e.amount || 0), 0)
    const total = fuel + extrasTotal
    return {
      km,
      litres,
      fuel,
      extrasTotal,
      total,
      each: people > 0 ? total / people : total,
      perKm: km > 0 ? total / km : 0,
    }
  }, [distance, roundTrip, efficiency, fuelPrice, extras, people])

  const money = (n: number) =>
    `${currency}${groupDigits(n, moneyLocale(currency === '₹' ? 'en-IN' : 'en-US') === 'en-IN' ? 'indian' : 'international')}`

  const summary = [
    `Trip: ${totals.km} km${roundTrip ? ' (return)' : ''}`,
    `Fuel: ${totals.litres.toFixed(1)} L = ${money(totals.fuel)}`,
    extras
      .filter((e) => e.amount)
      .map((e) => `${e.label}: ${money(e.amount)}`)
      .join('\n'),
    `Total: ${money(totals.total)}`,
    `Each (${people}): ${money(totals.each)}`,
  ]
    .filter(Boolean)
    .join('\n')

  return (
    <ToolLayout title="Trip cost" lede="Fuel, tolls, and everything else — split across everyone in the car.">
      <div className="split daily-split">
        <section className="panel">
          <div className="trip-pair">
            <label className="field">
              <span>Distance one way — km</span>
              <input
                className="text-input"
                type="number"
                inputMode="decimal"
                min={0}
                value={distance}
                onChange={(e) => setDistance(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <label className="field">
              <span>Mileage — km per litre</span>
              <input
                className="text-input"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.1"
                value={efficiency}
                onChange={(e) => setEfficiency(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
          </div>

          <div className="trip-pair">
            <label className="field">
              <span>Fuel price per litre</span>
              <input
                className="text-input"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={fuelPrice}
                onChange={(e) => setFuelPrice(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <label className="field">
              <span>Sharing between</span>
              <input
                className="text-input"
                type="number"
                inputMode="decimal"
                min={1}
                value={people}
                onChange={(e) => setPeople(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
          </div>

          <div className="trip-pair">
            <label className="field">
              <span>{language === 'hi' ? 'मुद्रा का चिह्न' : 'Currency symbol'}</span>
              <input
                className="text-input"
                maxLength={4}
                value={currency}
                onChange={(e) => {
                  setCurrency(e.target.value)
                  saveSymbol(e.target.value)
                }}
              />
            </label>
            <label className="trip-return">
              <input type="checkbox" checked={roundTrip} onChange={(e) => setRoundTrip(e.target.checked)} />
              Return journey — double the distance
            </label>
          </div>

          <p className="field-label">Other costs</p>
          <div className="result-list trip-extras">
            {extras.map((extra) => (
              <div key={extra.id} className="result-row">
                <input
                  className="text-input"
                  aria-label="Cost name"
                  value={extra.label}
                  onChange={(e) =>
                    setExtras(extras.map((x) => (x.id === extra.id ? { ...x, label: e.target.value } : x)))
                  }
                />
                <input
                  className="text-input"
                  aria-label={`${extra.label || 'Cost'} amount`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={extra.amount}
                  onChange={(e) =>
                    setExtras(
                      extras.map((x) =>
                        x.id === extra.id ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${extra.label}`}
                  title="Remove"
                  onClick={() =>
                    takeOut(
                      extras,
                      setExtras,
                      extras.filter((x) => x.id !== extra.id),
                      { name: extra.label },
                    )
                  }
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: '0.6rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setExtras([...extras, { id: nextId(), label: 'Food', amount: 0 }])}
            >
              Add cost
            </button>
          </div>
        </section>

        <aside className="panel trip-result" aria-live="polite">
          <span className="field-label">Each person pays</span>
          <div className="big-answer">
            <strong>{money(totals.each)}</strong>
          </div>
          <dl className="trip-breakdown">
            <div>
              <dt>Distance</dt>
              <dd>{showNumber(totals.km)} km</dd>
            </div>
            <div>
              <dt>Fuel used</dt>
              <dd>{totals.litres.toFixed(1)} litres</dd>
            </div>
            <div>
              <dt>Fuel cost</dt>
              <dd>{money(totals.fuel)}</dd>
            </div>
            {totals.extrasTotal ? (
              <div>
                <dt>Other costs</dt>
                <dd>{money(totals.extrasTotal)}</dd>
              </div>
            ) : null}
            <div data-total="true">
              <dt>Total for the trip</dt>
              <dd>{money(totals.total)}</dd>
            </div>
            <div>
              <dt>Per km</dt>
              <dd>{money(totals.perKm)}</dd>
            </div>
          </dl>
          <button type="button" className="btn btn-primary btn-block" onClick={() => void copy(summary, 'sum')}>
            {copied === 'sum' ? 'Copied' : 'Copy breakdown'}
          </button>
        </aside>
      </div>

      <SendTo from="trip" text={summary} />
    </ToolLayout>
  )
}
