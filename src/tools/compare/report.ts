/** The result as a PDF to keep or to pass on: a summary, the changed words, then the changed pages. */
import { openPaper } from '../../lib/pdfPaper'
import type { Comparison, Picture } from './run'
import { changePlace, differs, pageHeading, pageSummary, wordSummary } from './words'

type L = (en: string, hi: string) => string

const MARGIN = 16
const LINE = 5
const GAP = 4
/** Every page more makes the file larger, and nobody reads that many. */
export const MOST_PICTURES = 100
export const MOST_CHANGES = 500
/** A chapter that was added does not need to be printed out in full. */
const MOST_WORDS = 120

async function jpeg({ blob, width, height }: Picture): Promise<string> {
  const image = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(image, 0, 0)
  image.close()
  return canvas.toDataURL('image/jpeg', 0.8)
}

const short = (words: string[]) =>
  words.length > MOST_WORDS ? `${words.slice(0, MOST_WORDS).join(' ')} …` : words.join(' ')

export async function compareReport(result: Comparison, names: { a: string; b: string }, L: L): Promise<Blob> {
  const title = L('PDF comparison', 'PDF तुलना')
  const changes = result.words.changes.slice(0, MOST_CHANGES).map((change) => ({
    place: changePlace(change, L),
    lines: change.parts
      .filter(({ type }) => type !== 'equal')
      .map(({ type, words }) => ({
        label: type === 'add' ? L('Added', 'जोड़ा') : L('Removed', 'हटाया'),
        text: short(words),
      })),
  }))
  const pages = result.pages.filter(differs)
  const shown = pages.slice(0, MOST_PICTURES)
  const heads = shown.map((page) => pageHeading(page, L))
  const captions = [L('Original', 'मूल'), L('Revised', 'बदली हुई'), L('Changes', 'बदलाव')]
  const moreChanges = result.words.changes.length - changes.length
  const facts = [
    `${captions[0]}: ${names.a}`,
    `${captions[1]}: ${names.b}`,
    pageSummary(result, L),
    result.hasText.a && result.hasText.b
      ? wordSummary(result, L)
      : L(
          'The words could not be compared, as a file holds none.',
          'शब्द नहीं मिलाए जा सके, क्योंकि एक फ़ाइल में शब्द नहीं हैं।',
        ),
    ...result.pages
      .filter(({ unsure }) => unsure)
      .map((page) =>
        L(
          `A picture on page ${page.a ?? page.b} could not be read, so changes there may be missing.`,
          `पेज ${page.a ?? page.b} की एक तस्वीर पढ़ी नहीं जा सकी, इसलिए वहाँ के बदलाव छूट सकते हैं।`,
        ),
      ),
  ]
  const rest = [
    moreChanges > 0 ? L(`${moreChanges} more changes are not listed.`, `${moreChanges} और बदलाव यहाँ नहीं हैं।`) : '',
    pages.length > shown.length
      ? L(
          `${pages.length - shown.length} more changed pages are not shown.`,
          `${pages.length - shown.length} और बदले पेज यहाँ नहीं हैं।`,
        )
      : '',
  ]
  const headings = [L('Changed words', 'बदले हुए शब्द'), L('Changed pages', 'बदले हुए पेज')]
  const paper = await openPaper({
    title,
    texts: [
      title,
      ...facts,
      ...rest,
      ...heads,
      ...captions,
      ...headings,
      ...changes.flatMap(({ place, lines }) => [place, ...lines.flatMap(({ label, text }) => [label, text])]),
    ],
  })
  const width = paper.width - 2 * MARGIN
  let y = MARGIN + 6
  const room = (needed: number) => {
    if (y + needed <= paper.height - MARGIN) return
    paper.addPage()
    y = MARGIN + LINE
  }
  const write = (text: string, x = MARGIN) => {
    for (const line of paper.split(text, width - (x - MARGIN))) {
      room(0)
      paper.text(line, x, y)
      y += LINE
    }
  }
  /** `next` is the height of what must not be parted from it. */
  const heading = (text: string, next = 2 * LINE) => {
    y += LINE
    room(LINE + next)
    paper.setFont('bold').setSize(13)
    write(text)
    y += 1
  }

  paper.setFont('bold').setSize(18).text(title, MARGIN, y)
  y += 9
  paper.setFont('normal').setSize(10)
  facts.forEach((fact) => write(fact))

  if (changes.length) {
    heading(headings[0])
    for (const { place, lines } of changes) {
      room(3 * LINE)
      paper.setFont('bold').setSize(10)
      write(place)
      paper.setFont('normal')
      for (const { label, text } of lines) write(`${label}: ${text}`, MARGIN + 4)
      y += 1.5
    }
    if (rest[0]) write(rest[0])
  }

  if (shown.length) {
    const column = (width - 2 * GAP) / 3
    const tallOf = ({ width: w, height: h }: Picture) => Math.min(110, (column * h) / w)
    const [first] = shown
    heading(headings[1], tallOf((first.left ?? first.right)!) + 4 * LINE)
    for (const [at, page] of shown.entries()) {
      const pictures = [page.left, page.right, page.marked]
      const shape = pictures.find((one) => one)!
      const tall = tallOf(shape)
      room(tall + 3 * LINE)
      paper.setFont('bold').setSize(10)
      write(heads[at])
      paper.setFont('normal').setSize(8)
      for (const [i, one] of pictures.entries()) {
        if (!one) continue
        const read = await paper.readPicture(await jpeg(one))
        const x = MARGIN + i * (column + GAP)
        const wide = (tall * one.width) / one.height
        paper.text(captions[i], x, y)
        if (read) paper.picture(read, x, y + 1.5, Math.min(column, wide), tall)
        paper.setRule(180).box(x, y + 1.5, Math.min(column, wide), tall)
      }
      y += tall + 2 * LINE
    }
    paper.setSize(10)
    if (rest[1]) write(rest[1])
  }
  return paper.finish()
}
