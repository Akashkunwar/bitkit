import { parseColour } from '../lib/colourText'
import { rgbToHex } from '../lib/contrast'
import { useTyped } from '../lib/useTyped'
import { ColourInput } from './ColourInput'

type Props = { label: string; value: string; onChange: (hex: string) => void }

const read = (text: string) => {
  const colour = parseColour(text)
  return colour ? rgbToHex(colour) : null
}

/** A `ColourInput` for settings that take only a real colour: it hands on #rrggbb, and nothing while the text is not one. */
export function HexInput({ label, value, onChange }: Props) {
  const [text, setText] = useTyped(value, read)
  return (
    <ColourInput
      label={label}
      value={text}
      fallback={value}
      onChange={(next) => {
        setText(next)
        const hex = read(next)
        if (hex) onChange(hex)
      }}
    />
  )
}
