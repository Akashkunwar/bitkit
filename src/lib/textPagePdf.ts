/** Plain text as an A4 PDF that looks like the sheet on the screen. Letters, resumes and agreements use it. */
import { openPaper } from './pdfPaper'

export type TextPageOptions = {
  title: string
  /** Every sign equally wide, for text whose columns are lined up with spaces. */
  columns?: boolean
  /** Sets the first line large, as on a resume. */
  heading?: boolean
}

const MARGIN = 20
const MM_PER_POINT = 25.4 / 72

export async function textPagePdf(text: string, { title, columns, heading }: TextPageOptions): Promise<Blob> {
  const paper = await openPaper({ title, texts: [text, title] })
  // The typewriter font has no letters beyond Latin; then the lines matter more than the columns.
  const family = columns && !paper.unicode ? 'courier' : 'helvetica'
  const size = columns ? 10 : 11
  const step = size * 1.5 * MM_PER_POINT
  let y = MARGIN + size * MM_PER_POINT
  let first = true
  for (const line of text.replace(/\r\n?/g, '\n').trimEnd().split('\n')) {
    const large = first && Boolean(heading) && line.trim() !== ''
    paper.setFont(large ? 'bold' : 'normal', family).setSize(large ? 18 : size)
    for (const part of line.trim() ? paper.split(line, paper.width - 2 * MARGIN) : ['']) {
      if (y > paper.height - MARGIN) {
        paper.addPage()
        y = MARGIN + size * MM_PER_POINT
      }
      paper.text(part, MARGIN, y)
      y += large ? step * 1.5 : step
    }
    if (line.trim()) first = false
  }
  return paper.finish()
}
