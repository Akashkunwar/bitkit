import type { ReactNode } from 'react'
import { useI18n } from '../lib/i18n'
import { flipSign } from '../lib/typedNumber'
import './signButton.css'

type Props = {
  /** The name of the field it belongs to, for screen readers. */
  label: string
  value: string
  onChange: (value: string) => void
  /** The box itself. */
  children: ReactNode
}

/**
 * A box for a number that may be below zero, with a ± button beside it on touch
 * screens: the number pad of an iPhone has no minus key. Keep it out of the
 * <label>, or the button becomes part of the field's name.
 */
export function Signed({ label, value, onChange, children }: Props) {
  const { language } = useI18n()
  return (
    <span className="signed-input">
      {children}
      <button
        type="button"
        className="btn signed-flip"
        aria-label={language === 'hi' ? `${label}: ऋण या धन करें` : `${label}: switch between minus and plus`}
        title={language === 'hi' ? 'ऋण या धन करें' : 'Minus or plus'}
        onClick={() => onChange(flipSign(value))}
      >
        ±
      </button>
    </span>
  )
}
