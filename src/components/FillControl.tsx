import { useId, type CSSProperties, type ReactNode } from 'react'
import { Segmented } from './Segmented'
import { BACKDROPS } from '../lib/frame'
import { useI18n } from '../lib/i18n'
import { fillCss, type Fill, type FillKind } from '../lib/canvasPaint'

type Props = {
  label: string
  value: Fill
  onChange: (fill: Fill) => void
  /** Offer a transparent option. */
  allowNone?: boolean
  /** One more kind of background of the tool's own, such as a picture, with its fields. */
  more?: { label: string; on: boolean; onChoose: (on: boolean) => void; children: ReactNode }
}

const GRADIENTS = BACKDROPS.filter((b) => b.stops.length > 1)

/** Background picker shared by the image-making tools: none, a colour, or a gradient. */
export function FillControl({ label, value, onChange, allowNone = true, more }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const id = useId()
  const kinds: { value: FillKind | 'more'; label: string }[] = [
    ...(allowNone ? [{ value: 'none' as const, label: L('None', 'कुछ नहीं') }] : []),
    { value: 'solid', label: L('Colour', 'रंग') },
    { value: 'gradient', label: L('Gradient', 'ग्रेडिएंट') },
    ...(more ? [{ value: 'more' as const, label: more.label }] : []),
  ]
  const kind = more?.on ? 'more' : value.kind
  const first = value.stops[0] ?? '#6366f1'
  const last = value.stops[value.stops.length - 1] ?? '#d946ef'
  return (
    <div className="stack soc-fill">
      <Segmented
        label={label}
        value={kind}
        options={kinds}
        onChange={(next) => {
          if (next === 'more') return more?.onChoose(true)
          if (more?.on) more.onChoose(false)
          onChange({ ...value, kind: next })
        }}
        block
      />
      {kind === 'more' ? more?.children : null}
      {kind === 'solid' ? (
        <label className="field soc-color-field" htmlFor={`${id}-c`}>
          <span>{L('Colour', 'रंग')}</span>
          <input
            id={`${id}-c`}
            type="color"
            value={value.color}
            onChange={(e) => onChange({ ...value, color: e.target.value })}
          />
        </label>
      ) : null}
      {kind === 'gradient' ? (
        <>
          <div
            className="swatch-picker"
            role="group"
            aria-label={L(`${label} gradient presets`, `${label}: तैयार ग्रेडिएंट`)}
          >
            {GRADIENTS.map((b, at) => (
              <button
                key={b.id}
                type="button"
                aria-label={L(b.label, `ग्रेडिएंट ${at + 1}`)}
                title={L(b.label, `ग्रेडिएंट ${at + 1}`)}
                aria-pressed={b.stops.join() === value.stops.join()}
                className="swatch-option"
                style={{ '--swatch': b.css } as CSSProperties}
                onClick={() => onChange({ ...value, stops: [...b.stops] })}
              />
            ))}
          </div>
          <div className="row">
            <label className="field soc-color-field">
              <span>{L('From', 'शुरू')}</span>
              <input
                type="color"
                value={first}
                onChange={(e) => onChange({ ...value, stops: [e.target.value, ...value.stops.slice(1)] })}
              />
            </label>
            <label className="field soc-color-field">
              <span>{L('To', 'अंत')}</span>
              <input
                type="color"
                value={last}
                onChange={(e) => onChange({ ...value, stops: [...value.stops.slice(0, -1), e.target.value] })}
              />
            </label>
            <span className="soc-fill-swatch" style={{ background: fillCss(value) }} aria-hidden="true" />
          </div>
          <label className="field">
            <span>
              {L('Angle', 'कोण')} · {value.angle}°
            </span>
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
