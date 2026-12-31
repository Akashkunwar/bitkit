/** Fields somebody lays out on a page to make a form. Nothing here needs the PDF library. */
import type { Share } from './pdfPagePlace'

export type MadeKind = 'text' | 'lines' | 'tick' | 'list' | 'choice' | 'signature' | 'words'

/** Place and size are shares of the page, from the top left. */
export type MadeField = Share & {
  id: string
  kind: MadeKind
  /** Counted from 0. */
  page: number
  /** What the field asks for. For `words`, the words themselves. */
  label: string
  /** Answers of a list or a choice. */
  options: string[]
  required: boolean
  /** Write the label, and the answers of a choice, on the page as well. */
  print: boolean
  /** The answers of a choice stand side by side. */
  across: boolean
  /** Letter size of `words`, in points. */
  size?: number
}

/** In points. */
export const LABEL_SIZE = 10
export const LABEL_GAP = 4

type Size = { width: number; height: number }

const FIRST: Record<MadeKind, { w: number; h: number }> = {
  text: { w: 220, h: 22 },
  lines: { w: 300, h: 70 },
  tick: { w: 14, h: 14 },
  list: { w: 180, h: 22 },
  choice: { w: 160, h: 60 },
  signature: { w: 200, h: 44 },
  words: { w: 300, h: 20 },
}
const SMALLEST: Record<MadeKind, { w: number; h: number }> = {
  text: { w: 24, h: 10 },
  lines: { w: 40, h: 24 },
  tick: { w: 8, h: 8 },
  list: { w: 40, h: 10 },
  choice: { w: 12, h: 12 },
  signature: { w: 50, h: 18 },
  words: { w: 30, h: 10 },
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high))

/** Keeps a field usable and on its page. */
export function fitField(field: MadeField, page: Size): MadeField {
  const least = SMALLEST[field.kind]
  let w = clamp(field.w, Math.min(1, least.w / page.width), 1)
  let h = clamp(field.h, Math.min(1, least.h / page.height), 1)
  if (field.kind === 'tick') {
    // A tick box is square.
    const side = Math.min(w * page.width, h * page.height, page.width, page.height)
    w = side / page.width
    h = side / page.height
  }
  return { ...field, w, h, x: clamp(field.x, 0, 1 - w), y: clamp(field.y, 0, 1 - h) }
}

/** Room a field needs around itself, with its printed label. */
function room(field: MadeField, page: Size): Share {
  const above =
    field.print && field.kind !== 'tick' && field.kind !== 'words' ? (LABEL_SIZE + LABEL_GAP) / page.height : 0
  return { x: field.x, y: field.y - above, w: field.w, h: field.h + above }
}

const overlap = (a: Share, b: Share) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** A new field below the last one of its page, or in the first free place. */
export function newField(
  {
    id,
    kind,
    page,
    label,
    options = [],
    print,
  }: Pick<MadeField, 'id' | 'kind' | 'page' | 'label' | 'print'> & { options?: string[] },
  size: Size,
  others: MadeField[],
  taken: Share[] = [],
): MadeField {
  const here = others.filter((field) => field.page === page)
  const blocks = [...here.map((field) => room(field, size)), ...taken]
  const base: MadeField = {
    id,
    kind,
    page,
    label,
    options,
    print: print || kind === 'words',
    required: false,
    across: false,
    ...(kind === 'words' ? { size: 12 } : {}),
    x: 56 / size.width,
    y: 0,
    w: FIRST[kind].w / size.width,
    h: FIRST[kind].h / size.height,
  }
  const last = here.at(-1)
  const step = 6 / size.height
  const start = last ? last.y + last.h + 12 / size.height : 56 / size.height
  const lead = room({ ...base, y: 0 }, size).y
  const tryFrom = (from: number, to: number) => {
    for (let y = from - lead; y + base.h <= to; y += step) {
      const field = fitField({ ...base, x: last?.x ?? base.x, y }, size)
      if (!blocks.some((block) => overlap(room(field, size), block))) return field
    }
    return null
  }
  return tryFrom(start, 0.97) ?? tryFrom(40 / size.height, 0.97) ?? fitField({ ...base, y: 0.45 }, size)
}

/** The circles of a choice inside its box, one for each answer. */
export function choiceSpots({ options, x, y, w, h, across }: MadeField, page: Size): (Share & { option: string })[] {
  const answers = [...new Set(options)]
  const count = Math.max(1, answers.length)
  const [cellW, cellH] = across ? [w / count, h] : [w, h / count]
  const side = Math.min(14, cellW * page.width, cellH * page.height * 0.85)
  const [sw, sh] = [side / page.width, side / page.height]
  return answers.map((option, i) => ({
    option,
    x: x + (across ? i * cellW : 0),
    y: y + (across ? 0 : i * cellH) + (cellH - sh) / 2,
    w: sw,
    h: sh,
  }))
}

export type MakeProblem = 'none' | 'label' | 'options'

/** What still has to be done before the form can be saved, and on which field. */
export function makeProblem(fields: MadeField[]): { problem: MakeProblem; id?: string } | null {
  if (!fields.some(({ kind }) => kind !== 'words')) return { problem: 'none' }
  const nameless = fields.find(({ label }) => !label.trim())
  if (nameless) return { problem: 'label', id: nameless.id }
  const bare = fields.find(({ kind, options }) => (kind === 'list' || kind === 'choice') && !options.length)
  return bare ? { problem: 'options', id: bare.id } : null
}
