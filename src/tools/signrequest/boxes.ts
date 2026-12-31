import type { CSSProperties } from 'react'
import type { Place } from '../../lib/signPlaces'
import { PERSON_COLOURS } from '../../lib/signRequest'

export const colourOf = (person: number): CSSProperties =>
  ({ '--person': PERSON_COLOURS[person % PERSON_COLOURS.length] }) as CSSProperties

/** Where a box stands on the page, in percent, so that it follows the page at any size. */
export const boxStyle = ({ x, y, w, h, person }: Place): CSSProperties => ({
  ...colourOf(person),
  left: `${x * 100}%`,
  top: `${y * 100}%`,
  width: `${w * 100}%`,
  height: `${h * 100}%`,
})
