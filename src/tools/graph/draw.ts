import {
  axisText,
  gridStep,
  traceCurve,
  traceRelation,
  type Curve,
  type GraphPoint,
  type Path,
  type Relation,
  type View,
} from '../../lib/graph'

export type Line = {
  /** Its place in the list, from 1. It is written on the line, for anyone who cannot tell the colours apart. */
  number: number
  text: string
  color: string
  plot: Curve | Relation
}

/** A line worked out for one view, in pixels. */
export type Trace = { line: Line; paths: Path[]; loose: number[]; areas: Path[] }

export type Look = { surface: string; ink: string; muted: string; line: string; font: string }

export type Size = { width: number; height: number }

export const toX = (x: number, view: View, { width }: Size) => ((x - view.x0) / (view.x1 - view.x0)) * width
export const toY = (y: number, view: View, { height }: Size) => ((view.y1 - y) / (view.y1 - view.y0)) * height

const pixels = (path: Path, view: View, size: Size) =>
  path.map((value, index) => (index % 2 ? toY(value, view, size) : toX(value, view, size)))

export function traceLine(line: Line, view: View, size: Size): Trace {
  const { plot } = line
  const { width, height } = size
  if (plot.kind === 'relation') {
    const { lines, areas } = traceRelation(plot.f, plot.side, view, width, height)
    return { line, paths: [], loose: pixels(lines, view, size), areas: areas.map((area) => pixels(area, view, size)) }
  }
  const paths = traceCurve(plot.f, view, width, height).map((path) => pixels(path, view, size))
  const floor = plot.side < 0 ? height : 0
  const areas = plot.side ? paths.map((path) => [path[0], floor, ...path, path[path.length - 2], floor]) : []
  return { line, paths, loose: [], areas }
}

/** The nearest place on a line, within `reach` pixels. */
export function nearest(traces: readonly Trace[], px: number, py: number, reach: number) {
  let best: { trace: Trace; x: number; y: number } | null = null
  let distance = reach
  const look = (trace: Trace, ax: number, ay: number, bx: number, by: number) => {
    const long = (bx - ax) ** 2 + (by - ay) ** 2
    const t = long ? Math.min(1, Math.max(0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / long)) : 0
    const [x, y] = [ax + (bx - ax) * t, ay + (by - ay) * t]
    const away = Math.hypot(x - px, y - py)
    if (away < distance) {
      distance = away
      best = { trace, x, y }
    }
  }
  for (const trace of traces) {
    for (const path of trace.paths)
      for (let i = 2; i < path.length; i += 2) look(trace, path[i - 2], path[i - 1], path[i], path[i + 1])
    const { loose } = trace
    for (let i = 0; i < loose.length; i += 4) look(trace, loose[i], loose[i + 1], loose[i + 2], loose[i + 3])
  }
  return best as { trace: Trace; x: number; y: number } | null
}

function drawGrid(ctx: CanvasRenderingContext2D, view: View, size: Size, look: Look, degrees: boolean) {
  const { width, height } = size
  const stepX = gridStep(view.x1 - view.x0, width, 64, degrees)
  const stepY = gridStep(view.y1 - view.y0, height, 48)
  const originX = toX(0, view, size)
  const originY = toY(0, view, size)
  const line = (ax: number, ay: number, bx: number, by: number) => {
    ctx.beginPath()
    ctx.moveTo(ax, ay)
    ctx.lineTo(bx, by)
    ctx.stroke()
  }
  ctx.lineWidth = 1
  ctx.strokeStyle = look.line
  const marks = (from: number, to: number, step: number) => {
    const list: number[] = []
    for (let i = Math.ceil(from / step); i * step <= to && list.length < 200; i += 1) list.push(i * step)
    return list
  }
  const [across, up] = [marks(view.x0, view.x1, stepX), marks(view.y0, view.y1, stepY)]
  ctx.globalAlpha = 0.55
  for (const x of across) line(toX(x, view, size), 0, toX(x, view, size), height)
  for (const y of up) line(0, toY(y, view, size), width, toY(y, view, size))
  ctx.globalAlpha = 1
  ctx.strokeStyle = look.muted
  ctx.lineWidth = 1.5
  if (originX >= 0 && originX <= width) line(originX, 0, originX, height)
  if (originY >= 0 && originY <= height) line(0, originY, width, originY)
  return { across, up, stepX, stepY, originX, originY }
}

function drawMarks(
  ctx: CanvasRenderingContext2D,
  view: View,
  size: Size,
  look: Look,
  { across, up, stepX, stepY, originX, originY }: ReturnType<typeof drawGrid>,
  degrees: boolean,
) {
  const { width, height } = size
  ctx.font = `11px ${look.font}`
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.strokeStyle = look.surface
  ctx.fillStyle = look.muted
  const write = (text: string, x: number, y: number) => {
    // A rim in the colour of the paper keeps the marks readable on top of a line.
    ctx.strokeText(text, x, y)
    ctx.fillText(text, x, y)
  }
  // The marks follow the axes, and wait at the rim when an axis is out of sight.
  const baseline = Math.min(height - 6, Math.max(13, originY + 14))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  for (const x of across) {
    const at = toX(x, view, size)
    if (Math.abs(x) < stepX / 2 && originY > 0 && originY < height) continue
    if (at > 14 && at < width - 14) write(axisText(x, stepX) + (degrees ? '°' : ''), at, baseline)
  }
  const left = originX < 34
  const column = Math.min(width - 6, Math.max(left ? 6 : 0, left ? originX + 6 : originX - 6))
  ctx.textAlign = left ? 'left' : 'right'
  ctx.textBaseline = 'middle'
  for (const y of up) {
    const at = toY(y, view, size)
    if (Math.abs(y) < stepY / 2 && originX > 0 && originX < width) continue
    if (at > 8 && at < height - 8 && Math.abs(at - baseline) > 9) write(axisText(y, stepY), column, at)
  }
}

function tag(ctx: CanvasRenderingContext2D, line: Line, x: number, y: number, look: Look) {
  ctx.beginPath()
  ctx.arc(x, y, 9, 0, Math.PI * 2)
  ctx.fillStyle = look.surface
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = line.color
  ctx.stroke()
  ctx.fillStyle = look.ink
  ctx.font = `600 11px ${look.font}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(line.number), x, y + 0.5)
}

/** A place near the right end of a line where its number does not sit on another one. */
function tagPlace(trace: Trace, { width, height }: Size, taken: [number, number][]): [number, number] | null {
  const points: [number, number][] = []
  for (const path of trace.paths) for (let i = 0; i < path.length; i += 2) points.push([path[i], path[i + 1]])
  for (let i = 0; i < trace.loose.length; i += 4) points.push([trace.loose[i], trace.loose[i + 1]])
  const seen = points.filter(([x, y]) => x > 16 && x < width - 70 && y > 16 && y < height - 26)
  seen.sort((a, b) => b[0] - a[0])
  return seen.find(([x, y]) => taken.every(([ox, oy]) => Math.hypot(x - ox, y - oy) > 24)) ?? seen[0] ?? null
}

export type Scene = {
  view: View
  size: Size
  traces: readonly Trace[]
  points: readonly GraphPoint[]
  look: Look
  degrees: boolean
  /** The place under the finger. */
  spot?: { x: number; y: number; color: string } | null
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { view, size, traces, points, look, degrees, spot } = scene
  const { width, height } = size
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.clip()
  ctx.fillStyle = look.surface
  ctx.fillRect(0, 0, width, height)
  const grid = drawGrid(ctx, view, size, look, degrees)

  const outline = (path: Path) => {
    ctx.moveTo(path[0], path[1])
    for (let i = 2; i < path.length; i += 2) ctx.lineTo(path[i], path[i + 1])
  }
  for (const { line, areas } of traces) {
    if (!areas.length) continue
    ctx.beginPath()
    for (const area of areas) {
      outline(area)
      ctx.closePath()
    }
    ctx.globalAlpha = 0.16
    ctx.fillStyle = line.color
    ctx.fill()
    ctx.globalAlpha = 1
  }
  drawMarks(ctx, view, size, look, grid, degrees)
  for (const { line, paths, loose } of traces) {
    ctx.beginPath()
    for (const path of paths) {
      outline(path)
      // A line of one point, such as √(−x²), still shows.
      if (path.length === 2) ctx.arc(path[0], path[1], 1.5, 0, Math.PI * 2)
    }
    for (let i = 0; i < loose.length; i += 4) {
      ctx.moveTo(loose[i], loose[i + 1])
      ctx.lineTo(loose[i + 2], loose[i + 3])
    }
    ctx.lineWidth = 2.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    // y < 2x does not include the line itself.
    ctx.setLineDash(line.plot.edge ? [] : [7, 7])
    ctx.strokeStyle = line.color
    ctx.stroke()
    ctx.setLineDash([])
  }

  const dot = (x: number, y: number, radius: number, color: string) => {
    ctx.beginPath()
    ctx.arc(toX(x, view, size), toY(y, view, size), radius, 0, Math.PI * 2)
    ctx.fillStyle = look.surface
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = color
    ctx.stroke()
  }
  for (const { x, y, kind } of points) dot(x, y, kind === 'cross' ? 4.5 : 3, kind === 'cross' ? look.ink : look.muted)

  if (traces.length > 1) {
    const taken: [number, number][] = []
    for (const trace of traces) {
      const place = tagPlace(trace, size, taken)
      if (!place) continue
      taken.push(place)
      tag(ctx, trace.line, ...place, look)
    }
  }
  if (spot) {
    dot(spot.x, spot.y, 7, spot.color)
    dot(spot.x, spot.y, 2, spot.color)
  }
  ctx.restore()
}

/** A picture to keep or send, with what was typed under the graph, and `values` such as "a = 0.5". */
export function drawPicture(scene: Scene, values: string): Promise<Blob | null> {
  const { size, traces, look } = scene
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)
  const row = 26
  const written = traces.length + (values ? 1 : 0)
  const foot = written ? written * row + 16 : 0
  const scale = Math.max(2, 1600 / size.width)
  canvas.width = Math.round(size.width * scale)
  canvas.height = Math.round((size.height + foot) * scale)
  ctx.scale(scale, scale)
  ctx.fillStyle = look.surface
  ctx.fillRect(0, 0, size.width, size.height + foot)
  drawScene(ctx, { ...scene, spot: null })
  traces.forEach(({ line }, index) => {
    const y = size.height + 8 + row * (index + 0.5)
    tag(ctx, line, 20, y, look)
    ctx.textAlign = 'left'
    ctx.font = `14px ${look.font}`
    ctx.fillText(line.text, 38, y, size.width - 50)
  })
  if (values) {
    ctx.fillStyle = look.muted
    ctx.textAlign = 'left'
    ctx.font = `14px ${look.font}`
    ctx.fillText(values, 38, size.height + 8 + row * (traces.length + 0.5), size.width - 50)
  }
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}
