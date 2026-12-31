import type { ReactNode } from 'react'
import { useTyped } from '../lib/useTyped'

type Props = {
  label: ReactNode
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  className?: string
}

/**
 * A box for a whole number between two limits. Half-typed text stays in the box
 * and is marked, and the setting keeps its last good value.
 */
export function WholeInput({ label, value, min, max, onChange, className }: Props) {
  const read = (text: string) => {
    const n = Number(text)
    return text.trim() && Number.isInteger(n) && n >= min && n <= max ? n : null
  }
  const [text, setText] = useTyped(value, read)
  return (
    <label className={className ?? 'field'}>
      <span>{label}</span>
      <input
        className="text-input"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        aria-invalid={read(text) === null}
        onChange={(event) => {
          setText(event.target.value)
          const n = read(event.target.value)
          if (n !== null) onChange(n)
        }}
      />
    </label>
  )
}
