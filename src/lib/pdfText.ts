/**
 * PDF text layer → the shared block model.
 *
 * `pdfPageContent.ts` reads what is on a page and `pdfLayout.ts` works out what
 * belongs together. It is a good reconstruction of the words, never a
 * reconstruction of the exact look, and a scanned PDF has no text layer at all,
 * which `hasTextLayer` reports so a tool can offer OCR instead of an empty file.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { blocksToHtml, type DocBlock } from './docBlocks'
import { readPageContent, type PageContent } from './pdfPageContent'
import { layoutPages, pageTexts, type LayoutOptions } from './pdfLayout'

export type ExtractOptions = LayoutOptions & {
  /** Bold and italic words, links, pictures and tables drawn with lines as well. Takes longer. */
  rich?: boolean
}

export type PdfExtract = {
  blocks: DocBlock[]
  /** Plain text per page. */
  pages: string[]
  hasTextLayer: boolean
}

export async function extractPdfText(
  doc: PDFDocumentProxy,
  { rich, ...options }: ExtractOptions = {},
  onProgress?: (page: number, total: number) => void,
): Promise<PdfExtract> {
  const total = doc.numPages
  const contents: PageContent[] = []
  for (let n = 1; n <= total; n += 1) {
    contents.push(await readPageContent(doc, n, { rich }))
    onProgress?.(n, total)
  }
  const layout = layoutPages(contents, options)
  return {
    blocks: layout.blocks,
    pages: pageTexts(layout),
    hasTextLayer: contents.some(({ pieces, aside }) => pieces.length > 0 || aside.length > 0),
  }
}

export type HtmlExportOptions = {
  title: string
  /** Wrap each PDF page in its own <section>, split at the page-break blocks. */
  sections: boolean
}

function escapeText(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

const HTML_CSS = `body{margin:0;background:#fff;color:#1f2328;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:46rem;margin:0 auto;padding:2rem 1.25rem}
h1,h2,h3,h4{line-height:1.25;margin:1.6em 0 .5em}
p,ul,ol,table{margin:0 0 1em}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d0d7de;padding:.35em .6em;text-align:left;vertical-align:top}
pre{background:#f6f8fa;padding:.8em;overflow:auto}
section.page{padding-bottom:1.5rem;margin-bottom:1.5rem;border-bottom:1px solid #d0d7de}
section.page:last-child{border-bottom:0}
@media print{section.page{break-after:page;border:0}}`

/**
 * A clean standalone HTML file from the rebuilt blocks: semantic headings,
 * paragraphs, lists, and tables, with a little inline CSS and nothing remote.
 */
export function blocksToStandaloneHtml(blocks: DocBlock[], opts: HtmlExportOptions): string {
  let body: string
  if (opts.sections) {
    const parts: DocBlock[][] = [[]]
    for (const block of blocks) {
      if (block.kind === 'break') parts.push([])
      else parts[parts.length - 1].push(block)
    }
    body = parts
      .map((part, i) => `<section class="page" aria-label="Page ${i + 1}">\n${blocksToHtml(part)}\n</section>`)
      .join('\n')
  } else {
    body = blocksToHtml(blocks)
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(opts.title)}</title>
<style>
${HTML_CSS}
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`
}
