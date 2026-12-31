/** Draws craft charts and paint by numbers sheets, for the screen, a PNG and a printed PDF. */
import { parseHex, relativeLuminance } from './contrast'
import { chartPages, countCells, EMPTY, symbolOf, type Chart } from './craftPattern'
import { blobBytes, encodeCanvas, nextFrame } from './imagePixels'
import type { PaintPlan } from './paintNumbers'
import { loadPdfLib } from './pdfLib'

export type GridCraft = 'beads' | 'stitch' | 'brick' | 'pixel'

/** How many squares lie between two bold lines. */
export const BOLD: Record<GridCraft, number> = { beads: 10, stitch: 10, brick: 8, pixel: 10 }

const inkOn = (hex: string) => (relativeLuminance(parseHex(hex) ?? { r: 255, g: 255, b: 255 }) < 0.3 ? '#fff' : '#111')

export type ChartLook = {
  craft: GridCraft
  /** Side of a square in pixels. */
  cell: number
  /** As it will look when made, or as a chart to work from. */
  as: 'made' | 'chart'
  /** A chart can be in colour, or with signs only for a printer without colour. */
  colour?: boolean
  signs?: boolean
  /** The squares to draw. Left out: all of them. */
  part?: { col: number; row: number; cols: number; rows: number }
}

function drawMade(ctx: CanvasRenderingContext2D, craft: GridCraft, x: number, y: number, c: number, hex: string) {
  ctx.fillStyle = hex
  if (craft === 'pixel' || c < 5) {
    ctx.fillRect(x, y, c, c)
    return
  }
  const mid = [x + c / 2, y + c / 2] as const
  if (craft === 'beads') {
    ctx.beginPath()
    ctx.arc(...mid, c * 0.47, 0, Math.PI * 2)
    ctx.arc(...mid, c * 0.17, 0, Math.PI * 2, true)
    ctx.fill()
    return
  }
  if (craft === 'stitch') {
    ctx.strokeStyle = hex
    ctx.lineWidth = c * 0.3
    ctx.lineCap = 'round'
    const [a, b] = [c * 0.2, c * 0.8]
    ctx.beginPath()
    ctx.moveTo(x + a, y + b)
    ctx.lineTo(x + b, y + a)
    ctx.moveTo(x + a, y + a)
    ctx.lineTo(x + b, y + b)
    ctx.stroke()
    return
  }
  ctx.fillRect(x, y, c, c)
  ctx.strokeStyle = 'rgba(0,0,0,0.22)'
  ctx.lineWidth = Math.max(0.5, c * 0.04)
  ctx.strokeRect(x, y, c, c)
  ctx.beginPath()
  ctx.arc(...mid, c * 0.31, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'
  ctx.beginPath()
  ctx.arc(...mid, c * 0.27, Math.PI, Math.PI * 1.6)
  ctx.stroke()
}

/** Draws the squares with the first one at 0,0. */
export function drawChart(ctx: CanvasRenderingContext2D, chart: Chart, look: ChartLook): void {
  const { craft, cell: c, as } = look
  const part = look.part ?? { col: 0, row: 0, cols: chart.cols, rows: chart.rows }
  const inks = chart.colours.map(inkOn)
  const colour = look.colour ?? true
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `600 ${c * 0.62}px system-ui, sans-serif`
  for (let row = 0; row < part.rows; row += 1) {
    for (let col = 0; col < part.cols; col += 1) {
      const place = chart.cells[(part.row + row) * chart.cols + part.col + col]
      if (place === EMPTY) continue
      const [x, y] = [col * c, row * c]
      if (as === 'made') {
        drawMade(ctx, craft, x, y, c, chart.colours[place])
        continue
      }
      if (colour) {
        ctx.fillStyle = chart.colours[place]
        ctx.fillRect(x, y, c, c)
      }
      if (look.signs) {
        ctx.fillStyle = colour ? inks[place] : '#111'
        ctx.fillText(symbolOf(place), x + c / 2, y + c * 0.54)
      }
    }
  }
  if (as === 'chart') {
    for (const bold of [false, true]) {
      ctx.strokeStyle = bold ? '#1a1a1a' : 'rgba(110,110,110,0.55)'
      ctx.lineWidth = bold ? Math.max(1, c * 0.09) : Math.max(0.5, c * 0.03)
      ctx.beginPath()
      const every = BOLD[craft]
      const strong = (at: number, from: number, all: number) =>
        (from + at) % every === 0 || from + at === all || at === 0
      for (let col = 0; col <= part.cols; col += 1) {
        if (strong(col, part.col, chart.cols) !== bold) continue
        ctx.moveTo(col * c, 0)
        ctx.lineTo(col * c, part.rows * c)
      }
      for (let row = 0; row <= part.rows; row += 1) {
        if (strong(row, part.row, chart.rows) !== bold) continue
        ctx.moveTo(0, row * c)
        ctx.lineTo(part.cols * c, row * c)
      }
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** The column and row numbers along the top and the left, every so many squares. */
function drawNumbers(ctx: CanvasRenderingContext2D, chart: Chart, look: ChartLook, size: number): void {
  const part = look.part ?? { col: 0, row: 0, cols: chart.cols, rows: chart.rows }
  const every = BOLD[look.craft]
  ctx.save()
  ctx.fillStyle = '#333'
  ctx.font = `${size}px system-ui, sans-serif`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  for (let col = 1; col <= part.cols; col += 1)
    if ((part.col + col) % every === 0) ctx.fillText(String(part.col + col), (col - 0.5) * look.cell, -size * 0.8)
  ctx.textAlign = 'right'
  for (let row = 1; row <= part.rows; row += 1)
    if ((part.row + row) % every === 0) ctx.fillText(String(part.row + row), -size * 0.4, (row - 0.5) * look.cell)
  ctx.restore()
}

function sheet(width: number, height: number, background: string | null = '#fff') {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width)
  canvas.height = Math.round(height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  return { canvas, ctx }
}

/** The finished piece as a picture. Squares left empty are see-through. */
export function madePicture(chart: Chart, craft: GridCraft, cell: number): HTMLCanvasElement {
  const { canvas, ctx } = sheet(chart.cols * cell, chart.rows * cell, null)
  drawChart(ctx, chart, { craft, cell, as: 'made' })
  return canvas
}

export type LegendRow = { sign: string; hex: string | null; name: string; count: string }

const LEGEND_ROW = 1.9

function drawLegend(
  ctx: CanvasRenderingContext2D,
  rows: readonly LegendRow[],
  x: number,
  y: number,
  width: number,
  size: number,
  columns: number,
) {
  const each = Math.ceil(rows.length / columns)
  const wide = width / columns
  ctx.save()
  ctx.textBaseline = 'middle'
  rows.forEach((row, i) => {
    const left = x + Math.floor(i / each) * wide
    const top = y + (i % each) * size * LEGEND_ROW
    const box = size * 1.5
    if (row.hex) {
      ctx.fillStyle = row.hex
      ctx.fillRect(left, top, box, box)
    }
    ctx.strokeStyle = '#555'
    ctx.lineWidth = Math.max(1, size * 0.05)
    ctx.strokeRect(left, top, box, box)
    ctx.textAlign = 'center'
    ctx.font = `600 ${size}px system-ui, sans-serif`
    ctx.fillStyle = row.hex ? inkOn(row.hex) : '#111'
    ctx.fillText(row.sign, left + box / 2, top + box * 0.54)
    ctx.fillStyle = '#111'
    ctx.textAlign = 'right'
    ctx.font = `${size}px system-ui, sans-serif`
    const end = left + wide - size * 1.2
    ctx.fillText(row.count, end, top + box / 2)
    const free = end - ctx.measureText(row.count).width - size - (left + box + size * 0.6)
    ctx.textAlign = 'left'
    let name = row.name
    while (name.length > 1 && ctx.measureText(name).width > free) name = `${name.slice(0, -2).trimEnd()}…`
    ctx.fillText(name, left + box + size * 0.6, top + box / 2)
  })
  ctx.restore()
  return each * size * LEGEND_ROW
}

/** The list of a chart's colours, without those that no square uses. */
export function legendOf(chart: Chart, nameOf: (hex: string) => string, count: (n: number) => string): LegendRow[] {
  const uses = countCells(chart)
  return chart.colours
    .map((hex, i) => ({ sign: symbolOf(i), hex, name: nameOf(hex), uses: uses[i] }))
    .filter((row) => row.uses)
    .map(({ uses: n, ...row }) => ({ ...row, count: count(n) }))
}

/** The whole chart with numbers along its edges and the list of colours under it. */
export function chartPicture(chart: Chart, craft: GridCraft, cell: number, legend: readonly LegendRow[]) {
  const text = Math.max(12, cell * 0.7)
  const margin = text * 2.6
  const size = Math.max(16, cell * 0.8)
  const width = Math.max(chart.cols * cell + margin * 1.5, size * 18)
  const columns = Math.max(1, Math.floor(width / (size * 16)))
  const tall = Math.ceil(legend.length / columns) * size * LEGEND_ROW
  const { canvas, ctx } = sheet(width, chart.rows * cell + margin * 2 + tall + margin)
  const look: ChartLook = { craft, cell, as: 'chart', signs: true }
  ctx.save()
  ctx.translate(margin, margin)
  drawChart(ctx, chart, look)
  drawNumbers(ctx, chart, look, text)
  ctx.restore()
  drawLegend(ctx, legend, margin, chart.rows * cell + margin * 2, width - margin * 1.5, size, columns)
  return canvas
}

/** The outlines and numbers to paint, `scale` pixels for each pixel of the plan. */
export function paintSheet(plan: PaintPlan, scale: number, coloured = false): HTMLCanvasElement {
  const { width, height, labels, colours } = plan
  const { canvas, ctx } = sheet(width * scale, height * scale)
  const pixels = ctx.createImageData(width, height)
  const rgb = colours.map((hex) => parseHex(hex) ?? { r: 255, g: 255, b: 255 })
  for (let i = 0; i < labels.length; i += 1) {
    const { r, g, b } = coloured ? rgb[labels[i]] : { r: 255, g: 255, b: 255 }
    pixels.data.set([r, g, b, 255], i * 4)
  }
  const small = sheet(width, height)
  small.ctx.putImageData(pixels, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(small.canvas, 0, 0, canvas.width, canvas.height)
  if (coloured) return canvas

  ctx.strokeStyle = '#8a8f98'
  ctx.lineWidth = Math.max(1, scale * 0.7)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x
      if (x + 1 < width && labels[at] !== labels[at + 1]) {
        ctx.moveTo((x + 1) * scale, y * scale)
        ctx.lineTo((x + 1) * scale, (y + 1) * scale)
      }
      if (y + 1 < height && labels[at] !== labels[at + width]) {
        ctx.moveTo(x * scale, (y + 1) * scale)
        ctx.lineTo((x + 1) * scale, (y + 1) * scale)
      }
    }
  }
  ctx.stroke()
  ctx.strokeRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#3f444d'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const area of plan.areas) {
    const text = String(area.colour + 1)
    const size = Math.max(5.5, Math.min(13, (area.room * 1.7) / Math.max(1, text.length * 0.62)))
    ctx.font = `${size * scale}px system-ui, sans-serif`
    ctx.fillText(text, (area.x + 0.5) * scale, (area.y + 0.5) * scale)
  }
  return canvas
}

export type Paper = 'a4' | 'letter'
const PAPER: Record<Paper, [number, number]> = { a4: [210, 297], letter: [215.9, 279.4] }
/** Pixels for each millimetre of a printed page: about 200 dots an inch. */
const DOTS = 8
const EDGE = 10

export type PrintWords = {
  title: string
  /** Lines under the title: size, count, material. */
  facts: string[]
  page: (n: number, all: number) => string
  /** Which squares a page holds. */
  part: (cols: string, rows: string) => string
}

async function pdfOf(pages: (() => HTMLCanvasElement)[], paper: Paper, title: string, onPage?: (part: number) => void) {
  const { PDFDocument } = await loadPdfLib()
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  pdf.setCreator('BitKit')
  const [w, h] = PAPER[paper].map((mm) => (mm * 72) / 25.4)
  for (const [i, make] of pages.entries()) {
    const canvas = make()
    const image = await pdf.embedPng(await blobBytes(await encodeCanvas(canvas, 'image/png')))
    canvas.width = 0
    const turned = image.width > image.height
    const page = pdf.addPage(turned ? [h, w] : [w, h])
    page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() })
    onPage?.((i + 1) / pages.length)
    await nextFrame()
  }
  return new Blob([(await pdf.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
}

function paperSheet(paper: Paper, turned = false) {
  const [w, h] = PAPER[paper]
  const made = sheet((turned ? h : w) * DOTS, (turned ? w : h) * DOTS)
  // From here on everything is in millimetres.
  made.ctx.scale(DOTS, DOTS)
  return { ...made, width: turned ? h : w, height: turned ? w : h }
}

function heading(ctx: CanvasRenderingContext2D, words: PrintWords): number {
  ctx.fillStyle = '#111'
  ctx.textBaseline = 'top'
  ctx.font = '600 6px system-ui, sans-serif'
  ctx.fillText(words.title, EDGE, EDGE)
  ctx.font = '3.6px system-ui, sans-serif'
  words.facts.forEach((line, i) => ctx.fillText(line, EDGE, EDGE + 9 + i * 5))
  return EDGE + 12 + words.facts.length * 5
}

function footer(ctx: CanvasRenderingContext2D, width: number, height: number, left: string, right: string) {
  ctx.fillStyle = '#444'
  ctx.textBaseline = 'alphabetic'
  ctx.font = '3.2px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(left, EDGE, height - EDGE / 2)
  ctx.textAlign = 'right'
  ctx.fillText(right, width - EDGE, height - EDGE / 2)
  ctx.textAlign = 'left'
}

/** Draws a picture as large as fits, centred from side to side. */
function fitted(ctx: CanvasRenderingContext2D, picture: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
  const scale = Math.min(w / picture.width, h / picture.height)
  const [dw, dh] = [picture.width * scale, picture.height * scale]
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(picture, x + (w - dw) / 2, y, dw, dh)
}

/** How many squares of `mm` fit on a page, leaving room for the numbers. */
export function perPage(paper: Paper, mm: number, every: number) {
  const [w, h] = PAPER[paper]
  const whole = (room: number) => {
    const fits = Math.max(1, Math.floor(room / mm))
    // Pages end at a bold line where they can, so that they are easy to join up.
    return fits > every ? fits - (fits % every) : fits
  }
  return { across: whole(w - EDGE * 2 - 7), down: whole(h - EDGE * 2 - 10) }
}

export function chartPdf(
  chart: Chart,
  options: { craft: GridCraft; paper: Paper; mm: number; colour: boolean; legend: LegendRow[]; words: PrintWords },
  onPage?: (part: number) => void,
): Promise<Blob> {
  const { craft, paper, mm, colour, legend, words } = options
  const { across, down } = perPage(paper, mm, BOLD[craft])
  const parts = chartPages(chart.cols, chart.rows, across, down)
  const all = parts.length + 1
  const cover = () => {
    const { canvas, ctx, width, height } = paperSheet(paper)
    const top = heading(ctx, words)
    const columns = legend.length > 14 ? 2 : 1
    const size = 3.4
    const tall = Math.ceil(legend.length / columns) * size * LEGEND_ROW
    const room = height - top - tall - EDGE * 2 - 4
    const cell = Math.max(2, Math.min(16, Math.floor(1500 / Math.max(chart.cols, chart.rows))))
    fitted(ctx, madePicture(chart, craft, cell), EDGE, top, width - EDGE * 2, room)
    drawLegend(ctx, legend, EDGE, height - EDGE - 4 - tall, width - EDGE * 2, size, columns)
    footer(ctx, width, height, '', words.page(1, all))
    return canvas
  }
  const pages = parts.map((part, i) => () => {
    const { canvas, ctx, width, height } = paperSheet(paper)
    ctx.save()
    ctx.translate(EDGE + 7, EDGE + 5)
    const look: ChartLook = { craft, cell: mm, as: 'chart', colour, signs: true, part }
    drawChart(ctx, chart, look)
    drawNumbers(ctx, chart, look, 2.6)
    ctx.restore()
    const range = (from: number, count: number) => `${from + 1}–${from + count}`
    footer(
      ctx,
      width,
      height,
      words.part(range(part.col, part.cols), range(part.row, part.rows)),
      words.page(i + 2, all),
    )
    return canvas
  })
  return pdfOf([cover, ...pages], paper, words.title, onPage)
}

/** Page 1 is the sheet to paint, page 2 the finished picture and the paints. */
export function paintPdf(
  plan: PaintPlan,
  options: { paper: Paper; legend: LegendRow[]; words: PrintWords },
  onPage?: (part: number) => void,
): Promise<Blob> {
  const { paper, legend, words } = options
  const pages = [
    () => {
      const { canvas, ctx, width, height } = paperSheet(paper, plan.width > plan.height)
      const picture = paintSheet(plan, 2.5)
      fitted(ctx, picture, EDGE, EDGE, width - EDGE * 2, height - EDGE * 2 - 2)
      footer(ctx, width, height, words.title, words.page(1, 2))
      return canvas
    },
    () => {
      const { canvas, ctx, width, height } = paperSheet(paper)
      const top = heading(ctx, words)
      const columns = legend.length > 14 ? 2 : 1
      const tall = Math.ceil(legend.length / columns) * 3.4 * LEGEND_ROW
      fitted(ctx, paintSheet(plan, 2, true), EDGE, top, width - EDGE * 2, height - top - tall - EDGE * 2 - 4)
      drawLegend(ctx, legend, EDGE, height - EDGE - 4 - tall, width - EDGE * 2, 3.4, columns)
      footer(ctx, width, height, '', words.page(2, 2))
      return canvas
    },
  ]
  return pdfOf(pages, paper, words.title, onPage)
}
