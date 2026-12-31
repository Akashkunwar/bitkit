/** Signatures and initials kept on this device, only when the visitor asks for it. */
import { updatePref } from './db'

export type SignatureKind = 'signature' | 'initials'
export type SavedSignature = {
  id: string
  kind: SignatureKind
  dataUrl: string
  width: number
  height: number
  made: number
}

export const SIGNATURES_KEY = 'pdf-signatures'
/** Of each kind. A new one takes the place of the oldest. */
export const MOST_SAVED = 6

/** What was stored, without anything a damaged backup may have brought in. */
export function readSaved(value: unknown): SavedSignature[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (item): item is SavedSignature =>
      typeof item === 'object' &&
      item !== null &&
      typeof item.id === 'string' &&
      (item.kind === 'signature' || item.kind === 'initials') &&
      typeof item.dataUrl === 'string' &&
      item.dataUrl.startsWith('data:image/png') &&
      item.width > 0 &&
      item.height > 0,
  )
}

export function addSaved(list: SavedSignature[], added: SavedSignature): SavedSignature[] {
  const others = list.filter((item) => item.dataUrl !== added.dataUrl || item.kind !== added.kind)
  const same = [added, ...others.filter((item) => item.kind === added.kind)].slice(0, MOST_SAVED)
  return [...same, ...others.filter((item) => item.kind !== added.kind)]
}

export const saveSignature = (added: SavedSignature): Promise<SavedSignature[]> =>
  updatePref<SavedSignature[]>(SIGNATURES_KEY, [], (list) => addSaved(readSaved(list), added))

export const forgetSignature = (id: string): Promise<SavedSignature[]> =>
  updatePref<SavedSignature[]>(SIGNATURES_KEY, [], (list) => readSaved(list).filter((item) => item.id !== id))

export type DateStyle = 'long' | 'day' | 'month' | 'iso'
export const DATE_STYLES: readonly DateStyle[] = ['long', 'day', 'month', 'iso']

/** A date from a date box ("2026-12-30") the way people write it. Empty when it is not a date. */
export function dateStamp(value: string, style: DateStyle, language: 'en' | 'hi'): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!parts) return ''
  const [, year, month, day] = parts
  if (style === 'iso') return value
  if (style === 'day') return `${day}/${month}/${year}`
  if (style === 'month') return `${month}/${day}/${year}`
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  const locale = language === 'hi' ? 'hi-IN-u-nu-latn' : 'en-GB'
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    date,
  )
}
