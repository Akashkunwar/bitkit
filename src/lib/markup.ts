/** Screenshot marks: solid cover-ups, blur, pixelation, arrows, boxes, numbered callouts, and text. */

export type Mark =
  | { id: string; kind: 'arrow' | 'box' | 'highlight'; x: number; y: number; w: number; h: number; color: string }
  | { id: string; kind: 'redact' | 'blur' | 'pixel'; x: number; y: number; w: number; h: number }
  | { id: string; kind: 'number'; x: number; y: number; n: number; color: string }
  | { id: string; kind: 'text'; x: number; y: number; text: string; color: string }

type Rect = { x: number; y: number; w: number; h: number }

export function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  }
}

/** Whole pixels, rounded outwards so no half-covered edge is left, and never past the picture. */
export function coverRect(area: Rect, width: number, height: number): Rect | null {
  const x = Math.max(0, Math.floor(area.x))
  const y = Math.max(0, Math.floor(area.y))
  const right = Math.min(width, Math.ceil(area.x + area.w))
  const bottom = Math.min(height, Math.ceil(area.y + area.h))
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null
}

/**
 * How many averaged cells a blurred or pixelated area is reduced to.
 *
 * Everything inside a cell becomes one colour, so a cell has to be about as big as a letter for text to be lost. The
 * size of the picture stands in for the size of its text. The shorter side is cut in two at most, however large the
 * letters are: with three, one big digit filling the box could still be made out.
 */
export function coverGrid(w: number, h: number, width: number, height: number): { cols: number; rows: number } {
  const cell = Math.max(12, Math.max(width, height) / 50, Math.min(w, h) / 2)
  return { cols: Math.max(1, Math.round(w / cell)), rows: Math.max(1, Math.round(h / cell)) }
}

/** Averages every cell. Colours are weighted by alpha, so clear pixels do not darken the result. */
function averageCells(data: Uint8ClampedArray, w: number, h: number, cols: number, rows: number): Float32Array {
  const cells = new Float32Array(cols * rows * 4)
  for (let row = 0; row < rows; row += 1) {
    const y1 = Math.floor((row * h) / rows)
    const y2 = Math.floor(((row + 1) * h) / rows)
    for (let col = 0; col < cols; col += 1) {
      const x1 = Math.floor((col * w) / cols)
      const x2 = Math.floor(((col + 1) * w) / cols)
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let y = y1; y < y2; y += 1) {
        for (let i = (y * w + x1) * 4, end = (y * w + x2) * 4; i < end; i += 4) {
          const alpha = data[i + 3]
          r += data[i] * alpha
          g += data[i + 1] * alpha
          b += data[i + 2] * alpha
          a += alpha
        }
      }
      const n = Math.max(1, (y2 - y1) * (x2 - x1)) * 255
      cells.set([r / n, g / n, b / n, a / n], (row * cols + col) * 4)
    }
  }
  return cells
}

/** One 1-2-1 pass each way, which hides the joins between cells when they are stretched back out. */
function smoothCells(cells: Float32Array, cols: number, rows: number): Float32Array {
  const pass = (src: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(src.length)
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const before = (Math.max(0, row - dy) * cols + Math.max(0, col - dx)) * 4
        const after = (Math.min(rows - 1, row + dy) * cols + Math.min(cols - 1, col + dx)) * 4
        const at = (row * cols + col) * 4
        for (let c = 0; c < 4; c += 1) out[at + c] = (src[before + c] + 2 * src[at + c] + src[after + c]) / 4
      }
    }
    return out
  }
  return pass(pass(cells, 1, 0), 0, 1)
}

/**
 * Replaces an area with a few averaged colours: hard squares for pixelate, a smooth wash for blur. Only the averages
 * are kept, so the letters are not hiding in the result. Transparency is averaged too: a signature or logo on a
 * clear background would otherwise still show its shape. The work grows with the area alone.
 */
export function coverPixels(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cols: number,
  rows: number,
  style: 'blur' | 'pixel',
): void {
  const blur = style === 'blur'
  const averaged = averageCells(data, w, h, cols, rows)
  const cells = blur ? smoothCells(averaged, cols, rows) : averaged
  /** The two cells a pixel sits between, and how far it is towards the second. */
  const spread = (size: number, count: number) => {
    const from = new Uint16Array(size)
    const to = new Uint16Array(size)
    const mix = new Float32Array(size)
    for (let cell = 0; cell < count && !blur; cell += 1) {
      const start = Math.floor((cell * size) / count)
      const end = Math.floor(((cell + 1) * size) / count)
      from.fill(cell, start, end)
      to.fill(cell, start, end)
    }
    for (let i = 0; i < size && blur; i += 1) {
      const at = Math.min(count - 1, Math.max(0, ((i + 0.5) / size) * count - 0.5))
      from[i] = Math.floor(at)
      to[i] = Math.min(count - 1, from[i] + 1)
      mix[i] = at - from[i]
    }
    return { from, to, mix }
  }
  const across = spread(w, cols)
  const down = spread(h, rows)
  const line = new Float32Array(cols * 4)
  for (let y = 0; y < h; y += 1) {
    const top = down.from[y] * cols * 4
    const bottom = down.to[y] * cols * 4
    for (let i = 0; i < line.length; i += 1) {
      line[i] = cells[top + i] + (cells[bottom + i] - cells[top + i]) * down.mix[y]
    }
    for (let x = 0; x < w; x += 1) {
      const a = across.from[x] * 4
      const b = across.to[x] * 4
      const t = across.mix[x]
      const o = (y * w + x) * 4
      const alpha = line[a + 3] + (line[b + 3] - line[a + 3]) * t
      const un = alpha > 0 ? 1 / alpha : 0
      data[o] = (line[a] + (line[b] - line[a]) * t) * un
      data[o + 1] = (line[a + 1] + (line[b + 1] - line[a + 1]) * t) * un
      data[o + 2] = (line[a + 2] + (line[b + 2] - line[a + 2]) * t) * un
      data[o + 3] = alpha * 255
    }
  }
}

/** Draws one mark over what is already on the canvas. */
export function drawMark(ctx: CanvasRenderingContext2D, mark: Mark, width: number, height: number): void {
  if (mark.kind === 'redact' || mark.kind === 'blur' || mark.kind === 'pixel') {
    const area = coverRect(mark, width, height)
    if (!area) return
    if (mark.kind === 'redact') {
      ctx.save()
      ctx.fillStyle = '#000000'
      ctx.fillRect(area.x, area.y, area.w, area.h)
      ctx.restore()
      return
    }
    const { cols, rows } = coverGrid(area.w, area.h, width, height)
    const image = ctx.getImageData(area.x, area.y, area.w, area.h)
    coverPixels(image.data, area.w, area.h, cols, rows, mark.kind)
    ctx.putImageData(image, area.x, area.y)
  } else if (mark.kind === 'box' || mark.kind === 'highlight') {
    ctx.save()
    ctx.strokeStyle = mark.color
    ctx.fillStyle = mark.color
    ctx.lineWidth = Math.max(3, width / 240)
    if (mark.kind === 'highlight') {
      ctx.globalAlpha = 0.35
      ctx.fillRect(mark.x, mark.y, mark.w, mark.h)
    } else {
      ctx.strokeRect(mark.x, mark.y, mark.w, mark.h)
    }
    ctx.restore()
  } else if (mark.kind === 'arrow') {
    const x2 = mark.x + mark.w
    const y2 = mark.y + mark.h
    const angle = Math.atan2(mark.h, mark.w)
    const head = Math.max(14, width / 50)
    ctx.save()
    ctx.strokeStyle = mark.color
    ctx.fillStyle = mark.color
    ctx.lineWidth = Math.max(4, width / 200)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(mark.x, mark.y)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x2, y2)
    ctx.lineTo(x2 - head * Math.cos(angle - 0.45), y2 - head * Math.sin(angle - 0.45))
    ctx.lineTo(x2 - head * Math.cos(angle + 0.45), y2 - head * Math.sin(angle + 0.45))
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  } else if (mark.kind === 'number') {
    const r = Math.max(16, width / 48)
    ctx.save()
    ctx.fillStyle = mark.color
    ctx.beginPath()
    ctx.arc(mark.x, mark.y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fffdf8'
    ctx.font = `700 ${Math.round(r)}px ui-sans-serif, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(mark.n), mark.x, mark.y + 1)
    ctx.restore()
  } else if (mark.kind === 'text') {
    ctx.save()
    ctx.fillStyle = mark.color
    ctx.font = `700 ${Math.max(18, Math.round(width / 28))}px ui-sans-serif, system-ui, sans-serif`
    ctx.textBaseline = 'top'
    ctx.fillText(mark.text, mark.x, mark.y)
    ctx.restore()
  }
}
type Surface = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }

function makeSurface(width: number, height: number): Surface {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  return { canvas, ctx }
}

/** Longest side of the copy a blur is worked out on while it is still being dragged. */
const DRAFT_MAX = 480

/**
 * Keeps the picture with its finished marks on a layer of its own, so dragging a new mark redraws one mark and not
 * all of them. The layer is also what gets saved, so a half-drawn mark can never end up in the file.
 */
export class MarkupPainter {
  private readonly layer: Surface
  private readonly draft: Surface
  private drawn: Mark[] = []

  constructor(
    private readonly source: CanvasImageSource,
    readonly width: number,
    readonly height: number,
    surface: (width: number, height: number) => Surface = makeSurface,
  ) {
    this.layer = surface(width, height)
    this.draft = surface(1, 1)
    this.layer.ctx.drawImage(source, 0, 0, width, height)
  }

  get canvas(): HTMLCanvasElement {
    return this.layer.canvas
  }

  /** Brings the layer up to date. Added marks are drawn on top; anything else starts again from the picture. */
  commit(marks: readonly Mark[]): void {
    const { ctx } = this.layer
    const keeps = this.drawn.length <= marks.length && this.drawn.every((mark, index) => mark === marks[index])
    if (!keeps) {
      ctx.clearRect(0, 0, this.width, this.height)
      ctx.drawImage(this.source, 0, 0, this.width, this.height)
    }
    for (const mark of marks.slice(keeps ? this.drawn.length : 0)) drawMark(ctx, mark, this.width, this.height)
    this.drawn = [...marks]
  }

  /** Shows the layer, with the mark being dragged on top. */
  paint(ctx: CanvasRenderingContext2D, dragged?: Mark | null): void {
    ctx.clearRect(0, 0, this.width, this.height)
    ctx.drawImage(this.layer.canvas, 0, 0)
    if (!dragged) return
    if (dragged.kind === 'blur' || dragged.kind === 'pixel') this.paintCover(ctx, dragged, dragged.kind)
    else drawMark(ctx, dragged, this.width, this.height)
  }

  /** The same cells as the finished mark, worked out on a small copy so a drag over a whole photo stays smooth. */
  private paintCover(ctx: CanvasRenderingContext2D, mark: Rect, style: 'blur' | 'pixel'): void {
    const area = coverRect(mark, this.width, this.height)
    if (!area) return
    const { cols, rows } = coverGrid(area.w, area.h, this.width, this.height)
    const scale = Math.min(1, DRAFT_MAX / Math.max(area.w, area.h))
    const w = Math.max(1, cols, Math.round(area.w * scale))
    const h = Math.max(1, rows, Math.round(area.h * scale))
    const { canvas, ctx: small } = this.draft
    canvas.width = w
    canvas.height = h
    small.drawImage(this.layer.canvas, area.x, area.y, area.w, area.h, 0, 0, w, h)
    const image = small.getImageData(0, 0, w, h)
    coverPixels(image.data, w, h, cols, rows, style)
    small.putImageData(image, 0, 0)
    ctx.save()
    ctx.imageSmoothingEnabled = style === 'blur'
    ctx.clearRect(area.x, area.y, area.w, area.h)
    ctx.drawImage(canvas, 0, 0, w, h, area.x, area.y, area.w, area.h)
    ctx.restore()
  }
}
