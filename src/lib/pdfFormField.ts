/** A form field as the page shows it. Kept apart from pdfForm.ts, which brings the whole PDF library with it. */
export type FormFieldView = {
  name: string
  type: 'text' | 'checkbox' | 'dropdown' | 'radio' | 'signature' | 'button' | 'other'
  /** The chosen entries of a list with several, one to a line. */
  value: string
  options?: string[]
  /** A box for more than one line. */
  lines?: boolean
  /** What the author wrote for people to read, or a tidied name when there is nothing. */
  label: string
  /** The most letters it takes. */
  longest?: number
  /** The author closed it to changes. */
  locked?: boolean
  required?: boolean
  /** More than one entry of the list can be chosen. */
  several?: boolean
  /** Takes answers that are not in its list. */
  open?: boolean
  /** A choice whose answers are tick boxes instead of circles. */
  ticks?: boolean
  /** A password: shown as dots and never saved. */
  secret?: boolean
  /** Adobe Reader works this one out from other fields. Nothing here does. */
  sums?: boolean
  /** Where it stands. A field can be on several pages, and a choice has a place for each answer. */
  spots: FieldSpot[]
}

/** A box on a page as a reader shows it. Place and size are shares of the page, from the top left. */
export type FieldSpot = {
  /** Counted from 0. */
  page: number
  x: number
  y: number
  w: number
  h: number
  /** The answer this circle stands for. */
  option?: string
}

/** Whether a visitor can give this field a value here. */
export function isFillable(type: FormFieldView['type']): boolean {
  return type === 'text' || type === 'checkbox' || type === 'dropdown' || type === 'radio'
}

/** `failed` is for a field that is itself broken. */
export type Refusal = 'long' | 'option' | 'locked' | 'failed'
export type RefusedValue = { name: string; label: string; why: Refusal; longest?: number }

export const chosen = (value: string): string[] => value.split('\n').filter(Boolean)

/** Why a value cannot go into a field, or null when it can. */
export function refusal(field: FormFieldView, value: string): Refusal | null {
  if (value === field.value) return null
  if (field.locked) return 'locked'
  if (field.type === 'text') return field.longest && value.length > field.longest ? 'long' : null
  if (!value) return null
  if (field.type === 'checkbox') return value === 'true' || value === 'false' ? null : 'option'
  const options = field.options ?? []
  if (field.type === 'radio') return options.includes(value) ? null : 'option'
  if (field.type !== 'dropdown' || field.open) return null
  const picked = field.several ? chosen(value) : [value]
  return picked.every((one) => options.includes(one)) ? null : 'option'
}

/** Every value that would not reach the saved PDF. */
export function refusedValues(fields: FormFieldView[], values: Record<string, string>): RefusedValue[] {
  return fields.flatMap((field) => {
    const value = values[field.name]
    const why = value === undefined || !isFillable(field.type) ? null : refusal(field, value)
    return why ? [{ name: field.name, label: field.label, why, longest: field.longest }] : []
  })
}

/** "applicant.dateOfBirth[0]" as "Date of birth". */
export function readableName(name: string): string {
  const last = name.split('.').at(-1) || name
  const words = last
    .replace(/\[\d+\]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(
      /(\p{Ll})(\p{Lu})(?=\p{Ll})/gu,
      (_all, before: string, start: string) => `${before} ${start.toLowerCase()}`,
    )
    .replace(/(\p{L})(\d)/gu, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
  return words ? words[0].toUpperCase() + words.slice(1) : name
}

/** In the order people read: page by page, row by row, from the left. Fields without a place come last. */
export function inReadingOrder(fields: FormFieldView[]): FormFieldView[] {
  const rows: { page: number; middle: number; half: number; fields: FormFieldView[] }[] = []
  const placed = fields
    .filter(({ spots }) => spots.length)
    .sort(({ spots: [a] }, { spots: [b] }) => a.page - b.page || a.y + a.h / 2 - (b.y + b.h / 2))
  for (const field of placed) {
    const [{ page, y, h }] = field.spots
    const row = rows.at(-1)
    if (row && row.page === page && Math.abs(y + h / 2 - row.middle) < Math.max(row.half, 0.004)) row.fields.push(field)
    else rows.push({ page, middle: y + h / 2, half: Math.min(h / 2, 0.012), fields: [field] })
  }
  return [
    ...rows.flatMap((row) => row.fields.sort((a, b) => a.spots[0].x - b.spots[0].x)),
    ...fields.filter(({ spots }) => !spots.length),
  ]
}
