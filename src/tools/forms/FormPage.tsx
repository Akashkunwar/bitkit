import { useEffect, useRef, type CSSProperties, type FocusEvent } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { isFillable, refusal, type FieldSpot, type FormFieldView } from '../../lib/pdfFormField'
import type { FormValues } from '../../lib/formValues'
import { usePagePicture } from './usePagePicture'

type Props = {
  doc: PDFDocumentProxy
  /** Counted from 0. */
  page: number
  fields: FormFieldView[]
  values: FormValues
  current: string | null
  onCurrent: (name: string) => void
  onChange: (name: string, value: string) => void
  /** Type on the page itself. On a phone the letters would be too small, so a tap opens the field above the page. */
  direct: boolean
  /** How many times the width of the box. */
  zoom: number
}

export function FormPage({ doc, page, fields, values, current, onCurrent, onChange, direct, zoom }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { canvas, size, failed } = usePagePicture(doc, page, zoom > 1, false)
  const scroller = useRef<HTMLDivElement>(null)

  // The field that is being filled stays in sight, without moving the whole screen.
  useEffect(() => {
    const box = scroller.current
    const spot = box?.querySelector<HTMLElement>('[data-on="true"]')
    if (!box || !spot || direct) return
    const [a, b] = [box.getBoundingClientRect(), spot.getBoundingClientRect()]
    box.scrollBy({ left: b.left - a.left - (a.width - b.width) / 2, top: b.top - a.top - (a.height - b.height) / 2 })
  }, [current, zoom, size, direct])

  return (
    <div className="frm-scroll" ref={scroller} data-direct={direct}>
      <ErrorText>
        {failed ? L('This page could not be drawn. Use the list.', 'यह पेज नहीं दिखाया जा सका। सूची से भरें।') : null}
      </ErrorText>
      <div
        className="frm-page"
        style={{ width: `${zoom * 100}%`, aspectRatio: size ? `${size.width} / ${size.height}` : '1 / 1.414' }}
      >
        <canvas ref={canvas} role="img" aria-label={L(`Page ${page + 1} of the form`, `फ़ॉर्म का पेज ${page + 1}`)} />
        {size
          ? fields.flatMap((field) =>
              field.spots.map((spot, i) =>
                spot.page === page && isFillable(field.type) ? (
                  <Spot
                    key={`${field.name}:${i}`}
                    field={field}
                    spot={spot}
                    size={size}
                    value={values[field.name] ?? ''}
                    on={current === field.name}
                    direct={direct}
                    onCurrent={() => onCurrent(field.name)}
                    onChange={(value) => onChange(field.name, value)}
                  />
                ) : null,
              ),
            )
          : null}
      </div>
    </div>
  )
}

type SpotProps = {
  field: FormFieldView
  spot: FieldSpot
  size: { width: number; height: number }
  value: string
  on: boolean
  direct: boolean
  onCurrent: () => void
  onChange: (value: string) => void
}

function Spot({ field, spot, size, value, on, direct, onCurrent, onChange }: SpotProps) {
  const { label, options = [] } = field
  // As large as in a PDF reader: 12 points, or less where the box is low.
  const letters = Math.min(field.lines || field.several ? 11 : 12, spot.h * size.height * 0.68)
  const style = {
    left: `${spot.x * 100}%`,
    top: `${spot.y * 100}%`,
    width: `${spot.w * 100}%`,
    height: `${spot.h * 100}%`,
    fontSize: `${(letters / size.width) * 100}cqw`,
  } satisfies CSSProperties
  const shared = {
    className: 'frm-spot',
    style,
    title: label,
    'data-on': on,
    'data-bad': refusal(field, value) !== null,
    'data-needed': field.required && (!value || value === 'false'),
    onFocus: onCurrent,
  }

  if (field.type === 'checkbox' || field.type === 'radio') {
    // Naming the field moves the page. Between press and release that would take the box away from under the pointer,
    // so only the keyboard does it on focus.
    const onFocus = (event: FocusEvent) => event.target.matches(':focus-visible') && onCurrent()
    const mine = field.type === 'radio' ? spot.option! : 'true'
    const checked = value === mine
    return (
      <label
        {...shared}
        onFocus={onFocus}
        className="frm-spot frm-mark"
        data-kind={field.ticks ? 'checkbox' : field.type}
      >
        <input
          type={field.type}
          name={field.type === 'radio' ? `spot-${field.name}` : undefined}
          aria-label={field.type === 'radio' ? `${label}: ${mine}` : label}
          checked={checked}
          disabled={field.locked}
          onClick={() => {
            // A second press takes a choice back.
            if (field.type !== 'radio' || !checked) return
            onCurrent()
            onChange('')
          }}
          onChange={(event) => {
            onCurrent()
            onChange(field.type === 'radio' ? mine : event.target.checked ? 'true' : 'false')
          }}
        />
        <svg viewBox="0 0 12 12" aria-hidden="true">
          {checked ? (
            field.type === 'radio' && !field.ticks ? (
              <circle cx="6" cy="6" r="3.4" fill="currentColor" />
            ) : (
              <path d="M2.4 6.4 5 9l4.8-6" fill="none" stroke="currentColor" strokeWidth="1.8" />
            )
          ) : null}
        </svg>
      </label>
    )
  }

  if (!direct || field.several) {
    const shown = field.secret ? '•'.repeat(value.length) : value
    return (
      <button
        type="button"
        {...shared}
        onFocus={undefined}
        aria-label={shown ? `${label}: ${shown}` : label}
        onClick={onCurrent}
      >
        <span data-lines={field.lines || field.several}>{shown}</span>
      </button>
    )
  }
  if (field.type === 'dropdown' && !field.open)
    return (
      <select
        {...shared}
        aria-label={label}
        value={value}
        disabled={field.locked}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" />
        {value && !options.includes(value) ? <option value={value}>{value}</option> : null}
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    )
  if (field.lines)
    return (
      <textarea
        {...shared}
        aria-label={label}
        value={value}
        readOnly={field.locked}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  return (
    <input
      {...shared}
      aria-label={label}
      type={field.secret ? 'password' : 'text'}
      autoComplete="off"
      value={value}
      readOnly={field.locked}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}
