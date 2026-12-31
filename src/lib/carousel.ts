import { fitRect, type FitMode, type Rect } from './deviceMock'

/** One picture cut into posts: a carousel to swipe through, or a grid across a profile. */

export type PostShape = { id: string; en: string; hi: string; width: number; height: number }

export const CAROUSEL_PRESETS: PostShape[] = [
  { id: 'ig-square', en: 'Instagram square, 1:1', hi: 'Instagram चौकोर, 1:1', width: 1080, height: 1080 },
  { id: 'ig-portrait', en: 'Instagram portrait, 4:5', hi: 'Instagram खड़ी, 4:5', width: 1080, height: 1350 },
  { id: 'ig-tall', en: 'Instagram tall, 3:4', hi: 'Instagram लंबी, 3:4', width: 1080, height: 1440 },
  { id: 'li-square', en: 'LinkedIn square, 1:1', hi: 'LinkedIn चौकोर, 1:1', width: 1200, height: 1200 },
  { id: 'story', en: 'Story, 9:16', hi: 'स्टोरी, 9:16', width: 1080, height: 1920 },
]

/** The profile page shows every post at 3:4, so that shape loses nothing there. */
export const GRID_SHAPES: PostShape[] = [
  { id: 'tall', en: 'Tall 3:4, best for now', hi: 'लंबी 3:4, अभी सबसे अच्छी', width: 1080, height: 1440 },
  { id: 'portrait', en: 'Portrait 4:5', hi: 'खड़ी 4:5', width: 1080, height: 1350 },
  { id: 'square', en: 'Square 1:1', hi: 'चौकोर 1:1', width: 1080, height: 1080 },
]

export const GRID_COLUMNS = 3
export const MOST_ROWS = 6
export const MOST_PANELS = 20

/** How many panels the picture naturally falls into at this shape. */
export function suggestPanels(width: number, height: number, shape: PostShape): number {
  return Math.max(1, Math.min(10, Math.round(width / height / (shape.width / shape.height))))
}

/** How many rows of three fit the picture best. */
export function suggestRows(width: number, height: number, shape: PostShape): number {
  const rowShape = (GRID_COLUMNS * shape.width) / shape.height
  return Math.max(1, Math.min(MOST_ROWS, Math.round((height / width) * rowShape)))
}

export type SplitOptions = {
  cols: number
  rows: number
  shape: { width: number; height: number }
  /** Pixels that neighbours both show, so a swipe has no hard edge. */
  overlap: number
  fit: FitMode
  /** From -1 to 1, as in `fitRect`. */
  posX: number
  posY: number
  /** 1 is just filled. */
  zoom: number
}

export type SplitTile = { index: number; row: number; col: number; x: number; y: number }

export type SplitPlan = {
  /** All tiles joined, in the pixels of the finished posts. */
  width: number
  height: number
  tileW: number
  tileH: number
  /** Where the whole picture lies on that. */
  image: Rect
  tiles: SplitTile[]
}

export function planSplit(source: { width: number; height: number }, options: SplitOptions): SplitPlan {
  const { cols, rows, shape } = options
  const overlap = Math.max(0, Math.min(options.overlap, shape.width / 2))
  const width = cols * shape.width - (cols - 1) * overlap
  const height = rows * shape.height
  const tiles = Array.from({ length: rows * cols }, (_, index) => {
    const row = Math.floor(index / cols)
    const col = index % cols
    return { index, row, col, x: col * (shape.width - overlap), y: row * shape.height }
  })
  const image = fitRect(
    source.width,
    source.height,
    width,
    height,
    options.fit,
    options.posX,
    options.posY,
    options.zoom,
  )
  return { width, height, tileW: shape.width, tileH: shape.height, image, tiles }
}

/** A new post goes to the top left of a profile, so the last piece has to be posted first. */
export const postingOrder = (tiles: readonly SplitTile[]): SplitTile[] => [...tiles].reverse()

/** Above 1 the picture has to be enlarged for posts of this size. */
export const enlargement = (plan: SplitPlan, source: { width: number }): number => plan.image.w / source.width

function stamp(ctx: CanvasRenderingContext2D, label: string, w: number, h: number): void {
  const size = Math.round(Math.min(w, h) * 0.045)
  ctx.font = `600 ${size}px ui-sans-serif, system-ui, sans-serif`
  ctx.textBaseline = 'alphabetic'
  const padX = size * 0.6
  const padY = size * 0.4
  const boxW = ctx.measureText(label).width + padX * 2
  const boxH = size + padY * 2
  const x = w - boxW - size
  const y = h - boxH - size
  ctx.fillStyle = 'rgba(0,0,0,0.55)'
  ctx.beginPath()
  ctx.roundRect(x, y, boxW, boxH, boxH / 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(label, x + padX, y + padY + size * 0.82)
}

/** Draws one post. `background` null leaves empty parts see-through. */
export function drawTile(
  canvas: HTMLCanvasElement,
  picture: CanvasImageSource,
  plan: SplitPlan,
  tile: SplitTile,
  background: string | null,
  label?: string,
): void {
  canvas.width = plan.tileW
  canvas.height = plan.tileH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(picture, plan.image.x - tile.x, plan.image.y - tile.y, plan.image.w, plan.image.h)
  if (label) stamp(ctx, label, canvas.width, canvas.height)
}
