import { inspectPdfBytes } from '../lib/pdfInspect'
import { isEncrypted, LockError, removePdfPassword } from '../lib/pdfLock'
import { extractPages, mergePdfs, parsePageRange, pdfPageCount } from '../lib/pdfPages'
import { deletePages, rotatePages } from '../lib/stamp'
import type { Say } from './io'

/**
 * The file, ready to be worked on. A locked one is opened with the password:
 * the page tools would otherwise copy scrambled pages without a word.
 */
export async function openPdf(
  bytes: Uint8Array,
  name: string,
  password: string | undefined,
  L: Say,
): Promise<Uint8Array> {
  let locked: boolean
  try {
    locked = await isEncrypted(bytes)
  } catch {
    throw new Error(L(`${name} is not a PDF, or it is damaged.`, `${name} PDF नहीं है, या ख़राब है।`))
  }
  if (!locked) return bytes
  try {
    return await removePdfPassword(bytes, password ?? '')
  } catch (error) {
    if (!(error instanceof LockError) || error.kind === 'other') throw error
    throw new Error(
      password === undefined
        ? L(`${name} is locked. Add --password.`, `${name} लॉक है। --password जोड़ें।`)
        : L(`That password does not open ${name}.`, `इस पासवर्ड से ${name} नहीं खुलती।`),
    )
  }
}

/** Page numbers counted from 0. */
async function chosen(bytes: Uint8Array, range: string, L: Say): Promise<{ picked: number[]; count: number }> {
  const count = await pdfPageCount(bytes)
  try {
    const picked = parsePageRange(range, count)
    if (picked.length) return { picked, count }
  } catch {
    /* Said below, in the reader's language. */
  }
  throw new Error(
    L(
      `Could not use the pages “${range}”. Write them like 1-3,5. This file has ${count}.`,
      `“${range}” पेज नहीं समझे गए। ऐसे लिखें: 1-3,5। इस फ़ाइल में ${count} पेज हैं।`,
    ),
  )
}

export const merge = mergePdfs

export async function keep(bytes: Uint8Array, range: string, L: Say): Promise<Uint8Array> {
  return extractPages(bytes, (await chosen(bytes, range, L)).picked)
}

export async function remove(bytes: Uint8Array, range: string, L: Say): Promise<Uint8Array> {
  const { picked, count } = await chosen(bytes, range, L)
  if (new Set(picked).size === count) throw new Error(L('That would remove every page.', 'इससे सारे पेज हट जाएँगे।'))
  return deletePages(bytes, range)
}

export async function rotate(bytes: Uint8Array, range: string | undefined, turns: number, L: Say): Promise<Uint8Array> {
  if (range !== undefined) await chosen(bytes, range, L)
  return rotatePages(bytes, range ?? '', turns)
}

export type Part = { from: number; to: number; bytes: Uint8Array }

export async function* split(bytes: Uint8Array, every: number): AsyncGenerator<Part> {
  const count = await pdfPageCount(bytes)
  for (let start = 0; start < count; start += every) {
    const pages = Array.from({ length: Math.min(every, count - start) }, (_, i) => start + i)
    yield { from: start + 1, to: start + pages.length, bytes: await extractPages(bytes, pages) }
  }
}

export async function info(bytes: Uint8Array, locked: boolean, fileSize: number) {
  const report = await inspectPdfBytes(bytes)
  return {
    pages: report.pageCount,
    bytes: fileSize,
    version: report.catalogVersion ?? report.version,
    locked,
    sizes: report.pageSizes.map((size) => ({
      name: size.name,
      width_mm: Math.round(size.widthMm * 10) / 10,
      height_mm: Math.round(size.heightMm * 10) / 10,
      pages: size.pages.length,
    })),
    info: report.info,
    images: report.images.filter((image) => !image.mask).length,
    fonts: report.fonts.length,
    attachments: report.attachments.map((file) => file.name),
  }
}
