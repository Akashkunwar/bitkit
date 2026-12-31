/**
 * Where the site keeps the files pdf.js fetches while it reads a document.
 *
 * pdf.js ships its picture decoders (JPEG 2000, JBIG2 and fax scans), its
 * character maps (Chinese, Japanese and Korean) and its stand-in fonts as
 * separate files, and draws nothing where one is missing. The build copies
 * them here (scripts/pdfjs-assets.ts) and the runtime asks for them here
 * (pdfjsRuntime.ts), so the two cannot drift apart.
 *
 * The version is in the path because everything under /assets is cached for
 * good: a new pdf.js must never be handed the old decoder.
 */
export function pdfAssetDir(version: string): string {
  return `assets/pdfjs-${version}/`
}

/** The option pdf.js reads each folder's address from, and the folder's name in its package. */
export const PDF_ASSET_FOLDERS = {
  cMapUrl: 'cmaps/',
  standardFontDataUrl: 'standard_fonts/',
  wasmUrl: 'wasm/',
} as const

export type PdfAssetKind = keyof typeof PDF_ASSET_FOLDERS
