import { GRID, LIFE_SQUARES, LIFE_YEARS, SQUARE, STEP, squaresPath } from '../../lib/weeks'

const SCALE = 3
const LEFT = 44
const TOP = 74
const EDGE = 24

/** The grid with a title and ages, as a PNG in the colours that are on screen. */
export async function lifePicture(now: number, title: string, summary: string): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round((LEFT + GRID.width + EDGE) * SCALE)
  canvas.height = Math.round((TOP + GRID.height + EDGE) * SCALE)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const css = getComputedStyle(document.documentElement)
  const colour = (name: string) => css.getPropertyValue(name).trim()
  const width = GRID.width

  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = colour('--bg-elev')
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.translate(LEFT, 0)
  ctx.fillStyle = colour('--ink')
  ctx.font = `650 22px ${colour('--font-display')}`
  ctx.fillText(title, 0, 36, width)
  ctx.fillStyle = colour('--muted')
  ctx.font = `13px ${colour('--font-ui')}`
  ctx.fillText(summary, 0, 58, width)

  ctx.translate(0, TOP)
  ctx.font = `12px ${colour('--font-ui')}`
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let age = 0; age < LIFE_YEARS; age += 10) ctx.fillText(String(age), -8, age * STEP + SQUARE / 2)
  ctx.lineWidth = SQUARE
  ctx.setLineDash([SQUARE, STEP - SQUARE])
  for (const [name, start, end, strength] of [
    ['--ink', now + 1, LIFE_SQUARES, 0.2],
    ['--accent', 0, now, 1],
    ['--ink', now, now + 1, 1],
  ] as const) {
    ctx.strokeStyle = colour(name)
    ctx.globalAlpha = strength
    ctx.stroke(new Path2D(squaresPath(start, end)))
  }
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}
