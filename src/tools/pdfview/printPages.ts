/** Prints the pages of a PDF and nothing of the site round them. */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { renderPageImage } from '../../lib/pdfRaster'

/** Sharp for text. Long files get by with less, or a phone runs out of memory. */
const dpiFor = (pages: number) => (pages <= 40 ? 200 : 144)

export async function printPages(
  doc: PDFDocumentProxy,
  pages: readonly number[],
  { signal, progress }: { signal: AbortSignal; progress: (done: number) => void },
): Promise<void> {
  const sheets = document.createElement('div')
  sheets.className = 'pvw-print'
  const rules: string[] = []
  const urls: string[] = []
  const sizes = new Map<string, string>()
  const clean = () => {
    sheets.remove()
    style.remove()
    for (const url of urls) URL.revokeObjectURL(url)
  }
  const style = document.createElement('style')
  try {
    for (const [done, number] of pages.entries()) {
      progress(done)
      const page = await doc.getPage(number)
      const { width, height } = page.getViewport({ scale: 1 })
      const size = `${width.toFixed(1)}pt ${height.toFixed(1)}pt`
      let name = sizes.get(size)
      if (!name) {
        name = `sheet${sizes.size + 1}`
        sizes.set(size, name)
        // Browsers without named pages use the first size for all.
        if (sizes.size === 1) rules.push(`@page { size: ${size}; margin: 0 }`)
        rules.push(
          `@page ${name} { size: ${size}; margin: 0 }`, // A hair less than the paper: a page that fills it to the last dot pushes out an empty one.
          `.pvw-print .${name} { page: ${name}; width: ${width.toFixed(1)}pt; height: ${(height - 1).toFixed(1)}pt }`,
        )
      }
      const blob = await renderPageImage(doc, number, { format: 'jpeg', dpi: dpiFor(pages.length), quality: 0.92 })
      if (signal.aborted) return clean()
      const url = URL.createObjectURL(blob)
      urls.push(url)
      const img = document.createElement('img')
      img.className = name
      img.alt = ''
      img.src = url
      sheets.append(img)
    }
    style.textContent = `@media print { ${rules.join(' ')} }`
    document.head.append(style)
    document.body.append(sheets)
    await Promise.all([...sheets.querySelectorAll('img')].map((img) => img.decode().catch(() => undefined)))
    if (signal.aborted) return clean()
  } catch (err) {
    clean()
    throw err
  }
  window.addEventListener('afterprint', clean, { once: true })
  window.print()
}
