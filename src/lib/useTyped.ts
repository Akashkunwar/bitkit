import { useState } from 'react'

/**
 * What is in a box while the setting behind it takes only good values. The text
 * stays as typed until the setting changes from somewhere else.
 */
export function useTyped<T>(value: T, read: (text: string) => T | null): [string, (text: string) => void] {
  const [box, setBox] = useState({ text: String(value), value })
  if (box.value !== value) {
    const mine = read(box.text) === value
    setBox({ text: mine ? box.text : String(value), value })
  }
  return [box.text, (text) => setBox({ text, value })]
}
