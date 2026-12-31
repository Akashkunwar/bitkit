import { Fragment, useMemo, useState, type CSSProperties } from 'react'
import {
  ArrowDownUp,
  Check,
  Clock,
  Copy,
  Database,
  Droplet,
  Flame,
  Fuel,
  Gauge,
  HardDrive,
  Move3d,
  Radio,
  Ruler,
  Search,
  Square,
  Thermometer,
  Weight,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { Signed } from '../../components/SignButton'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { useCopied } from '../../lib/useCopied'
import { tryCalculate } from '../../lib/calc'
import {
  CATEGORIES,
  convertUnit,
  formatSig,
  getCategory,
  isRounded,
  searchUnits,
  type UnitMatch,
} from '../../lib/unitConvert'
import { useSavedMode } from '../../lib/useQueryMode'
import { hindiCategory } from './unitNamesHi'
import './units.css'
import { useShareLink } from '../../lib/shareLink'

const ICONS: Record<string, LucideIcon> = {
  length: Ruler,
  area: Square,
  volume: Droplet,
  mass: Weight,
  temperature: Thermometer,
  speed: Gauge,
  time: Clock,
  data: HardDrive,
  datarate: Wifi,
  pressure: Database,
  energy: Flame,
  power: Zap,
  angle: Move3d,
  frequency: Radio,
  force: ArrowDownUp,
  fuel: Fuel,
}

const DEFAULTS = {
  category: 'length',
  from: 'cm',
  to: 'in',
  value: '1',
  /** Not called `digits`: earlier visits saved the old default of 8 under that name without anyone choosing it. */
  precision: 12,
}

const CATEGORY_IDS = CATEGORIES.map((category) => category.id)

const RULES: SettingRules<typeof DEFAULTS> = {
  precision: { min: 1, max: 20 },
}

/** All the figures a stored number can hold, for echoing what was typed. */
const ALL_DIGITS = 15

/**
 * A value at the chosen precision, marked ≈ when that drops digits (`bare` when
 * the text around it already says so). "6.68 × 10^-14" gets a real superscript.
 */
function Sig({ value, digits, bare }: { value: number; digits: number; bare?: boolean }) {
  const text = formatSig(value, digits)
  const about = !bare && isRounded(value, digits) ? '≈\u00a0' : ''
  const match = /^(.*) × 10\^(-?\d+)$/.exec(text)
  if (!match)
    return (
      <>
        {about}
        {/* In a narrow table a long number may only break after a comma. */}
        {text.split(',').map((part, i) => (
          <Fragment key={i}>
            {i ? (
              <>
                ,<wbr />
              </>
            ) : null}
            {part}
          </Fragment>
        ))}
      </>
    )
  return (
    <>
      {about}
      {match[1]}{' '}
      <span className="units-power">
        × 10<sup>{match[2].replace('-', '−')}</sup>
      </span>
    </>
  )
}

/** A form that pastes cleanly into other apps: no grouping, e-notation for extremes. */
const plainNumber = (value: number, digits: number) => String(Number(value.toPrecision(digits)))

/** "Thou (mil)" already names its symbol; do not print it twice. */
const unitName = (unit: { label: string; symbol: string }) =>
  unit.label.includes(`(${unit.symbol})`) ? unit.label : `${unit.label} (${unit.symbol})`

/** Units by their English names, symbols and short names, and by their Hindi ones when the page is in Hindi. */
function findUnits(query: string, hindi: boolean): UnitMatch[] {
  const found = searchUnits(query)
  if (!hindi) return found
  const typed = query.trim()
  const inHindi = found.map(({ category, unit }) => {
    const named = hindiCategory(category)
    return { category: named, unit: named.units.find(({ id }) => id === unit.id)! }
  })
  const more = CATEGORIES.map(hindiCategory).flatMap((category) =>
    category.units.filter((unit) => typed && unit.label.includes(typed)).map((unit) => ({ category, unit })),
  )
  return [...more.filter((match) => !inHindi.some((other) => other.unit.label === match.unit.label)), ...inHindi]
}

export default function UnitsTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update, preview } = useToolSettings('units', DEFAULTS, RULES)
  useShareLink({ settings: [settings, preview] })
  const [query, setQuery] = useState('')
  const { copied, copy } = useCopied(1400)
  const [categoryId, setCategoryId] = useSavedMode(CATEGORY_IDS, DEFAULTS.category, settings.category, (id) =>
    update({ category: id }),
  )
  const category = useMemo(() => {
    const picked = getCategory(categoryId)
    return language === 'hi' ? hindiCategory(picked) : picked
  }, [categoryId, language])
  const fromId = category.units.some((u) => u.id === settings.from) ? settings.from : category.defaults[0]
  const toId = category.units.some((u) => u.id === settings.to) ? settings.to : category.defaults[1]

  // The value field accepts arithmetic too: "5 ft + 3" is not units, but "12*2.5" is fine.
  const value = useMemo(() => tryCalculate(settings.value), [settings.value])
  const unread = value === null && settings.value.trim() !== ''
  const result = value === null ? null : convertUnit(category.id, value, fromId, toId)
  const matches = useMemo(() => findUnits(query, language === 'hi').slice(0, 8), [query, language])

  const pickCategory = (id: string) => {
    const next = getCategory(id)
    setCategoryId(id)
    update({ from: next.defaults[0], to: next.defaults[1] })
  }

  const fromUnit = category.units.find((u) => u.id === fromId)!
  const toUnit = category.units.find((u) => u.id === toId)!

  return (
    <ToolLayout
      title="Unit converter"
      lede="Length, weight, temperature, area, volume, speed, data, pressure, energy, fuel economy and more, with every unit shown at once."
    >
      <div className="units-search">
        <div className="finder-input">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            aria-label={L('Find a unit', 'इकाई खोजें')}
            placeholder={L('Find a unit: psi, gaj, tola, kWh', 'इकाई खोजें: psi, गज, तोला, kWh')}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {query && matches.length ? (
          <ul className="units-matches" aria-label={L('Matching units', 'मिलती इकाइयाँ')}>
            {matches.map(({ category: c, unit }) => (
              <li key={`${c.id}-${unit.id}`}>
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    const other = unit.id === c.defaults[0] ? c.defaults[1] : c.defaults[0]
                    setCategoryId(c.id)
                    update({ from: unit.id, to: other })
                    setQuery('')
                  }}
                >
                  <strong>{unit.symbol}</strong> {unit.label} <span className="muted">· {c.label}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : query ? (
          <p className="hint" role="status">
            {L(`No unit called “${query}”.`, `“${query}” नाम की कोई इकाई नहीं मिली।`)}
          </p>
        ) : null}
      </div>

      <div className="units-categories" role="group" aria-label={L('Quantity', 'क्या बदलना है')}>
        {CATEGORIES.map((c) => {
          const Icon = ICONS[c.id] ?? Ruler
          return (
            <button
              key={c.id}
              type="button"
              className={c.id === category.id ? 'filter-pill is-on' : 'filter-pill'}
              aria-pressed={c.id === category.id}
              onClick={() => pickCategory(c.id)}
              style={{ '--cat': 'var(--cat-calculators)' } as CSSProperties}
            >
              <Icon size={15} aria-hidden="true" />
              {language === 'hi' ? hindiCategory(c).label : c.label}
            </button>
          )
        })}
      </div>

      <section className="panel units-main" aria-label={L(`${category.label} converter`, `${category.label} बदलें`)}>
        <div className="units-row">
          <div className="field units-field">
            <label className="field-label" htmlFor="units-from">
              {L('From', 'से')}
            </label>
            <Signed label={L('From', 'से')} value={settings.value} onChange={(next) => update({ value: next })}>
              <input
                id="units-from"
                className="units-value"
                inputMode="decimal"
                value={settings.value}
                aria-invalid={unread}
                onChange={(e) => update({ value: e.target.value })}
              />
            </Signed>
            <select
              value={fromId}
              aria-label={L('From unit', 'किस इकाई से')}
              onChange={(e) => update({ from: e.target.value })}
            >
              {category.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {unitName(u)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="icon-btn units-swap"
            aria-label={L('Swap units', 'इकाइयाँ आपस में बदलें')}
            title={L('Swap', 'आपस में बदलें')}
            onClick={() =>
              update({
                from: toId,
                to: fromId,
                value: result === null ? settings.value : plainNumber(result, ALL_DIGITS),
              })
            }
          >
            <ArrowDownUp size={18} aria-hidden="true" />
          </button>

          <div className="field units-field">
            <span id="units-to-label">{L('To', 'में')}</span>
            <output className="units-value units-output" aria-labelledby="units-to-label">
              {result === null ? '—' : <Sig value={result} digits={settings.precision} />}
            </output>
            <select
              value={toId}
              aria-label={L('To unit', 'किस इकाई में')}
              onChange={(e) => update({ to: e.target.value })}
            >
              {category.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {unitName(u)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="units-sentence">
          {result === null ? (
            <span className="muted">
              {unread
                ? settings.value.includes(',')
                  ? L('Use a point for decimals, as in 12.5.', 'दशमलव के लिए बिंदु लिखें, जैसे 12.5।')
                  : L('Type a number or a sum, such as 12*2.5.', 'कोई संख्या या हिसाब लिखें, जैसे 12*2.5।')
                : L('Type a number to convert.', 'बदलने के लिए कोई संख्या लिखें।')}
            </span>
          ) : (
            <>
              <span>
                <Sig value={value!} digits={ALL_DIGITS} /> {fromUnit.symbol}{' '}
                {isRounded(result, settings.precision) ? '≈' : '='}{' '}
                <strong>
                  <Sig value={result} digits={settings.precision} bare /> {toUnit.symbol}
                </strong>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copy(plainNumber(result, settings.precision))}
              >
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copied ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
              </button>
            </>
          )}
        </div>
        {category.note ? <p className="hint">{category.note}</p> : null}
      </section>

      <section className="panel">
        <div className="panel-title units-all-title">
          <h2>
            {value === null ? (
              L('All units', 'सभी इकाइयाँ')
            ) : (
              <>
                <Sig value={value} digits={ALL_DIGITS} /> {fromUnit.symbol} {L('in every unit', 'हर इकाई में')}
              </>
            )}
          </h2>
          <label className="row units-precision">
            <span className="hint">{L('Precision', 'कितने अंक')}</span>
            <select
              className="select-inline"
              value={settings.precision}
              onChange={(e) => update({ precision: Number(e.target.value) })}
            >
              {[4, 6, 8, 10, 12].map((d) => (
                <option key={d} value={d}>
                  {L(`${d} digits`, `${d} अंक`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table className="simple-table units-table">
            <thead>
              <tr>
                <th>{L('Unit', 'इकाई')}</th>
                <th className="num">{L('Value', 'मान')}</th>
              </tr>
            </thead>
            <tbody>
              {category.units.map((unit) => {
                const converted = value === null ? null : convertUnit(category.id, value, fromId, unit.id)
                const active = unit.id === toId
                return (
                  <tr key={unit.id} data-active={active}>
                    <td>
                      <button
                        type="button"
                        className="units-pick"
                        aria-pressed={active}
                        title={
                          active ? L('Shown above', 'ऊपर दिख रही है') : L('Show this unit above', 'यह इकाई ऊपर दिखाएँ')
                        }
                        onClick={() => update({ to: unit.id })}
                      >
                        {unit.label.includes(`(${unit.symbol})`) ? (
                          unit.label
                        ) : (
                          <>
                            {unit.label} <span className="muted">({unit.symbol})</span>
                          </>
                        )}
                      </button>
                    </td>
                    <td className="num tabular">
                      {converted === null ? '—' : <Sig value={converted} digits={settings.precision} />}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="hint" style={{ marginTop: '0.6rem' }}>
          {L('Pick a unit to show it in the converter above.', 'कोई इकाई चुनें, वह ऊपर दिखेगी।')}
        </p>
      </section>
    </ToolLayout>
  )
}
