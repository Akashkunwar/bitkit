import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import {
  PHI,
  TYPE_RATIOS,
  VIEWPORT_PRESETS,
  VIEWPORT_UNITS,
  fromPx,
  goldenSplit,
  gridScale,
  round,
  snapToGrid,
  spacingCss,
  spacingJson,
  spacingScale,
  spacingTailwind,
  toPx,
  typeScale,
  type SpacingOptions,
  type Viewport,
  type ViewportUnit,
} from '../../lib/layoutMath'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemembered } from '../../lib/useRemembered'
import { within } from '../../lib/shareLink'
import { TypePane } from './TypePane'

const TABS = ['viewport', 'type', 'grid', 'golden', 'spacing'] as const
type Tab = (typeof TABS)[number]

function NumberField({
  label,
  value,
  onChange,
  step = 1,
  min,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  step?: number
  min?: number
}) {
  return (
    <label className="field lm-num">
      <span>{label}</span>
      <input
        className="text-input"
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
      />
    </label>
  )
}

function ViewportPane() {
  const [vp, setVp] = useState<Viewport>({ width: 390, height: 844, toolbars: 112, toolbarsShown: true })
  const [value, setValue] = useState(50)
  const [unit, setUnit] = useState<ViewportUnit>('vw')
  const [px, setPx] = useState(24)
  useRemembered('layout', {
    vp: [vp, setVp, (v) => v.width > 0 && v.height > 0],
    vpValue: [value, setValue],
    vpUnit: [unit, setUnit, VIEWPORT_UNITS],
    vpPx: [px, setPx],
  })
  const px1 = toPx(value, unit, vp)

  return (
    <div className="split">
      <section className="panel stack">
        <h2 className="dz-heading">Units to pixels</h2>
        <div className="row">
          <NumberField label="Value" value={value} step={0.5} onChange={setValue} />
          <label className="field">
            <span>Unit</span>
            <select className="text-input" value={unit} onChange={(e) => setUnit(e.target.value as ViewportUnit)}>
              {VIEWPORT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="big-answer">
          {value}
          {unit} = {round(px1, 2)}px
        </p>
        <h2 className="dz-heading">Pixels to units</h2>
        <NumberField label="Pixels" value={px} onChange={setPx} />
        <div className="table-wrap">
          <table className="simple-table">
            <thead>
              <tr>
                <th scope="col">Unit</th>
                <th scope="col">{px}px is</th>
                <th scope="col">1 unit</th>
              </tr>
            </thead>
            <tbody>
              {VIEWPORT_UNITS.map((u) => (
                <tr key={u}>
                  <td>
                    <code>{u}</code>
                  </td>
                  <td>
                    {round(fromPx(px, u, vp), 3)}
                    {u}
                  </td>
                  <td>{round(toPx(1, u, vp), 2)}px</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">
          vh and lvh use the full height. svh subtracts the browser toolbars. dvh follows whichever is showing now. For
          px to rem or a fluid clamp(), use <Link to="/layout-math?mode=type">Font size</Link>.
        </p>
      </section>
      <aside className="panel stack">
        <label className="field">
          <span>Viewport preset</span>
          <select
            className="text-input"
            value=""
            onChange={(e) => {
              const preset = VIEWPORT_PRESETS[Number(e.target.value)]
              if (preset) setVp((prev) => ({ ...prev, ...preset }))
            }}
          >
            <option value="">Choose a viewport…</option>
            {VIEWPORT_PRESETS.map((preset, i) => (
              <option key={preset.label} value={i}>
                {preset.label} · {preset.width} × {preset.height}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <NumberField label="Width" value={vp.width} min={1} onChange={(width) => setVp((p) => ({ ...p, width }))} />
          <NumberField
            label="Height"
            value={vp.height}
            min={1}
            onChange={(height) => setVp((p) => ({ ...p, height }))}
          />
        </div>
        <NumberField
          label="Browser toolbars (px)"
          value={vp.toolbars}
          min={0}
          onChange={(toolbars) => setVp((p) => ({ ...p, toolbars }))}
        />
        <label className="row">
          <input
            type="checkbox"
            checked={vp.toolbarsShown}
            onChange={(e) => setVp((p) => ({ ...p, toolbarsShown: e.target.checked }))}
          />
          Toolbars showing (for dvh)
        </label>
      </aside>
    </div>
  )
}

function GridPane() {
  const [base, setBase] = useState(8)
  const [value, setValue] = useState(27)
  const [count, setCount] = useState(12)
  useRemembered('layout:grid', {
    gridBase: [base, setBase, within(0, 24)],
    gridValue: [value, setValue],
    gridCount: [count, setCount, within(1, 24)],
  })
  const snap = useMemo(() => (base > 0 ? snapToGrid(value, base) : null), [base, value])
  const scale = useMemo(() => (base > 0 ? gridScale(base, count) : []), [base, count])

  return (
    <div className="split">
      <section className="panel stack">
        <NumberField label="Value (px)" value={value} step={0.5} onChange={setValue} />
        {snap ? (
          <div className="stat-grid">
            <div className="stat">
              <span className="stat-label">Down</span>
              <span className="stat-value">{snap.down}px</span>
            </div>
            <div className="stat">
              <span className="stat-label">Nearest</span>
              <span className="stat-value">{snap.nearest}px</span>
            </div>
            <div className="stat">
              <span className="stat-label">Up</span>
              <span className="stat-value">{snap.up}px</span>
            </div>
          </div>
        ) : (
          <ErrorText>The grid base must be above zero.</ErrorText>
        )}
        {snap?.onGrid ? <p className="hint">{value}px is already on the grid.</p> : null}
        <h2 className="dz-heading">Scale</h2>
        <ul className="lm-bars">
          {scale.map((n, i) => (
            <li key={n}>
              <span className="lm-bar-label">
                {i + 1} × {base} = {n}px
              </span>
              <span className="lm-bar" style={{ width: `min(100%, ${n}px)` }} />
            </li>
          ))}
        </ul>
      </section>
      <aside className="panel stack">
        <NumberSlider label="Grid base" value={base} min={2} max={24} suffix="px" onChange={setBase} />
        <NumberSlider label="Steps" value={count} min={1} max={24} onChange={setCount} />
        <p className="hint">An 8px grid keeps spacing and sizes in steps of 8. A 4px base gives finer half steps.</p>
      </aside>
    </div>
  )
}

function GoldenPane() {
  const [length, setLength] = useState(960)
  const [base, setBase] = useState(16)
  const [ratio, setRatio] = useState(PHI)
  useRemembered('layout:golden', {
    goldenLength: [length, setLength],
    goldenBase: [base, setBase, within(0, 32)],
    goldenRatio: [ratio, setRatio, TYPE_RATIOS.map((item) => item.value)],
  })
  const split = goldenSplit(length)
  const scale = typeScale(base, ratio, 2, 5)
  const { copied, copy } = useCopied()
  const css = `:root {\n${scale.map((s) => `  --step-${s.step < 0 ? `n${-s.step}` : s.step}: ${round(s.size / 16, 4)}rem; /* ${round(s.size, 2)}px */`).join('\n')}\n}`

  return (
    <div className="split">
      <section className="panel stack">
        <h2 className="dz-heading">Split a length</h2>
        <NumberField label="Length (px)" value={length} onChange={setLength} />
        <div className="lm-golden" aria-hidden="true">
          <span style={{ flexGrow: split.a }}>a</span>
          <span style={{ flexGrow: split.b }}>b</span>
        </div>
        <p className="big-answer">
          a = {round(split.a, 2)}px · b = {round(split.b, 2)}px
        </p>
        <p className="hint">a ÷ b and (a + b) ÷ a both equal φ ≈ {round(PHI, 4)}.</p>
        <h2 className="dz-heading">Type scale</h2>
        <ul className="lm-type">
          {scale.map((s) => (
            <li key={s.step}>
              <span className="lm-type-meta">
                {s.step > 0 ? `+${s.step}` : s.step} · {round(s.size, 2)}px
              </span>
              <span className="lm-type-sample" style={{ fontSize: `${Math.min(s.size, 160)}px` }}>
                Aa
              </span>
            </li>
          ))}
        </ul>
        <textarea className="code-area" rows={6} readOnly value={css} aria-label="Type scale CSS" />
        <button type="button" className="btn" onClick={() => void copy(css, 'css')}>
          {copied === 'css' ? 'Copied' : 'Copy CSS'}
        </button>
      </section>
      <aside className="panel stack">
        <NumberSlider label="Base size" value={base} min={8} max={32} suffix="px" onChange={setBase} />
        <label className="field">
          <span>Ratio</span>
          <select className="text-input" value={ratio} onChange={(e) => setRatio(Number(e.target.value))}>
            {TYPE_RATIOS.map((item) => (
              <option key={item.label} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </aside>
    </div>
  )
}

type SpacingExport = 'css' | 'tailwind' | 'json'

function SpacingPane() {
  const [options, setOptions] = useState<SpacingOptions>({
    base: 4,
    mode: 'ratio',
    step: 1.5,
    count: 7,
    names: 'tshirt',
    unit: 'px',
    rootSize: 16,
  })
  const [format, setFormat] = useState<SpacingExport>('css')
  useRemembered('layout:spacing', {
    spacing: [
      options,
      setOptions,
      (v) =>
        ['ratio', 'linear'].includes(v.mode) &&
        ['tshirt', 'numeric'].includes(v.names) &&
        ['px', 'rem'].includes(v.unit) &&
        within(1, 40)(v.count),
    ],
    spacingFormat: [format, setFormat, ['css', 'tailwind', 'json']],
  })
  const { copied, copy } = useCopied()
  const tokens = useMemo(() => spacingScale(options), [options])
  const output =
    format === 'css' ? spacingCss(tokens) : format === 'tailwind' ? spacingTailwind(tokens) : spacingJson(tokens)
  const set = <K extends keyof SpacingOptions>(key: K, value: SpacingOptions[K]) =>
    setOptions((prev) => ({ ...prev, [key]: value }))

  return (
    <div className="split">
      <section className="panel stack">
        <ul className="lm-bars">
          {tokens.map((t) => (
            <li key={t.name}>
              <span className="lm-bar-label">
                <code>{t.name}</code> {t.value}
                {options.unit === 'rem' ? ` · ${t.px}px` : ''}
              </span>
              <span className="lm-bar" style={{ width: `min(100%, ${t.px}px)` }} />
            </li>
          ))}
        </ul>
        <Segmented
          label="Export"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'css', label: 'CSS variables' },
            { value: 'tailwind', label: 'Tailwind' },
            { value: 'json', label: 'JSON' },
          ]}
        />
        <textarea className="code-area" rows={10} readOnly value={output} aria-label="Spacing tokens" />
        <button type="button" className="btn btn-primary" onClick={() => void copy(output, 'out')}>
          {copied === 'out' ? 'Copied' : 'Copy'}
        </button>
      </section>
      <aside className="panel stack">
        <NumberSlider label="Base" value={options.base} min={1} max={32} suffix="px" onChange={(v) => set('base', v)} />
        <Segmented
          label="Steps grow"
          value={options.mode}
          onChange={(mode) => setOptions((prev) => ({ ...prev, mode, step: mode === 'linear' ? 4 : 1.5 }))}
          options={[
            { value: 'linear', label: 'By adding' },
            { value: 'ratio', label: 'By a ratio' },
          ]}
        />
        {options.mode === 'linear' ? (
          <NumberSlider
            label="Add per step"
            value={options.step}
            min={1}
            max={32}
            suffix="px"
            onChange={(v) => set('step', v)}
          />
        ) : (
          <NumberSlider
            label="Ratio"
            value={options.step}
            min={1.05}
            max={3}
            step={0.05}
            onChange={(v) => set('step', v)}
          />
        )}
        <NumberSlider label="Tokens" value={options.count} min={2} max={14} onChange={(v) => set('count', v)} />
        <Segmented
          label="Names"
          value={options.names}
          onChange={(v) => set('names', v)}
          options={[
            { value: 'tshirt', label: 'xs … 3xl' },
            { value: 'numeric', label: '1 … 10' },
          ]}
        />
        <Segmented
          label="Unit"
          value={options.unit}
          onChange={(v) => set('unit', v)}
          options={[
            { value: 'px', label: 'px' },
            { value: 'rem', label: 'rem' },
          ]}
        />
        {options.unit === 'rem' ? (
          <NumberField
            label="Root font size (px)"
            value={options.rootSize}
            min={1}
            onChange={(v) => set('rootSize', v)}
          />
        ) : null}
      </aside>
    </div>
  )
}

export default function LayoutTool() {
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'viewport')
  return (
    <ToolLayout
      title="Layout maths"
      lede="Viewport units, px to rem, fluid type, an 8px grid, the golden ratio, and a spacing scale."
    >
      <Segmented
        label="Calculator"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'viewport', label: 'Viewport units' },
          { value: 'type', label: 'Font size' },
          { value: 'grid', label: '8px grid' },
          { value: 'golden', label: 'Golden ratio' },
          { value: 'spacing', label: 'Spacing scale' },
        ]}
      />
      {tab === 'viewport' ? <ViewportPane /> : null}
      {tab === 'type' ? <TypePane /> : null}
      {tab === 'grid' ? <GridPane /> : null}
      {tab === 'golden' ? <GoldenPane /> : null}
      {tab === 'spacing' ? <SpacingPane /> : null}
    </ToolLayout>
  )
}
