import { NumberSlider } from '../../components/NumberSlider'
import { useI18n } from '../../lib/i18n'
import { filterWord } from '../../lib/photoFilterNames'
import { filterDef, type FilterKind, type FilterParams, type ParamSpec, type ParamValue } from '../../lib/photoFilters'

function Setting({
  spec,
  value,
  onChange,
}: {
  spec: ParamSpec
  value: ParamValue | undefined
  onChange: (value: ParamValue) => void
}) {
  const { language } = useI18n()
  const label = filterWord(spec.label, language)
  if (spec.type === 'range') {
    return (
      <NumberSlider
        label={label}
        value={typeof value === 'number' ? value : spec.default}
        min={spec.min}
        max={spec.max}
        step={spec.step ?? 1}
        suffix={spec.suffix}
        onChange={(next) => onChange(Math.max(spec.min, Math.min(spec.max, next)))}
      />
    )
  }
  if (spec.type === 'color') {
    return (
      <label className="field">
        <span>{label}</span>
        <input
          type="color"
          value={typeof value === 'string' ? value : spec.default}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    )
  }
  return (
    <label className="row flt-toggle">
      <input type="checkbox" checked={value === true} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  )
}

/** Every setting one filter has. Shared by Photo filters and Photo editor. */
export function FilterSettings({
  step,
  onParams,
}: {
  step: { kind: FilterKind; params: FilterParams }
  onParams: (params: FilterParams) => void
}) {
  const { language } = useI18n()
  const { params } = filterDef(step.kind)
  if (!params.length)
    return (
      <p className="hint">
        {language === 'hi' ? 'इस फ़िल्टर में कोई सेटिंग नहीं है।' : 'This filter has no settings.'}
      </p>
    )
  const colors = params.filter((spec) => spec.type === 'color')
  const setting = (spec: ParamSpec) => (
    <Setting
      key={spec.key}
      spec={spec}
      value={step.params[spec.key]}
      onChange={(value) => onParams({ ...step.params, [spec.key]: value })}
    />
  )
  return (
    <div className="flt-params">
      {colors.length ? <div className="row flt-colors">{colors.map(setting)}</div> : null}
      {params.filter((spec) => spec.type !== 'color').map(setting)}
    </div>
  )
}
