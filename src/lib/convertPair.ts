import { CONVERSIONS, KINDS } from '../catalog/conversions'
import type { Copy } from './outsideConnections'
import { meanings, words } from './searchWords'

/** A search such as "pdf to excel", with the tools that can do it. */
export type Pair = {
  from: Copy
  to: Copy
  /** Ids of the tools that make this conversion, best first. Empty when none does. */
  able: string[]
  /** Tools that only do it the other way round. */
  backwards: string[]
  /** The tools that get closest: halfway there, else any that open the first kind, else those for its nearest relative. */
  readers: string[]
  /** What to do before the tool can open it. */
  first?: Copy
}

const BY_WORD = new Map(Object.entries(KINDS).flatMap(([id, kind]) => kind.words.split(' ').map((word) => [word, id])))

/** "PDF file to JPG format": words that may stand beside a kind without changing it. */
const BESIDE = new Set(
  'a an the my file files format document documents scanned online google microsoft ms फाइल फाइलें फाइलों फॉर्मेट'.split(
    ' ',
  ),
)

const TOWARDS = new Set(['to', 'into', 'as', 'se', 'से'])
/** "pdf ko word me badle": the place where it goes comes after "ko". */
const HINDI_TOWARDS = new Set(['ko', 'को'])
const HINDI_IN = new Set(['me', 'mein', 'में'])

/** "Add text to image" puts one thing on another. Nothing is converted. */
const PUTS =
  /^(?:add|adding|put|insert|attach|write|apply|paste|place|link|upload|import|embed|lagana|lagaye|lagao|daalna|dalna|daale|dale|जोड़\S*|लगा\S*|डाल\S*|लिख\S*)$/

function kindOf(word: string | undefined): string | undefined {
  if (!word) return undefined
  return (
    BY_WORD.get(word) ??
    meanings(word)
      .map((meant) => BY_WORD.get(meant))
      .find(Boolean)
  )
}

function kindBefore(list: string[], at: number): string | undefined {
  for (let i = at - 1; i >= Math.max(0, at - 3); i -= 1) {
    const kind = kindOf(list[i])
    if (kind) return kind
    if (!BESIDE.has(list[i])) return undefined
  }
  return undefined
}

function kindAfter(list: string[], at: number): string | undefined {
  for (let i = at + 1; i <= Math.min(list.length - 1, at + 3); i += 1) {
    const kind = kindOf(list[i])
    if (kind) return kind
    if (!BESIDE.has(list[i])) return undefined
  }
  return undefined
}

function readPair(query: string): [string, string] | null {
  // The "a" of "PDF/A" would be taken for the small word.
  const list = words(query.replace(/\bpdf\/a\b/gi, 'pdfa'))
    .slice(0, 16)
    // "pdf2word"
    .flatMap(
      (word) =>
        /^([a-z]+)2([a-z]+)$/
          .exec(word)
          ?.slice(1)
          .flatMap((part, i) => (i ? ['to', part] : [part])) ?? word,
    )
  if (list.some((word) => PUTS.test(word))) return null
  for (let i = 1; i < list.length - 1; i += 1) {
    const hindi = HINDI_TOWARDS.has(list[i]) && list.slice(i + 2, i + 4).some((word) => HINDI_IN.has(word))
    if (!TOWARDS.has(list[i]) && !hindi) continue
    const from = kindBefore(list, i)
    const to = kindAfter(list, i)
    if (from && to && from !== to && !KINDS[to].sourceOnly) return [from, to]
  }
  return null
}

/** A row that reads any picture reads a JPG, and one that makes a JPG makes a picture. */
const reads = (row: string[], kind: string) => row.includes(kind) || row.includes(KINDS[kind].of ?? '')
const makes = (row: string[], kind: string) => row.includes(kind) || row.some((made) => KINDS[made].of === kind)

const ROWS = CONVERSIONS.map(([tool, from, to]) => ({ tool, from: from.split(' '), to: to.split(' ') }))

const toolsWhere = (test: (row: (typeof ROWS)[number]) => boolean) => [
  ...new Set(ROWS.filter(test).map((row) => row.tool)),
]

export function findPair(query: string): Pair | null {
  const pair = readPair(query)
  if (!pair) return null
  const [from, to] = pair
  // "JPG to image" asks for nothing. "Image to JPG" does.
  if (KINDS[from].of === to) return null
  // A row for exactly this kind beats one for its family: an SVG has a tool of its own.
  const exact = toolsWhere((row) => row.from.includes(from) && row.to.includes(to))
  const able = [...new Set([...exact, ...toolsWhere((row) => reads(row.from, from) && makes(row.to, to))])]
  const near = (KINDS[to].near ?? KINDS[KINDS[to].of ?? to].near)?.split(' ') ?? []
  const like = KINDS[from].like
  const isSound = (kind: string) => (KINDS[kind].of ?? kind) === 'audio'
  const closest = [
    () => toolsWhere((row) => reads(row.from, from) && near.some((kind) => makes(row.to, kind))),
    // Reading a book aloud gets nobody closer to a PDF of it.
    () => toolsWhere((row) => reads(row.from, from) && (isSound(to) || !row.to.every(isSound))),
    () => (like ? toolsWhere((row) => row.from.includes(like) && makes(row.to, to)) : []),
  ]
  return {
    from: KINDS[from].name,
    to: KINDS[to].name,
    able,
    backwards: toolsWhere((row) => reads(row.from, to) && makes(row.to, from)).filter((id) => !able.includes(id)),
    // A tool that gets halfway is worth more than all those that merely open the file.
    readers: closest.map((find) => find()).find((ids) => ids.length) ?? [],
    first: KINDS[from].first,
  }
}
