/** Does the work: takes the cards as they stand and gives back finished files. */
import { uniqueName } from '../../lib/folder'
import { arrangeFile, joinPages, type Placed } from '../../lib/pdfArrange'
import type { CarryNotes } from '../../lib/pdfCarry'
import { splitBySize, splitInto, titleForFile } from '../../lib/pdfSplit'
import { A4, pictureToPdf, type PageSize } from '../../lib/picturePage'
import { baseOf, partName, shownSize, type Sheet, type Source } from './sheets'

export type Tools = {
  signal: AbortSignal
  progress: (done: number, total: number) => void
}

export type Made = {
  files: File[]
  /** What several files are packed into. */
  zipName: string
  notes: CarryNotes
  /** Files that could not be made, and why. */
  troubles: { name: string; err: unknown }[]
  /** Names of files that hold a single page larger than the size asked for. */
  over: string[]
  pages: number
}

const pdf = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'application/pdf' })

const place = ({ page, turn, crop }: Sheet): Placed => ({
  page,
  ...(turn ? { turn } : null),
  ...(crop ? { crop } : null),
})

const empty = (zipName: string): Made => ({
  files: [],
  zipName,
  notes: { signatures: 0, xfa: false },
  troubles: [],
  over: [],
  pages: 0,
})

export type PicturePaper = 'match' | 'a4' | 'own'

export async function mergeSheets(
  sheets: readonly Sheet[],
  sources: readonly Source[],
  { headings, paper }: { headings: boolean; paper: PicturePaper },
  { signal, progress }: Tools,
): Promise<Made> {
  const made = empty('')
  const used = sources.filter(({ id }) => sheets.some((sheet) => sheet.source === id))
  const byId = new Map(sources.map((source) => [source.id, source]))
  const joined: { bytes: Uint8Array; heading?: string }[] = []
  const firstPdf = sheets.find((sheet) => byId.get(sheet.source)?.kind === 'pdf')
  /** The paper of the PDF page before a picture, or of the first one after it. */
  const beside = (source: Source): PageSize => {
    let size = firstPdf ? shownSize(byId.get(firstPdf.source)!, firstPdf) : A4
    for (const sheet of sheets) {
      const from = byId.get(sheet.source)!
      if (from === source) break
      if (from.kind === 'pdf') size = shownSize(from, sheet)
    }
    return size
  }
  for (const [i, source] of used.entries()) {
    signal.throwIfAborted()
    progress(i, used.length * 2)
    const heading = headings ? baseOf(source.file) : undefined
    const page = paper === 'own' ? undefined : paper === 'a4' ? A4 : beside(source)
    const bytes = source.kind === 'pdf' ? source.bytes : await pictureToPdf(source.file, page)
    joined.push({ bytes, heading })
  }
  const at = new Map(used.map(({ id }, i) => [id, i]))
  const bytes = await joinPages(
    joined,
    sheets.map((sheet) => ({ ...place(sheet), file: at.get(sheet.source)! })),
    { notes: made.notes, progress: (done, total) => progress(total + done, total * 2) },
  )
  signal.throwIfAborted()
  const base = used[0] ? baseOf(used[0].file) : 'document'
  made.files.push(pdf(bytes, used.length > 1 ? `${base}-merged.pdf` : `${base}-new.pdf`))
  made.pages = sheets.length
  return made
}

export type Order = { source: Source; sheets: Sheet[] }

/** One new file for each file, with the cards given for it. */
export async function writeEach(
  orders: readonly Order[],
  nameOf: (order: Order) => string,
  zipName: string,
  { signal, progress }: Tools,
): Promise<Made> {
  const made = empty(zipName)
  const used = new Set<string>()
  for (const [i, order] of orders.entries()) {
    signal.throwIfAborted()
    progress(i, orders.length)
    // Lets the page draw how far it is.
    await new Promise((resolve) => setTimeout(resolve, 0))
    try {
      const bytes = await arrangeFile(order.source.bytes, order.sheets.map(place), made.notes)
      made.files.push(pdf(bytes, uniqueName(`${nameOf(order)}.pdf`, used)))
      made.pages += order.sheets.length
    } catch (err) {
      made.troubles.push({ name: order.source.file.name, err })
    }
  }
  signal.throwIfAborted()
  return made
}

export type Plan = {
  source: Source
  /** Pages in the order they go in, with the visitor's turns. */
  sheets: Sheet[]
  /** The pieces, or null when they depend on how large the pages are. */
  pieces: Piece[] | null
}
export type Piece = { title?: string; pages: number[] }

/** Names for the pieces, in the order they are written. */
export function pieceNames({ source, pieces }: Plan, used = new Set<string>()): string[] {
  const base = baseOf(source.file)
  const count = source.sizes.length
  const width = Math.max(2, String(pieces?.length ?? 0).length)
  return (pieces ?? []).map(({ title, pages }, i) => {
    // The number in front keeps chapters in order in a folder.
    const name = title === undefined ? '' : titleForFile(title) || partName(base, pages, count)
    return uniqueName(
      name ? `${String(i + 1).padStart(width, '0')} ${name}.pdf` : `${partName(base, pages, count)}.pdf`,
      used,
    )
  })
}

export async function splitSheets(
  plans: readonly Plan[],
  limit: number | null,
  { signal, progress }: Tools,
): Promise<Made> {
  const made = empty(plans.length === 1 ? `${baseOf(plans[0].source.file)}-split.zip` : 'split-pdfs.zip')
  const used = new Set<string>()
  for (const [i, plan] of plans.entries()) {
    signal.throwIfAborted()
    const { source, sheets, pieces } = plan
    const part = (done: number, total: number) => progress(i + done / Math.max(1, total), plans.length)
    part(0, 1)
    await new Promise((resolve) => setTimeout(resolve, 0))
    try {
      const byPage = new Map(sheets.map((sheet) => [sheet.page, sheet]))
      const placed = (pages: readonly number[]) => pages.map((page) => place(byPage.get(page)!))
      if (pieces) {
        const names = pieceNames(plan, used)
        const parts = await splitInto(
          source.bytes,
          pieces.map(({ pages }) => placed(pages)),
          { notes: made.notes, signal, progress: part },
        )
        parts.forEach(({ bytes, pages }, n) => {
          made.files.push(pdf(bytes, names[n]))
          made.pages += pages.length
        })
      } else {
        const parts = await splitBySize(source.bytes, sheets.map(place), limit!, {
          notes: made.notes,
          signal,
          progress: part,
        })
        for (const { bytes, pages, over } of parts) {
          const numbers = pages.map(({ page }) => page)
          const name = uniqueName(`${partName(baseOf(source.file), numbers, source.sizes.length)}.pdf`, used)
          made.files.push(pdf(bytes, name))
          made.pages += pages.length
          if (over) made.over.push(name)
        }
      }
    } catch (err) {
      if (signal.aborted) throw err
      made.troubles.push({ name: source.file.name, err })
    }
  }
  return made
}
