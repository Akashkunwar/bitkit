/**
 * Moves pages into a new PDF together with what belongs to the whole file.
 *
 * pdf-lib's copyPages takes only the pages. Bookmarks, the form that makes the
 * boxes fillable, the title and author, layers, page labels and attached files
 * live beside the pages and are lost. This picks them up, leaves out whatever
 * is about a page that does not come along, and ties the rest to the new pages.
 *
 *   const carry = carryInto(out)
 *   for (const page of await carry.copy(src, [0, 2])) out.addPage(page)
 *   carry.finish()
 *
 * `src` is changed in place, so load it again before using it for anything else.
 */
import {
  type PDFArray,
  PDFBool,
  PDFDict,
  PDFHexString,
  PDFNumber,
  PDFRef,
  PDFString,
  type PDFDocument,
  type PDFObject,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { isolatePages } from './pdfIsolate'
import { loosenPageLinks, ownAnnotations, tieLinks } from './pdfLinks'
import { N, annotationsOf, arrayAt, dictAt, nameAt, numberAt, numbersAt, textAt } from './pdfObjects'
import { keepBookmarks, readOutline, writeOutline, type Bookmark } from './pdfOutline'

/** What could not come along, so that a tool can say so. */
export type CarryNotes = {
  /** Digital signatures. Any change ends them, so only their picture is kept. */
  signatures: number
  /** Forms of the kind only Adobe software opens. Their boxes come along as an ordinary form. */
  xfa: boolean
}

export type CopyOptions = {
  /** Puts the file's bookmarks under one of its own with this name. */
  heading?: string
  /** Pages, counted from 0, whose bookmark titles must not be in the new file. */
  silent?: ReadonlySet<number>
  /** False when the title, author and attached files must stay behind. */
  about?: boolean
}

export type Carry = {
  notes: CarryNotes
  copy: (src: PDFDocument, indices: number[], options?: CopyOptions) => Promise<PDFPage[]>
  /**
   * Call once, when all pages have been added. `pageFor` gives the new page for
   * an old page number where it is not simply the copy of it.
   */
  finish: (pageFor?: (number: number) => PDFPage | undefined) => void
}

type Label = { style: string | null; prefix: string; number: number }
type Info = Partial<Record<'Title' | 'Author' | 'Subject' | 'Keywords' | 'Creator' | 'CreationDate', string>>
type Part = {
  pages: PDFPage[]
  indices: number[]
  outline: Bookmark[]
  heading?: string
  labels: Label[] | null
  info: Info
  /** Copied objects that belong to the file: see `pack`. */
  extras: PDFDict | null
}

/** On a form box: which field it belongs to. */
const TAG = N('BitKitField')
/** On the first copied page: everything that travels with the pages. */
const LUGGAGE = N('BitKitLuggage')

const FIELD_KEYS = [
  'FT',
  'T',
  'TU',
  'TM',
  'Ff',
  'V',
  'DV',
  'DA',
  'Q',
  'DS',
  'RV',
  'MaxLen',
  'Opt',
  'TI',
  'I',
  'Lock',
  'SV',
  'DR',
].map(N)
const OWNER = 0
const WHOLE = 1

const isWidget = (doc: PDFDocument, note: PDFDict) => nameAt(doc.context, note.get(N('Subtype'))) === 'Widget'

/** A value a field may take from the field above it. */
function inherited(doc: PDFDocument, field: PDFDict, key: string): PDFObject | undefined {
  let at: PDFDict | null = field
  for (let depth = 0; at && depth < 32; depth += 1) {
    const value = at.get(N(key))
    if (value) return doc.context.lookup(value)
    at = dictAt(doc.context, at.get(N('Parent')))
  }
  return undefined
}

function boxesUnder(doc: PDFDocument, field: PDFDict, seen = new Set<PDFDict>()): PDFDict[] {
  if (seen.has(field)) return []
  seen.add(field)
  const kids = arrayAt(doc.context, field.get(N('Kids')))
  if (!kids?.size()) return isWidget(doc, field) ? [field] : []
  return kids.asArray().flatMap((kid) => {
    const child = dictAt(doc.context, kid)
    return child ? boxesUnder(doc, child, seen) : []
  })
}

/** The names a button gives its looks, apart from "Off". */
function statesOf(doc: PDFDocument, box: PDFDict): string[] {
  const looks = dictAt(doc.context, dictAt(doc.context, box.get(N('AP')))?.get(N('N')))
  return (looks?.keys() ?? []).map((key) => key.decodeText()).filter((state) => state !== 'Off')
}

/** Keeps the scripts that work out or check a value, and nothing that could lead to a page. */
function scriptsOnly(doc: PDFDocument, field: PDFDict): void {
  const actions = dictAt(doc.context, field.get(N('AA')))
  if (!actions) return
  const kept = doc.context.obj({})
  for (const [key, value] of actions.entries()) {
    const action = dictAt(doc.context, value)
    if (!action || nameAt(doc.context, action.get(N('S'))) !== 'JavaScript') continue
    kept.set(key, doc.context.obj({ S: 'JavaScript', JS: action.get(N('JS')) ?? PDFString.of('') }))
  }
  if (kept.keys().length) field.set(N('AA'), kept)
  else field.delete(N('AA'))
}

/**
 * Takes the form apart: every box is marked with its field, and the fields are
 * listed without the ties to each other that lead to boxes on other pages.
 * Returns what has to be done once the pages are cut loose.
 */
function packForm(doc: PDFDocument, kept: ReadonlySet<number>, notes: CarryNotes) {
  const { context } = doc
  const form = dictAt(context, doc.catalog.get(N('AcroForm')))
  if (!form) return null
  if (form.has(N('XFA'))) notes.xfa = true
  const pages = doc.getPages()
  const keptBoxes = new Set(pages.flatMap((page, i) => (kept.has(i) ? annotationsOf(page) : [])))
  const whole = pages.every((_, i) => kept.has(i))

  const ids = new Map<PDFDict, number>()
  const fields: { from: PDFDict; parent: number }[] = []
  const idOf = (field: PDFDict, depth = 0): number => {
    const known = ids.get(field)
    if (known !== undefined) return known
    const above = depth < 32 ? dictAt(context, field.get(N('Parent'))) : null
    const parent = above && above !== field ? idOf(above, depth + 1) : -1
    ids.set(field, fields.push({ from: field, parent }) - 1)
    return fields.length - 1
  }

  const after: (() => void)[] = []
  const gone = new Set<PDFDict>()
  let merged = 0
  for (const box of keptBoxes) {
    if (!isWidget(doc, box)) continue
    const above = dictAt(context, box.get(N('Parent')))
    if (inherited(doc, box, 'FT') === N('Sig') && inherited(doc, box, 'V')) {
      notes.signatures += 1
      const rect = numbersAt(context, box.get(N('Rect')))
      const shown = box.has(N('AP')) && rect && rect[0] !== rect[2] && rect[1] !== rect[3]
      if (!shown) gone.add(box)
      after.push(() => {
        for (const key of [...FIELD_KEYS, N('Parent'), N('Kids'), N('MK'), N('AA'), N('A')]) box.delete(key)
        box.set(N('Subtype'), N('Stamp'))
      })
      continue
    }
    if (box.has(N('T')) || !above) {
      const parent = above ? idOf(above) : -1
      box.set(TAG, context.obj([WHOLE, parent, merged]))
      merged += 1
      after.push(() => box.delete(N('Parent')))
      continue
    }
    box.set(TAG, context.obj([OWNER, idOf(above)]))
    const own = new Set(box.keys())
    after.push(() => {
      box.delete(N('Parent'))
      // isolatePages writes the field's values on each box. They belong to the field again now.
      for (const key of FIELD_KEYS) if (!own.has(key)) box.delete(key)
    })
  }

  const list = fields.map(({ from, parent }) => {
    const copy = from.clone(context)
    for (const key of ['Kids', 'Parent', 'P'].map(N)) copy.delete(key)
    if (whole) scriptsOnly(doc, copy)
    else for (const key of ['AA', 'A', 'DV'].map(N)) copy.delete(key)
    const boxes = boxesUnder(doc, from)
    if (boxes.some((box) => !keptBoxes.has(box)) && inherited(doc, from, 'FT') === N('Btn')) {
      // A row of round buttons can span pages: its list names every choice, and its value may be one on a page left out.
      const inView = boxes.filter((box) => keptBoxes.has(box))
      const states = new Set(inView.flatMap((box) => statesOf(doc, box)))
      const names = arrayAt(context, copy.get(N('Opt')))
      if (names) {
        // A button points at its name by number, so the others leave a blank behind.
        const left = names.asArray().map((entry, i) => (states.has(String(i)) ? entry : PDFString.of('')))
        copy.set(N('Opt'), context.obj(left))
      }
      const value = nameAt(context, copy.get(N('V')))
      if (value && !states.has(value)) copy.delete(N('V'))
    }
    return context.obj({ D: copy, P: parent })
  })

  const packed = context.obj({ F: context.obj(list) })
  for (const key of ['DR', 'DA', 'Q', 'NeedAppearances'].map(N)) {
    const value = form.get(key)
    if (value) packed.set(key, value)
  }
  if (gone.size) {
    after.push(() => {
      for (const page of pages) {
        const own = arrayAt(context, page.node.get(N('Annots')))
        if (!own) continue
        for (let i = own.size() - 1; i >= 0; i -= 1) {
          const note = dictAt(context, own.get(i))
          if (note && gone.has(note)) own.remove(i)
        }
      }
    })
  }
  return { packed, tidy: () => after.forEach((step) => step()) }
}

const readInfo = (doc: PDFDocument): Info => {
  const info = dictAt(doc.context, doc.context.trailerInfo.Info)
  const out: Info = {}
  if (!info) return out
  for (const key of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'CreationDate'] as const) {
    const text = textAt(doc.context, info.get(N(key)))?.trim()
    // pdf-lib signs a file that names no program with its own name.
    if (text && !(key === 'Creator' && text.startsWith('pdf-lib'))) out[key] = text
  }
  return out
}

/** How each page is numbered in a reader, such as "iv" or "A-3". Null when the file says nothing about it. */
function readLabels(doc: PDFDocument): Label[] | null {
  const { context } = doc
  const rules = new Map<number, PDFDict>()
  const waiting = [doc.catalog.get(N('PageLabels'))]
  const seen = new Set<PDFDict>()
  while (waiting.length) {
    const node = dictAt(context, waiting.pop())
    if (!node || seen.has(node)) continue
    seen.add(node)
    waiting.push(...(arrayAt(context, node.get(N('Kids')))?.asArray() ?? []))
    const list = arrayAt(context, node.get(N('Nums')))
    for (let i = 0; list && i + 1 < list.size(); i += 2) {
      const start = numberAt(context, list.get(i))
      const rule = dictAt(context, list.get(i + 1))
      if (start !== null && rule) rules.set(start, rule)
    }
  }
  if (!rules.size) return null
  let rule: PDFDict | undefined
  let number = 0
  return doc.getPageIndices().map((index) => {
    const next = rules.get(index)
    if (next) {
      rule = next
      number = numberAt(context, next.get(N('St'))) ?? 1
    } else number += 1
    if (!rule) return { style: 'D', prefix: '', number }
    return {
      style: nameAt(context, rule.get(N('S'))),
      prefix: textAt(context, rule.get(N('P'))) ?? '',
      number,
    }
  })
}

function writeLabels(out: PDFDocument, labels: Label[]): void {
  const nums = out.context.obj([]) as PDFArray
  labels.forEach((label, i) => {
    const before = labels[i - 1]
    const goesOn =
      before &&
      before.style === label.style &&
      before.prefix === label.prefix &&
      (label.style ? before.number + 1 === label.number : true)
    if (goesOn) return
    const rule = out.context.obj({})
    if (label.style) rule.set(N('S'), N(label.style))
    if (label.prefix) rule.set(N('P'), PDFHexString.fromText(label.prefix))
    if (label.style && label.number !== 1) rule.set(N('St'), PDFNumber.of(label.number))
    nums.push(PDFNumber.of(i))
    nums.push(rule)
  })
  out.catalog.set(N('PageLabels'), out.context.obj({ Nums: nums }))
}

/** Attached files as a flat list of name, file, name, file. */
function readFiles(doc: PDFDocument): PDFObject[] {
  const names = dictAt(doc.context, doc.catalog.get(N('Names')))
  const waiting = [names?.get(N('EmbeddedFiles'))]
  const seen = new Set<PDFDict>()
  const out: PDFObject[] = []
  while (waiting.length) {
    const node = dictAt(doc.context, waiting.pop())
    if (!node || seen.has(node)) continue
    seen.add(node)
    waiting.push(...(arrayAt(doc.context, node.get(N('Kids')))?.asArray() ?? []))
    const list = arrayAt(doc.context, node.get(N('Names')))?.asArray() ?? []
    for (let i = 0; i + 1 < list.length; i += 2) {
      if (textAt(doc.context, list[i]) !== null) out.push(list[i], list[i + 1])
    }
  }
  return out
}

const freeName = (name: string, taken: Set<string>): string => {
  let free = name
  for (let n = 2; taken.has(free); n += 1) free = `${name}_${n}`
  taken.add(free)
  return free
}

/** Two fonts of the reader's own with the same name and letters are one and the same. */
const sameFont = (out: PDFDocument, a: PDFObject | undefined, b: PDFObject | undefined): boolean => {
  const [one, two] = [dictAt(out.context, a), dictAt(out.context, b)]
  if (!one || !two) return false
  if (one === two) return true
  if (one.has(N('FontDescriptor')) || two.has(N('FontDescriptor'))) return false
  const base = one.get(N('BaseFont'))
  const plain = (font: PDFDict) => String(out.context.lookup(font.get(N('Encoding'))) ?? '')
  return base !== undefined && base === two.get(N('BaseFont')) && plain(one) === plain(two)
}

/**
 * A row of buttons can have a list of names, one for each button in order. The
 * buttons then call their look by their place in it, so when some are left out
 * or change places, the list and those numbers have to be made to match again.
 */
function renumber(out: PDFDocument, field: PDFDict, kids: PDFRef[]): void {
  const { context } = out
  const names = arrayAt(context, field.get(N('Opt')))
  if (!names || nameAt(context, field.get(N('FT'))) !== 'Btn') return
  const boxes = kids.flatMap((kid) => dictAt(context, kid) ?? [])
  const states = boxes.map((box) => statesOf(out, box)[0])
  if (states.some((state) => !names.asArray()[Number(state)])) return
  if (names.size() === states.length && states.every((state, i) => state === String(i))) return
  const next = new Map<string, string>()
  states.forEach((state, i) => next.has(state) || next.set(state, String(i)))
  const swap = (dict: PDFDict, key: string) => {
    const value = next.get(nameAt(context, dict.get(N(key))) ?? '')
    if (value) dict.set(N(key), N(value))
  }
  for (const box of boxes) {
    swap(box, 'AS')
    const looks = dictAt(context, box.get(N('AP')))!.clone(context)
    for (const [kind, value] of looks.entries()) {
      const list = context.lookup(value)
      if (!(list instanceof PDFDict)) continue
      const renamed = context.obj({})
      for (const [key, look] of list.entries()) renamed.set(N(next.get(key.decodeText()) ?? key.decodeText()), look)
      looks.set(kind, renamed)
    }
    box.set(N('AP'), looks)
  }
  swap(field, 'V')
  field.set(N('Opt'), context.obj(states.map((state) => names.get(Number(state)))))
}

function unpackForm(out: PDFDocument, parts: Part[]): void {
  const { context } = out
  // The form of a file that pages are added to stays as it is and grows.
  const old = dictAt(context, out.catalog.get(N('AcroForm')))
  const roots = arrayAt(context, old?.get(N('Fields'))) ?? (context.obj([]) as PDFArray)
  const resources = dictAt(context, old?.get(N('DR'))) ?? context.obj({})
  const taken = new Set(roots.asArray().flatMap((entry) => textAt(context, dictAt(context, entry)?.get(N('T'))) ?? []))
  let standard = old?.get(N('DA'))
  let redraw = false
  const shown = new Set(out.getPages())

  for (const part of parts) {
    const packed = dictAt(context, part.extras?.get(N('Form')))
    if (!packed) continue

    // Fonts the boxes are typed in. A name that is taken by another font gets a new one.
    const renamed = new Map<string, string>()
    const own = dictAt(context, packed.get(N('DR')))
    for (const [kind, value] of own?.entries() ?? []) {
      const list = dictAt(context, value)
      if (!list) {
        if (!resources.has(kind)) resources.set(kind, value)
        continue
      }
      let all = dictAt(context, resources.get(kind))
      if (!all) resources.set(kind, (all = context.obj({})))
      const used = new Set(all.keys().map((key) => key.decodeText()))
      for (const [key, entry] of list.entries()) {
        const name = key.decodeText()
        if (all.has(key) && sameFont(out, all.get(key), entry)) continue
        const free = freeName(name, used)
        if (free !== name && kind === N('Font')) renamed.set(name, free)
        all.set(N(free), entry)
      }
    }
    const retype = (dict: PDFDict) => {
      const look = context.lookup(dict.get(N('DA')))
      if (!renamed.size || !(look instanceof PDFString || look instanceof PDFHexString)) return
      const text = look.decodeText().replace(/\/([^\s/<>[\](){}%]+)/g, (all, name: string) => {
        const next = renamed.get(name)
        return next ? `/${next}` : all
      })
      dict.set(N('DA'), PDFString.of(text))
    }

    const fields = (arrayAt(context, packed.get(N('F')))?.asArray() ?? []).map((entry) => {
      const { D, P } = Object.fromEntries(
        (context.lookup(entry) as PDFDict).entries().map(([k, v]) => [k.decodeText(), v]),
      )
      return {
        dict: context.lookup(D) as PDFDict,
        ref: null as PDFRef | null,
        parent: numberAt(context, P) ?? -1,
        kids: [] as PDFRef[],
      }
    })
    const refOf = (index: number): PDFRef => (fields[index].ref ??= context.register(fields[index].dict))
    const names = new Map<string, string>()
    const base = { DA: context.lookup(packed.get(N('DA'))), Q: context.lookup(packed.get(N('Q'))) }
    const addRoot = (dict: PDFDict, ref: PDFRef) => {
      const name = textAt(context, dict.get(N('T')))
      if (name !== null) {
        // Fields with one name are one field to a reader, so typing in one file's box would fill the other's.
        let free = names.get(name)
        if (!free) names.set(name, (free = freeName(name, taken)))
        if (free !== name) dict.set(N('T'), PDFHexString.fromText(free))
      }
      for (const key of ['DA', 'Q'] as const) {
        const value = base[key]
        if (value && !dict.has(N(key))) {
          dict.set(N(key), value)
          if (key === 'DA') retype(dict)
        }
      }
      roots.push(ref)
    }
    const hang = (parent: number, ref: PDFRef, dict: PDFDict) => {
      if (parent < 0 || !fields[parent]) return addRoot(dict, ref)
      dict.set(N('Parent'), refOf(parent))
      fields[parent].kids.push(ref)
    }
    fields.forEach(({ dict }) => retype(dict))

    // A page that is in the file twice shows the same field in two places.
    const met = new Map<PDFDict, { tag: number[]; place: { list: PDFArray; at: number } }>()
    const wholes = new Map<number, { dict: PDFDict; ref: PDFRef; field?: { ref: PDFRef; kids: PDFArray } }>()
    for (const page of part.pages) {
      if (!shown.has(page)) continue
      const list = arrayAt(context, page.node.get(N('Annots')))
      for (let i = 0; list && i < list.size(); i += 1) {
        const entry = list.get(i)
        let box = dictAt(context, entry)
        if (!box) continue
        const again = met.get(box)
        const tag = again?.tag ?? numbersAt(context, box.get(TAG))
        if (!tag) continue
        let ref = entry instanceof PDFRef ? entry : null
        if (again) {
          box = box.clone(context)
          for (const key of ['Parent', 'Kids'].map(N)) box.delete(key)
          ref = null
        }
        if (!ref) list.set(i, (ref = context.register(box)))
        box.delete(TAG)
        box.set(N('P'), page.ref)
        if (!again) {
          met.set(box, { tag, place: { list, at: i } })
          retype(box)
        }
        const [kind, parent, id] = tag
        if (kind === OWNER) {
          if (!fields[parent]) continue
          box.set(N('Parent'), refOf(parent))
          fields[parent].kids.push(ref)
          continue
        }
        const known = wholes.get(id)
        if (!known) {
          wholes.set(id, { dict: box, ref })
          hang(parent, ref, box)
          continue
        }
        if (!known.field) {
          // Field and box were one object. Two boxes need a field above them, which takes the old place.
          const boxOne = known.dict.clone(context)
          const oneRef = context.register(boxOne)
          const kids = context.obj([oneRef]) as PDFArray
          const first = met.get(known.dict)!.place
          first.list.set(first.at, oneRef)
          for (const key of FIELD_KEYS) boxOne.delete(key)
          boxOne.set(N('Parent'), known.ref)
          for (const key of known.dict.keys()) {
            if (!FIELD_KEYS.includes(key) && key !== N('Parent') && key !== N('AA')) known.dict.delete(key)
          }
          known.dict.set(N('Kids'), kids)
          known.field = { ref: known.ref, kids }
        }
        for (const key of FIELD_KEYS) box.delete(key)
        box.set(N('Parent'), known.field.ref)
        known.field.kids.push(ref)
      }
    }

    // From the ends to the roots, so that a branch without any box left is not hung up.
    const used = fields.map(({ kids }) => kids.length > 0)
    fields.forEach((field, index) => {
      if (!used[index]) return
      for (let at = field.parent, depth = 0; at >= 0 && fields[at] && depth < 32; at = fields[at].parent, depth += 1) {
        used[at] = true
      }
    })
    fields.forEach((field, index) => {
      if (used[index]) hang(field.parent, refOf(index), field.dict)
    })
    fields.forEach(({ dict, kids }, index) => {
      if (!used[index]) return
      renumber(out, dict, kids)
      dict.set(N('Kids'), context.obj(kids))
    })
    standard ??= packed.get(N('DA'))
    if (context.lookup(packed.get(N('NeedAppearances'))) === PDFBool.True) redraw = true
  }

  if (!roots.size()) return
  const form = old ?? context.obj({})
  form.set(N('Fields'), roots)
  form.set(N('DR'), resources)
  if (standard) form.set(N('DA'), standard)
  if (redraw) form.set(N('NeedAppearances'), PDFBool.True)
  if (!old) out.catalog.set(N('AcroForm'), context.register(form))
}

/** Layers, such as a hidden "Draft" mark. Without their list, readers show every one of them. */
function unpackLayers(out: PDFDocument, parts: Part[]): void {
  const { context } = out
  const lists = parts.flatMap((part) => dictAt(context, part.extras?.get(N('Layers'))) ?? [])
  if (!lists.length) return
  const old = dictAt(context, out.catalog.get(N('OCProperties')))
  if (old) lists.unshift(old)
  if (lists.length === 1) {
    out.catalog.set(N('OCProperties'), lists[0])
    return
  }
  const groups = context.obj([]) as PDFArray
  const setting = context.obj({ Name: PDFString.of('Layers') })
  const add = (target: PDFArray, from: PDFDict | null, key: string) =>
    arrayAt(context, from?.get(N(key)))
      ?.asArray()
      .forEach((entry) => target.push(entry))
  const [on, off, order] = [0, 1, 2].map(() => context.obj([]) as PDFArray)
  for (const list of lists) {
    const own = dictAt(context, list.get(N('D')))
    add(groups, list, 'OCGs')
    if (own && nameAt(context, own.get(N('BaseState'))) === 'OFF') {
      // Hidden unless listed. In the joined list everything is shown unless listed.
      const seen = new Set(arrayAt(context, own.get(N('ON')))?.asArray())
      for (const group of arrayAt(context, list.get(N('OCGs')))?.asArray() ?? []) if (!seen.has(group)) off.push(group)
    }
    add(on, own, 'ON')
    add(off, own, 'OFF')
    add(order, own, 'Order')
  }
  for (const [key, value] of [
    ['ON', on],
    ['OFF', off],
    ['Order', order],
  ] as const)
    if (value.size()) setting.set(N(key), value)
  out.catalog.set(N('OCProperties'), context.obj({ OCGs: groups, D: setting }))
}

function unpackFiles(out: PDFDocument, parts: Part[]): void {
  const { context } = out
  const found: { name: string; file: PDFObject }[] = []
  const taken = new Set<string>()
  for (const part of parts) {
    const list = arrayAt(context, part.extras?.get(N('Files')))?.asArray() ?? []
    for (let i = 0; i + 1 < list.length; i += 2) {
      found.push({ name: freeName(textAt(context, list[i]) ?? 'file', taken), file: list[i + 1] })
    }
  }
  if (!found.length) return
  // Readers look a name up by halving the list, so it has to be in order.
  const keys = found.map(({ name, file }) => ({ key: PDFHexString.fromText(name), file }))
  keys.sort((a, b) => (a.key.asString() < b.key.asString() ? -1 : 1))
  const names = context.obj(keys.flatMap(({ key, file }) => [key, file]))
  const all = dictAt(context, out.catalog.get(N('Names'))) ?? context.obj({})
  all.set(N('EmbeddedFiles'), context.obj({ Names: names }))
  out.catalog.set(N('Names'), all)
}

function writeInfo(out: PDFDocument, parts: Part[]): void {
  const target = dictAt(out.context, out.context.trailerInfo.Info)
  if (!target) return
  // The first file is the one the others are joined to. What it does not say, a later one may.
  const all: Info = Object.assign({}, ...parts.map(({ info }) => info).reverse())
  for (const [key, text] of Object.entries(all)) target.set(N(key), PDFHexString.fromText(text))
}

/** `joining` is for adding pages to a file that has its own title, bookmarks and form. They stay, and what comes is added. */
export function carryInto(out: PDFDocument, joining = false): Carry {
  const parts: Part[] = []
  const notes: CarryNotes = { signatures: 0, xfa: false }

  const copy: Carry['copy'] = async (src, indices, { heading, silent, about = true } = {}) => {
    if (!indices.length) return []
    const { context } = src
    const kept = new Set(indices)
    const whole = src.getPageIndices().every((index) => kept.has(index))
    const outline = keepBookmarks(readOutline(src), (page) => (silent?.has(page) ? null : page))
    const labels = readLabels(src)
    const info = about ? readInfo(src) : {}
    const files = about && whole ? readFiles(src) : []
    const layers = src.catalog.get(N('OCProperties'))

    // Threads of a magazine lead from page to page and would bring those pages along unseen.
    for (const page of src.getPages()) page.node.delete(N('B'))
    loosenPageLinks(src)
    const form = packForm(src, kept, notes)
    isolatePages(src, kept)
    form?.tidy()

    const luggage = context.obj({})
    if (form) luggage.set(N('Form'), form.packed)
    if (layers) luggage.set(N('Layers'), layers)
    if (files.length) luggage.set(N('Files'), context.obj(files))
    const carrier = src.getPages()[indices[0]].node
    carrier.set(LUGGAGE, luggage)
    const pages = await out.copyPages(src, indices)
    carrier.delete(LUGGAGE)
    const extras = dictAt(out.context, pages[0].node.get(LUGGAGE))
    for (const page of pages) {
      page.node.delete(LUGGAGE)
      ownAnnotations(page)
    }
    parts.push({ pages, indices, outline, heading, labels, info, extras })
    return pages
  }

  const finish: Carry['finish'] = (pageFor) => {
    const order = new Map(out.getPages().map((page, index) => [page, index]))
    const newPage = (part: Part, number: number): PDFPage | undefined => {
      const page =
        pageFor?.(number) ?? part.pages.find((candidate, i) => part.indices[i] === number && order.has(candidate))
      return page && order.has(page) ? page : undefined
    }
    const outline = joining ? readOutline(out) : []
    for (const part of parts) {
      const found = new Map<number, PDFPage | undefined>()
      const target = (number: number) => {
        if (!found.has(number)) found.set(number, newPage(part, number))
        return found.get(number)
      }
      tieLinks(
        part.pages.filter((page) => order.has(page)),
        target,
      )
      const own = keepBookmarks(part.outline, (number) => {
        const page = target(number)
        return page && order.get(page)
      })
      if (part.heading === undefined) outline.push(...own)
      else {
        const first = part.pages.map((page) => order.get(page)).find((index) => index !== undefined)
        if (first !== undefined) outline.push({ title: part.heading, page: first, open: false, children: own })
      }
    }
    writeOutline(out, outline)
    unpackForm(out, parts)
    unpackLayers(out, parts)
    if (joining) return
    unpackFiles(out, parts)
    writeInfo(out, parts)
    const [only] = parts
    if (parts.length === 1 && only.labels) {
      const byPage = new Map(only.pages.map((page, i) => [page, only.labels![only.indices[i]]]))
      writeLabels(
        out,
        out.getPages().map((page, index) => byPage.get(page) ?? { style: 'D', prefix: '', number: index + 1 }),
      )
    }
  }

  return { notes, copy, finish }
}
