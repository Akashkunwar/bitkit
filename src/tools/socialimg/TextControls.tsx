import { HexInput } from '../../components/HexInput'
import { useI18n } from '../../lib/i18n'
import type { TextStyle } from '../../lib/socialDesign'

type Props = {
  title: string
  value: TextStyle
  onChange: (next: Partial<TextStyle>) => void
  multiline?: boolean
  /** The size is the most it may be, and the words shrink until they fit. */
  shrinks?: boolean
  maxSize: number
}

export function TextControls({ title, value, onChange, multiline, shrinks, maxSize }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <fieldset className="soc-fieldset stack">
      <legend>{title}</legend>
      <label className="field">
        <span>{L('Words', 'शब्द')}</span>
        {multiline ? (
          <textarea
            className="text-input"
            rows={2}
            dir="auto"
            maxLength={2000}
            value={value.text}
            onChange={(e) => onChange({ text: e.target.value })}
          />
        ) : (
          <input
            className="text-input"
            dir="auto"
            maxLength={2000}
            value={value.text}
            onChange={(e) => onChange({ text: e.target.value })}
          />
        )}
      </label>
      <label className="field">
        <span>
          {shrinks ? L('Largest size', 'सबसे बड़ा आकार') : L('Size', 'आकार')} · {value.size}
        </span>
        <input
          type="range"
          min={2}
          max={maxSize}
          step={0.2}
          value={value.size}
          onChange={(e) => onChange({ size: Number(e.target.value) })}
        />
      </label>
      <div className="soc-inline">
        <label className="field">
          <span>{L('Weight', 'मोटाई')}</span>
          <select value={value.weight} onChange={(e) => onChange({ weight: Number(e.target.value) })}>
            <option value={400}>{L('Regular', 'सामान्य')}</option>
            <option value={600}>{L('Semibold', 'थोड़ा मोटा')}</option>
            <option value={700}>{L('Bold', 'मोटा')}</option>
            <option value={800}>{L('Heavy', 'सबसे मोटा')}</option>
          </select>
        </label>
        <label className="field">
          <span>{L('Align', 'किस ओर')}</span>
          <select value={value.align} onChange={(e) => onChange({ align: e.target.value as TextStyle['align'] })}>
            <option value="auto">{L('As the layout', 'लेआउट के अनुसार')}</option>
            <option value="left">{L('Left', 'बाएँ')}</option>
            <option value="center">{L('Centre', 'बीच में')}</option>
            <option value="right">{L('Right', 'दाएँ')}</option>
          </select>
        </label>
      </div>
      <HexInput
        label={L(`${title}: colour`, `${title}: रंग`)}
        value={value.color}
        onChange={(color) => onChange({ color })}
      />
      <label className="field">
        <span>
          {L('Line height', 'लाइनों की दूरी')} · {value.lineHeight.toFixed(2)}
        </span>
        <input
          type="range"
          min={0.8}
          max={2}
          step={0.02}
          value={value.lineHeight}
          onChange={(e) => onChange({ lineHeight: Number(e.target.value) })}
        />
      </label>
    </fieldset>
  )
}
