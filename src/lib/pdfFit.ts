/** Line breaks for text typed on a page, so that nothing is cut off at the edge. */
import { embedTextFont, wrapToWidth } from './pdfFonts'
import { loadPdfLib } from './pdfLib'

let ruler: CanvasRenderingContext2D | null = null

function widthOfTextAtSize(line: string, size: number): number {
  ruler ??= document.createElement('canvas').getContext('2d')
  if (!ruler) return 0
  ruler.font = `${size}px Helvetica, Arial, sans-serif`
  return ruler.measureText(line).width
}

/** The width of the longest line, near enough. */
export const widthNow = (text: string, size: number) =>
  Math.max(...text.split('\n').map((line) => widthOfTextAtSize(line, size)))

/** At once, with the letters of this device. They can be a little wider or narrower than those in the file. */
export const fitNow = (text: string, size: number, room: number) =>
  wrapToWidth({ widthOfTextAtSize }, text, size, room).join('\n')

/** With the letters that go into the file. Other scripts may have to load theirs first. */
export async function fitExactly(text: string, size: number, room: number): Promise<string> {
  const { PDFDocument } = await loadPdfLib()
  return wrapToWidth(await embedTextFont(await PDFDocument.create(), text), text, size, room).join('\n')
}
