import { useId, useState } from 'react'
import { parseColour } from '../lib/colourText'
import { rgbToHex } from '../lib/contrast'
import { useI18n } from '../lib/i18n'
import { ErrorText } from './ErrorText'
import './colourInput.css'

type Props = {
  label: string
  /** What is in the box, as typed: hex, rgb(), hsl(), oklch() or a CSS name. */
  value: string
  onChange: (value: string) => void
  /** Shown in the swatch while the text is not a colour. */
  fallback?: string
  className?: string
}

/** A colour that can be picked or typed. Text that is not a colour stays in the box, with a message under it. */
export function ColourInput({ label, value, onChange, fallback = '#ffffff', className }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const id = useId()
  const colour = parseColour(value)
  const [last, setLast] = useState(fallback)
  const hex = colour ? rgbToHex(colour) : last
  if (hex !== last) setLast(hex)

  return (
    <div className={className ? `field colour-input ${className}` : 'field colour-input'}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="colour-input-row">
        <input
          type="color"
          aria-label={L(`Pick: ${label}`, `चुनें: ${label}`)}
          value={hex}
          onChange={(event) => onChange(event.target.value)}
        />
        <input
          id={id}
          className="text-input"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          value={value}
          aria-invalid={!colour || undefined}
          aria-describedby={colour ? undefined : `${id}-error`}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <ErrorText id={`${id}-error`} report={false}>
        {colour
          ? null
          : value.trim()
            ? L(
                'Not a colour. Try #1c5e41, rgb(28 94 65), hsl(154 54% 24%) or oklch(43% 0.08 160).',
                'यह रंग नहीं है। #1c5e41, rgb(28 94 65), hsl(154 54% 24%) या oklch(43% 0.08 160) आज़माएँ।',
              )
            : L('Type or pick a colour.', 'रंग लिखें या चुनें।')}
      </ErrorText>
    </div>
  )
}
