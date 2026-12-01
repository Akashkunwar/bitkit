import { useId, type CSSProperties } from 'react'
import { Segmented } from './Segmented'
import { BACKDROPS } from '../lib/frame'
import { fillCss, type Fill, type FillKind } from '../lib/canvasPaint'

type Props = {
  label: string
  value: Fill
  onChange: (fill: Fill) => void
  /** Offer a transparent option. */
  allowNone?: boolean
}

const GRADIENTS = BACKDROPS.filter((b) => b.stops.length > 1)

/** Background picker shared by the image-making tools: none, a colour, or a gradient. */
export function FillControl({ label, value, onChange, allowNone = true }: Props) {
  const id = useId()
  const kinds: { value: FillKind; label: string }[] = [
    ...(allowNone ? [{ value: 'none' as const, label: 'None' }] : []),
    { value: 'solid', label: 'Colour' },
    { value: 'gradient', label: 'Gradient' },
  ]
  const first = value.stops[0] ?? '#6366f1'
  const last = value.stops[value.stops.length - 1] ?? '#d946ef'
  return (
    <div className="stack soc-fill">
      <Segmented
        label={label}
        value={value.kind}
        options={kinds}
        onChange={(kind) => onChange({ ...value, kind })}
        block
      />
      {value.kind === 'solid' ? (
        <label className="field soc-color-field" htmlFor={`${id}-c`}>
          <span>Colour</span>
          <input
            id={`${id}-c`}
            type="color"
            value={value.color}
            onChange={(e) => onChange({ ...value, color: e.target.value })}
          />
        </label>
      ) : null}
      {value.kind === 'gradient' ? (
        <>
          <div className="swatch-picker" role="group" aria-label={`${label} gradient presets`}>
            {GRADIENTS.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-label={b.label}
                title={b.label}
                aria-pressed={b.stops.join() === value.stops.join()}
                className="swatch-option"
                style={{ '--swatch': b.css } as CSSProperties}
                onClick={() => onChange({ ...value, stops: [...b.stops] })}
              />
            ))}
          </div>
          <div className="row">
            <label className="field soc-color-field">
              <span>From</span>
              <input
                type="color"
                value={first}
                onChange={(e) => onChange({ ...value, stops: [e.target.value, ...value.stops.slice(1)] })}
              />
            </label>
            <label className="field soc-color-field">
              <span>To</span>
              <input
                type="color"
                value={last}
                onChange={(e) => onChange({ ...value, stops: [...value.stops.slice(0, -1), e.target.value] })}
              />
            </label>
            <span className="soc-fill-swatch" style={{ background: fillCss(value) }} aria-hidden="true" />
          </div>
          <label className="field">
            <span>Angle · {value.angle}°</span>
            <input
              type="range"
              min={0}
              max={360}
              step={5}
              value={value.angle}
              onChange={(e) => onChange({ ...value, angle: Number(e.target.value) })}
            />
          </label>
        </>
      ) : null}
    </div>
  )
}
