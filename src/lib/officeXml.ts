/**
 * What Word, PowerPoint and OpenDocument files have in common: a ZIP of XML
 * parts that point to each other.
 */
import { unzip } from './zipRead'

/** Things in a file that a reader could not bring along, and how many there were. */
export type LostKind =
  | 'charts'
  | 'chartsRedrawn'
  | 'diagrams'
  | 'drawings'
  | 'pictures'
  | 'webPictures'
  | 'headers'
  | 'comments'
  | 'media'
  | 'notes'
  | 'attachments'
  | 'hiddenSheets'
  | 'hiddenSlides'
  | 'hiddenCells'
  | 'formulas'
  | 'shapes'

export type Lost = Partial<Record<LostKind, number>>

export function lose(lost: Lost, kind: LostKind, count = 1): void {
  if (count > 0) lost[kind] = (lost[kind] ?? 0) + count
}

/** A reason a file could not be opened, in both languages. */
export class OfficeError extends Error {
  constructor(
    message: string,
    readonly hi: string,
  ) {
    super(message)
    this.name = 'OfficeError'
  }
}

export function parseXml(source: string): Element | null {
  const { documentElement: root } = new DOMParser().parseFromString(source.replace(/^\uFEFF/, ''), 'application/xml')
  // Chrome puts its message inside the document, other browsers in its place.
  return !root || root.localName === 'parsererror' || root.getElementsByTagName('parsererror').length ? null : root
}

export function kids(el: Element | null, local?: string): Element[] {
  if (!el) return []
  return local ? [...el.children].filter((child) => child.localName === local) : [...el.children]
}

export function kid(el: Element | null, ...path: string[]): Element | null {
  let at: Element | null = el
  for (const local of path) at = [...(at?.children ?? [])].find((child) => child.localName === local) ?? null
  return at
}

/** By its name without the prefix. `r:id` and `id` can stand on one tag, so a prefix may be asked for. */
export function attr(el: Element | null, name: string): string | null {
  if (!el) return null
  if (name.includes(':')) return el.getAttribute(name)
  for (const one of el.attributes) if (one.localName === name) return one.value
  return null
}

export function numberAttr(el: Element | null, name: string): number | null {
  const value = attr(el, name)
  const number = value === null || !value.trim() ? NaN : Number(value)
  return Number.isFinite(number) ? number : null
}

/** Depth-first descendants with one of these names. Does not look inside the ones it finds. */
export function descendants(el: Element | null, ...locals: string[]): Element[] {
  const out: Element[] = []
  const visit = (node: Element) => {
    for (const child of node.children) {
      if (locals.includes(child.localName)) out.push(child)
      else visit(child)
    }
  }
  if (el) visit(el)
  return out
}

/**
 * Newer kinds of content are written twice: once as they are, and once as a
 * stand-in for older programs. Only one of the two may be used.
 */
export function choices(alternate: Element): Element[][] {
  return [...kids(alternate, 'Choice'), ...kids(alternate, 'Fallback')].map((one) => kids(one))
}

export function partPath(from: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  const parts = from.split('/').slice(0, -1)
  for (const step of target.split('/')) {
    if (step === '..') parts.pop()
    else if (step && step !== '.') parts.push(step)
  }
  return parts.join('/')
}

export type Relation = { target: string; external: boolean; type: string }

const FILM_AND_SOUND = /\.(?:mp4|m4v|mov|wmv|avi|mpe?g|mkv|webm|mp3|wav|m4a|wma|aac|ogg)$/i

export class OfficePackage {
  private readonly decoder = new TextDecoder()

  private constructor(private readonly files: Map<string, Uint8Array>) {}

  static async open(bytes: Uint8Array): Promise<OfficePackage> {
    const files = await unzip(bytes, (name) => !FILM_AND_SOUND.test(name))
    return new OfficePackage(new Map(files.map(({ name, data }) => [name.replaceAll('\\', '/'), data])))
  }

  names(): string[] {
    return [...this.files.keys()]
  }

  bytes(path: string): Uint8Array | null {
    return this.files.get(path) ?? null
  }

  text(path: string): string | null {
    const bytes = this.files.get(path)
    return bytes ? this.decoder.decode(bytes) : null
  }

  xml(path: string): Element | null {
    const source = this.text(path)
    return source === null ? null : parseXml(source)
  }

  /** What the ids in a part point to. */
  relations(path: string): Map<string, Relation> {
    const cut = path.lastIndexOf('/') + 1
    const root = this.xml(`${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`)
    return new Map(
      kids(root, 'Relationship').map((one) => {
        const target = one.getAttribute('Target') ?? ''
        const external = one.getAttribute('TargetMode') === 'External'
        const type = (one.getAttribute('Type') ?? '').split('/').pop()!
        return [one.getAttribute('Id') ?? '', { target: external ? target : partPath(path, target), external, type }]
      }),
    )
  }
}

/** The older Office files, and new ones locked with a password, start with these bytes. */
export const isOldContainer = (bytes: Uint8Array) =>
  bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0

/** English Metric Units, 914400 to the inch, in CSS pixels. */
export const emuToPx = (emu: number) => emu / 9525
