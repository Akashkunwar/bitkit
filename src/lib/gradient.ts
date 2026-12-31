import { gradientLine } from './canvasPaint'

export type GradientStop = {
  id: string
  color: string
  /** 0–100 */
  position: number
  /** How solid it is, 0–100. Left out: fully. */
  alpha?: number
}

export type GradientType = 'linear' | 'radial' | 'conic' | 'mesh'

export type MeshBlob = {
  id: string
  color: string
  /** 0–100 viewport coordinates */
  x: number
  y: number
  /** How far it reaches, as % of the way to the farthest corner. */
  radius: number
  /** How solid it is, 0–100. Left out: fully. */
  alpha?: number
}

export type GradientState = {
  type: GradientType
  angle: number
  radialShape: 'circle' | 'ellipse'
  radialPosition: string
  stops: GradientStop[]
  meshBackground: string
  meshBlobs: MeshBlob[]
}

let counter = 0
export function uid(): string {
  counter += 1
  return `g${Date.now().toString(36)}${counter}`
}

export function defaultGradient(): GradientState {
  return {
    type: 'linear',
    angle: 135,
    radialShape: 'circle',
    radialPosition: 'center',
    stops: [
      { id: uid(), color: '#0d8a78', position: 0 },
      { id: uid(), color: '#7c3aed', position: 100 },
    ],
    meshBackground: '#0d1413',
    meshBlobs: [
      { id: uid(), color: '#0d8a78', x: 20, y: 25, radius: 55 },
      { id: uid(), color: '#7c3aed', x: 80, y: 30, radius: 50 },
      { id: uid(), color: '#2563eb', x: 55, y: 85, radius: 60 },
    ],
  }
}

const clampAlpha = (alpha = 100) => Math.max(0, Math.min(100, alpha))

/** #rrggbb, or #rrggbbaa for a colour that is not fully solid. */
export function cssColour({ color, alpha }: { color: string; alpha?: number }): string {
  const solid = clampAlpha(alpha)
  if (solid === 100) return color
  return `${color}${Math.round((solid * 255) / 100)
    .toString(16)
    .padStart(2, '0')}`
}

const inOrder = (stops: readonly GradientStop[]) => [...stops].sort((a, b) => a.position - b.position)

function stopList(stops: GradientStop[]): string {
  return inOrder(stops)
    .map((s) => `${cssColour(s)} ${s.position}%`)
    .join(', ')
}

const blobCss = (b: MeshBlob) =>
  `radial-gradient(circle at ${b.x}% ${b.y}%, ${cssColour(b)} 0%, ${b.color}00 ${b.radius}%)`

export function gradientCss(state: GradientState): string {
  if (state.type === 'linear') return `linear-gradient(${state.angle}deg, ${stopList(state.stops)})`
  if (state.type === 'radial')
    return `radial-gradient(${state.radialShape} at ${state.radialPosition}, ${stopList(state.stops)})`
  if (state.type === 'conic')
    return `conic-gradient(from ${state.angle}deg at ${state.radialPosition}, ${stopList(state.stops)})`
  return [...state.meshBlobs.map(blobCss), state.meshBackground].join(', ')
}

export function gradientCssRule(state: GradientState): string {
  if (state.type === 'mesh') {
    const layers = state.meshBlobs.map((b) => `    ${blobCss(b)}`).join(',\n')
    return `background-color: ${state.meshBackground};\nbackground-image:\n${layers};`
  }
  return `background-image: ${gradientCss(state)};`
}

const POSITION_FRACTIONS: Record<string, number> = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 }

/** Maps a CSS position keyword pair ("center", "top left") to 0–1 fractions. */
function positionFractions(position: string): { cx: number; cy: number } {
  let cx = 0.5
  let cy = 0.5
  for (const word of position.trim().toLowerCase().split(/\s+/)) {
    if (word === 'left' || word === 'right') cx = POSITION_FRACTIONS[word]
    else if (word === 'top' || word === 'bottom') cy = POSITION_FRACTIONS[word]
  }
  return { cx, cy }
}

/** A colour with its share of solid colour, 0 to 1. */
type Paint = { r: number; g: number; b: number; a: number }

const paintOf = ({ color, alpha }: { color: string; alpha?: number }): Paint => ({
  r: parseInt(color.slice(1, 3), 16),
  g: parseInt(color.slice(3, 5), 16),
  b: parseInt(color.slice(5, 7), 16),
  a: clampAlpha(alpha) / 100,
})

/** Mixes the way CSS does: a clear colour does not tint the one next to it. */
function mixPaint(from: Paint, to: Paint, t: number): Paint {
  const a = from.a + (to.a - from.a) * t
  if (a === 0) return { ...from, a: 0 }
  const part = (key: 'r' | 'g' | 'b') => (from[key] * from.a * (1 - t) + to[key] * to.a * t) / a
  return { r: part('r'), g: part('g'), b: part('b'), a }
}

export type PlainStop = { at: number; colour: string; alpha: number }

/**
 * Stops for a canvas or an SVG. Those mix colour and opacity separately, unlike
 * CSS, so where the opacity changes the way between two stops is cut in pieces.
 */
export function plainStops(stops: readonly GradientStop[]): PlainStop[] {
  const sorted = inOrder(stops)
  const write = (at: number, { r, g, b, a }: Paint): PlainStop => ({
    at: Math.round(at * 10) / 1000,
    colour: `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`,
    alpha: Math.round(a * 1000) / 1000,
  })
  return sorted.flatMap((stop, i) => {
    const here = paintOf(stop)
    const next = sorted[i + 1]
    const out = [write(stop.position, here)]
    if (!next) return out
    const there = paintOf(next)
    if (here.a === there.a) return out
    const pieces = 12
    for (let k = here.a === 0 || there.a === 0 ? 0.02 : 1; k < pieces; k = Math.floor(k) + 1)
      out.push(write(stop.position + ((next.position - stop.position) * k) / pieces, mixPaint(here, there, k / pieces)))
    if (there.a === 0) out.push(write(next.position, { ...here, a: 0 }))
    return out
  })
}

const blobStops = (blob: MeshBlob): PlainStop[] => [
  { at: 0, colour: blob.color, alpha: clampAlpha(blob.alpha) / 100 },
  { at: 1, colour: blob.color, alpha: 0 },
]

const farthest = (x: number, y: number, w: number, h: number) => Math.hypot(Math.max(x, w - x), Math.max(y, h - y))

/** Middle and reach of a radial gradient, which in CSS goes to the farthest corner. */
function radialReach(state: GradientState, w: number, h: number) {
  const { cx, cy } = positionFractions(state.radialPosition)
  const [x, y] = [cx * w, cy * h]
  if (state.radialShape === 'circle') {
    const r = farthest(x, y, w, h)
    return { x, y, rx: r, ry: r }
  }
  return { x, y, rx: Math.max(x, w - x) * Math.SQRT2, ry: Math.max(y, h - y) * Math.SQRT2 }
}

/** SVG and older browsers have no conic gradient, so it is made of this many thin wedges. */
const WEDGES = 360

function wedges(state: GradientState, w: number, h: number) {
  const { cx, cy } = positionFractions(state.radialPosition)
  const [x, y] = [cx * w, cy * h]
  const reach = farthest(x, y, w, h) * 1.02
  const start = ((state.angle - 90) * Math.PI) / 180
  const sorted = inOrder(state.stops)
  const colourAt = (percent: number): PlainStop => {
    const after = sorted.findIndex((stop) => stop.position >= percent)
    const to = sorted[after < 0 ? sorted.length - 1 : after]
    const from = after < 1 ? to : sorted[after - 1]
    const span = to.position - from.position
    const mixed = mixPaint(paintOf(from), paintOf(to), span ? (percent - from.position) / span : 0)
    const hex = [mixed.r, mixed.g, mixed.b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')
    return { at: percent / 100, colour: `#${hex}`, alpha: Math.round(mixed.a * 1000) / 1000 }
  }
  const clear = sorted.some((stop) => clampAlpha(stop.alpha) < 100)
  return Array.from({ length: WEDGES }, (_, i) => {
    const edge = (k: number) => {
      const angle = start + (k / WEDGES) * Math.PI * 2
      return { x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach }
    }
    // Solid wedges reach under the next one, so no line shows between them. See-through ones would show twice.
    return { ...colourAt(((i + 0.5) / WEDGES) * 100), points: [{ x, y }, edge(i), edge(i + (clear ? 1 : 1.5))] }
  })
}

const rgba = ({ colour, alpha }: PlainStop) =>
  `rgba(${[1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)).join(', ')}, ${alpha})`

/** Paints the gradient over a box of this size, the way the CSS looks in one. */
export function paintGradient(ctx: CanvasRenderingContext2D, state: GradientState, w: number, h: number): void {
  const fill = (gradient: CanvasGradient, stops: PlainStop[]) => {
    for (const stop of stops) gradient.addColorStop(Math.max(0, Math.min(1, stop.at)), rgba(stop))
    ctx.fillStyle = gradient
  }
  if (state.type === 'linear') {
    const line = gradientLine(state.angle, w, h)
    fill(ctx.createLinearGradient(line.x0, line.y0, line.x1, line.y1), plainStops(state.stops))
    ctx.fillRect(0, 0, w, h)
  } else if (state.type === 'radial') {
    const { x, y, rx, ry } = radialReach(state, w, h)
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, ry / rx)
    fill(ctx.createRadialGradient(0, 0, 0, 0, 0, rx), plainStops(state.stops))
    ctx.fillRect(-x, (-y * rx) / ry, w, (h * rx) / ry)
    ctx.restore()
  } else if (state.type === 'conic') {
    const { cx, cy } = positionFractions(state.radialPosition)
    if (typeof ctx.createConicGradient === 'function') {
      fill(ctx.createConicGradient(((state.angle - 90) * Math.PI) / 180, cx * w, cy * h), plainStops(state.stops))
      ctx.fillRect(0, 0, w, h)
    } else {
      for (const wedge of wedges(state, w, h)) {
        ctx.beginPath()
        wedge.points.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)))
        ctx.fillStyle = rgba(wedge)
        ctx.fill()
      }
    }
  } else {
    ctx.fillStyle = state.meshBackground
    ctx.fillRect(0, 0, w, h)
    // In CSS the first layer lies on top.
    for (const blob of [...state.meshBlobs].reverse()) {
      const [x, y] = [(blob.x / 100) * w, (blob.y / 100) * h]
      const reach = (farthest(x, y, w, h) * blob.radius) / 100
      fill(ctx.createRadialGradient(x, y, 0, x, y, reach), blobStops(blob))
      ctx.fillRect(0, 0, w, h)
    }
  }
}

export function gradientSvg(state: GradientState, width = 800, height = 600): string {
  const n = (value: number) => String(Math.round(value * 100) / 100)
  const xml = (stops: PlainStop[]) =>
    stops
      .map(
        ({ at, colour, alpha }) =>
          `<stop offset="${n(at * 100)}%" stop-color="${colour}"${alpha < 1 ? ` stop-opacity="${alpha}"` : ''}/>`,
      )
      .join('')
  const box = `width="${width}" height="${height}"`
  const wrap = (...lines: string[]) =>
    [`<svg xmlns="http://www.w3.org/2000/svg" ${box} viewBox="0 0 ${width} ${height}">`, ...lines, '</svg>'].join('\n')

  if (state.type === 'linear') {
    const { x0, y0, x1, y1 } = gradientLine(state.angle, width, height)
    return wrap(
      `  <defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${n(x0)}" y1="${n(y0)}" x2="${n(x1)}" y2="${n(y1)}">${xml(plainStops(state.stops))}</linearGradient></defs>`,
      `  <rect ${box} fill="url(#g)"/>`,
    )
  }
  if (state.type === 'radial') {
    const { x, y, rx, ry } = radialReach(state, width, height)
    const squash = rx === ry ? '' : ` scale(1 ${Math.round((ry / rx) * 1e5) / 1e5})`
    return wrap(
      `  <defs><radialGradient id="g" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${n(rx)}" gradientTransform="translate(${n(x)} ${n(y)})${squash}">${xml(plainStops(state.stops))}</radialGradient></defs>`,
      `  <rect ${box} fill="url(#g)"/>`,
    )
  }
  if (state.type === 'conic') {
    const clear = state.stops.some((stop) => clampAlpha(stop.alpha) < 100)
    return wrap(
      `  <clipPath id="c"><rect ${box}/></clipPath>`,
      `  <g clip-path="url(#c)"${clear ? ' shape-rendering="crispEdges"' : ''}>`,
      ...wedges(state, width, height).map(
        ({ colour, alpha, points: [a, b, c] }) =>
          `  <path d="M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}L${n(c.x)} ${n(c.y)}Z" fill="${colour}"${alpha < 1 ? ` fill-opacity="${alpha}"` : ''}/>`,
      ),
      '  </g>',
    )
  }
  const blobs = [...state.meshBlobs].reverse()
  return wrap(
    '  <defs>',
    ...blobs.map((blob, i) => {
      const [x, y] = [(blob.x / 100) * width, (blob.y / 100) * height]
      const reach = (farthest(x, y, width, height) * blob.radius) / 100
      return `    <radialGradient id="m${i}" gradientUnits="userSpaceOnUse" cx="${n(x)}" cy="${n(y)}" r="${n(reach)}">${xml(blobStops(blob))}</radialGradient>`
    }),
    '  </defs>',
    `  <rect ${box} fill="${state.meshBackground}"/>`,
    ...blobs.map((_, i) => `  <rect ${box} fill="url(#m${i})"/>`),
  )
}
