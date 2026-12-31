import {
  BROWSER_TABS,
  DEPTHS,
  FINISHES,
  deviceGeometry,
  fitRect,
  isWindow,
  type DeviceGeometry,
  type DeviceId,
  type Finish,
  type FitMode,
  type RoundRect,
} from './deviceMock'
import { drawSoftBlur, fontStack, paintFill, type Fill } from './canvasPaint'
import {
  boundsOf,
  hull,
  isFlat,
  layoutPage,
  layoutScene,
  projector,
  sceneAngles,
  unproject,
  type Angle,
  type Arrangement,
  canvasSize,
  type CanvasSize,
  type Page,
  type Point,
  type Scene,
} from './mockScene'
import { wrapText } from './mockupPaint'

/** How one device looks and how its screenshot sits in it. */
export type Look = {
  device: DeviceId
  finish: Finish
  landscape: boolean
  theme: 'light' | 'dark'
  url: string
  tabTitle: string
  windowTitle: string
  fit: FitMode
  /** −100 to 100. */
  posX: number
  posY: number
  /** Percent, 100 = fitted. */
  zoom: number
  /** Rounding of a window or a bare picture, in base pixels. */
  radius?: number
  /** Words on the screen while there is no picture. */
  empty?: string
}

export type MockImage = { source: CanvasImageSource; width: number; height: number } | null

const UI_FONT = fontStack('sans')

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function inset(rect: RoundRect, by: number): RoundRect {
  return { x: rect.x + by, y: rect.y + by, w: rect.w - by * 2, h: rect.h - by * 2, r: Math.max(0, rect.r - by) }
}

function geometryOf(options: Look, image: MockImage): DeviceGeometry {
  return deviceGeometry(options.device, {
    landscape: options.landscape,
    content: image ? { w: image.width, h: image.height } : null,
    radius: isWindow(options.device) ? options.radius : undefined,
  })
}

function drawPlaceholder(ctx: CanvasRenderingContext2D, screen: RoundRect, dark: boolean, words: string) {
  const gradient = ctx.createLinearGradient(screen.x, screen.y, screen.x + screen.w, screen.y + screen.h)
  gradient.addColorStop(0, dark ? '#1f2937' : '#e5e7eb')
  gradient.addColorStop(1, dark ? '#111827' : '#f3f4f6')
  ctx.fillStyle = gradient
  ctx.fillRect(screen.x, screen.y, screen.w, screen.h)
  ctx.fillStyle = dark ? '#6b7280' : '#9ca3af'
  ctx.font = `600 ${Math.round(Math.min(screen.w, screen.h) * 0.06)}px ${UI_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(words, screen.x + screen.w / 2, screen.y + screen.h / 2, screen.w * 0.8)
}

function drawScreen(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: Look, image: MockImage) {
  const s = g.screen
  ctx.save()
  rr(ctx, s.x, s.y, s.w, s.h, g.id === 'none' ? g.body.r : isWindow(g.id) ? [0, 0, g.body.r, g.body.r] : s.r)
  ctx.clip()
  const dark = options.theme === 'dark'
  ctx.fillStyle = isWindow(g.id) ? (dark ? '#1e1e1e' : '#ffffff') : '#000000'
  ctx.fillRect(s.x, s.y, s.w, s.h)
  if (image) {
    const box = fitRect(
      image.width,
      image.height,
      s.w,
      s.h,
      isWindow(g.id) ? 'cover' : options.fit,
      options.posX / 100,
      options.posY / 100,
      options.zoom / 100,
    )
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image.source, s.x + box.x, s.y + box.y, box.w, box.h)
  } else {
    drawPlaceholder(ctx, s, dark || !isWindow(g.id), options.empty ?? '')
  }
  ctx.restore()
}

function drawCutout(ctx: CanvasRenderingContext2D, g: DeviceGeometry) {
  const c = g.cutout
  if (!c) return
  if (c.kind === 'camera') {
    ctx.beginPath()
    ctx.arc(c.x + c.w / 2, c.y + c.h / 2, c.w / 2, 0, Math.PI * 2)
    ctx.fillStyle = '#1b2633'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(c.x + c.w / 2, c.y + c.h / 2, c.w / 5, 0, Math.PI * 2)
    ctx.fillStyle = '#3d5a80'
    ctx.fill()
    return
  }
  ctx.fillStyle = '#000000'
  if (c.kind === 'island') {
    rr(ctx, c.x, c.y, c.w, c.h, c.r)
    ctx.fill()
    return
  }
  // A notch hangs from the screen edge: square on that side, rounded inside.
  rr(ctx, c.x, c.y, c.w, c.h, c.side === 'top' ? [0, 0, c.r, c.r] : [0, c.r, c.r, 0])
  ctx.fill()
}

function drawHandheld(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: Look, image: MockImage) {
  const finish = FINISHES[options.finish]
  const body = g.body
  rr(ctx, body.x, body.y, body.w, body.h, body.r)
  ctx.fillStyle = finish.body
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = finish.edge
  rr(ctx, body.x + 1, body.y + 1, body.w - 2, body.h - 2, body.r - 1)
  ctx.stroke()
  const bezel = inset(body, g.id === 'tablet' ? 5 : 4)
  rr(ctx, bezel.x, bezel.y, bezel.w, bezel.h, bezel.r)
  ctx.fillStyle = '#0a0a0b'
  ctx.fill()
  drawScreen(ctx, g, options, image)
  drawCutout(ctx, g)
}

function drawLaptop(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: Look, image: MockImage) {
  const finish = FINISHES[options.finish]
  const lid = g.body
  rr(ctx, lid.x, lid.y, lid.w, lid.h, [lid.r, lid.r, 6, 6])
  ctx.fillStyle = finish.body
  ctx.fill()
  rr(ctx, lid.x + 3, lid.y + 3, lid.w - 6, lid.h - 6, [lid.r - 3, lid.r - 3, 4, 4])
  ctx.fillStyle = '#0a0a0b'
  ctx.fill()
  drawScreen(ctx, g, options, image)
  drawCutout(ctx, g)
  const base = g.base
  if (!base) return
  const gradient = ctx.createLinearGradient(0, base.y, 0, base.y + base.h)
  gradient.addColorStop(0, finish.body)
  gradient.addColorStop(0.45, finish.base)
  gradient.addColorStop(1, finish.edge)
  rr(ctx, base.x, base.y, base.w, base.h, [2, 2, base.h * 0.6, base.h * 0.6])
  ctx.fillStyle = gradient
  ctx.fill()
  const indent = Math.round(base.w * 0.14)
  rr(ctx, base.x + (base.w - indent) / 2, base.y, indent, base.h * 0.32, [0, 0, 8, 8])
  ctx.fillStyle = finish.edge
  ctx.fill()
}

function drawMonitor(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: Look, image: MockImage) {
  const finish = FINISHES[options.finish]
  const stand = g.stand
  if (stand) {
    const neck = ctx.createLinearGradient(stand.neck.x, 0, stand.neck.x + stand.neck.w, 0)
    neck.addColorStop(0, finish.edge)
    neck.addColorStop(0.5, finish.base)
    neck.addColorStop(1, finish.edge)
    ctx.fillStyle = neck
    ctx.fillRect(stand.neck.x, stand.neck.y, stand.neck.w, stand.neck.h)
    rr(ctx, stand.foot.x, stand.foot.y, stand.foot.w, stand.foot.h, stand.foot.r)
    ctx.fillStyle = finish.base
    ctx.fill()
  }
  const body = g.body
  rr(ctx, body.x, body.y, body.w, body.h, body.r)
  ctx.fillStyle = finish.body
  ctx.fill()
  const glassH = g.screen.y + g.screen.h + (g.screen.y - body.y) - 4
  rr(ctx, body.x + 4, body.y + 4, body.w - 8, glassH - 4, [body.r - 4, body.r - 4, 2, 2])
  ctx.fillStyle = '#0a0a0b'
  ctx.fill()
  drawScreen(ctx, g, options, image)
}

const LIGHTS = ['#ff5f57', '#febc2e', '#28c840']

function trafficLights(ctx: CanvasRenderingContext2D, x: number, cy: number) {
  LIGHTS.forEach((color, i) => {
    ctx.beginPath()
    ctx.arc(x + i * 20, cy, 6, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  })
}

function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  options: { size: number; color: string; align?: CanvasTextAlign; weight?: number; max?: number },
) {
  ctx.font = `${options.weight ?? 400} ${options.size}px ${UI_FONT}`
  ctx.fillStyle = options.color
  ctx.textAlign = options.align ?? 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(value, x, y, options.max)
}

function drawBrowser(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: Look, image: MockImage) {
  const dark = options.theme === 'dark'
  const w = g.width
  const strip = dark ? '#202124' : '#dee1e6'
  const toolbar = dark ? '#35363a' : '#ffffff'
  const ink = dark ? '#e8eaed' : '#3c4043'
  const muted = dark ? '#9aa0a6' : '#5f6368'
  ctx.save()
  rr(ctx, 0, 0, w, g.height, g.body.r)
  ctx.clip()
  ctx.fillStyle = strip
  ctx.fillRect(0, 0, w, BROWSER_TABS)
  trafficLights(ctx, 20, BROWSER_TABS / 2 + 2)
  const tabW = Math.min(240, Math.max(120, w * 0.24))
  const tabX = 84
  rr(ctx, tabX, 8, tabW, BROWSER_TABS - 8, [10, 10, 0, 0])
  ctx.fillStyle = toolbar
  ctx.fill()
  rr(ctx, tabX + 12, 18, 14, 14, 3)
  ctx.fillStyle = muted
  ctx.fill()
  text(ctx, options.tabTitle || 'New tab', tabX + 34, 25, { size: 13, color: ink, max: tabW - 60 })
  text(ctx, '×', tabX + tabW - 16, 24, { size: 15, color: muted, align: 'center' })
  if (w > tabX + tabW * 2 + 40) {
    text(ctx, 'New tab', tabX + tabW + 22, 25, { size: 13, color: muted, max: tabW - 40 })
    text(ctx, '+', tabX + tabW * 2 + 14, 24, { size: 18, color: muted, align: 'center' })
  }
  ctx.fillStyle = toolbar
  ctx.fillRect(0, BROWSER_TABS, w, g.bar - BROWSER_TABS)
  const cy = BROWSER_TABS + (g.bar - BROWSER_TABS) / 2
  ctx.strokeStyle = muted
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Back, forward, reload.
  ctx.beginPath()
  ctx.moveTo(26, cy - 6)
  ctx.lineTo(20, cy)
  ctx.lineTo(26, cy + 6)
  ctx.moveTo(20, cy)
  ctx.lineTo(32, cy)
  ctx.moveTo(56, cy - 6)
  ctx.lineTo(62, cy)
  ctx.lineTo(56, cy + 6)
  ctx.moveTo(50, cy)
  ctx.lineTo(62, cy)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(88, cy, 6.5, -Math.PI * 0.3, Math.PI * 1.55)
  ctx.stroke()
  const pillX = 112
  const pillW = Math.max(80, w - pillX - 56)
  rr(ctx, pillX, cy - 15, pillW, 30, 15)
  ctx.fillStyle = dark ? '#202124' : '#f1f3f4'
  ctx.fill()
  // Padlock.
  ctx.strokeStyle = muted
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(pillX + 20, cy - 2, 3.6, Math.PI, 0)
  ctx.stroke()
  rr(ctx, pillX + 15, cy - 2, 10, 8, 1.5)
  ctx.fillStyle = muted
  ctx.fill()
  text(ctx, options.url || 'example.com', pillX + 34, cy, { size: 14, color: ink, max: pillW - 50 })
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath()
    ctx.arc(w - 24, cy - 6 + i * 6, 1.8, 0, Math.PI * 2)
    ctx.fillStyle = muted
    ctx.fill()
  }
  ctx.fillStyle = dark ? '#18191b' : '#dadce0'
  ctx.fillRect(0, g.bar - 1, w, 1)
  ctx.restore()
  drawScreen(ctx, g, options, image)
}

function drawWindow(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: Look, image: MockImage) {
  const dark = options.theme === 'dark'
  const w = g.width
  ctx.save()
  rr(ctx, 0, 0, w, g.height, g.body.r)
  ctx.clip()
  const mac = g.id === 'window-mac'
  ctx.fillStyle = mac ? (dark ? '#2d2d2f' : '#ececec') : dark ? '#202020' : '#ffffff'
  ctx.fillRect(0, 0, w, g.bar)
  const ink = dark ? '#e5e5e5' : '#333333'
  const cy = g.bar / 2
  if (mac) {
    trafficLights(ctx, 20, cy)
    if (options.windowTitle)
      text(ctx, options.windowTitle, w / 2, cy, { size: 13, weight: 600, color: ink, align: 'center', max: w * 0.6 })
  } else {
    rr(ctx, 12, cy - 7, 14, 14, 3)
    ctx.fillStyle = dark ? '#60a5fa' : '#2563eb'
    ctx.fill()
    if (options.windowTitle) text(ctx, options.windowTitle, 36, cy, { size: 12, color: ink, max: w - 200 })
    ctx.strokeStyle = ink
    ctx.lineWidth = 1
    const right = w - 23
    // Close, maximise, minimise, right to left, each in a 46 px cell.
    ctx.beginPath()
    ctx.moveTo(right - 5, cy - 5)
    ctx.lineTo(right + 5, cy + 5)
    ctx.moveTo(right + 5, cy - 5)
    ctx.lineTo(right - 5, cy + 5)
    ctx.stroke()
    ctx.strokeRect(right - 46 - 5, cy - 5, 10, 10)
    ctx.beginPath()
    ctx.moveTo(right - 92 - 5, cy + 0.5)
    ctx.lineTo(right - 92 + 5, cy + 0.5)
    ctx.stroke()
  }
  ctx.fillStyle = dark ? '#111111' : '#d4d4d4'
  ctx.fillRect(0, g.bar - 1, w, 1)
  ctx.restore()
  drawScreen(ctx, g, options, image)
  if (!mac) {
    // A hairline border the way desktop windows have one.
    ctx.strokeStyle = dark ? '#3a3a3a' : '#c8c8c8'
    ctx.lineWidth = 1
    rr(ctx, 0.5, 0.5, w - 1, g.height - 1, g.body.r)
    ctx.stroke()
  }
}

function drawFlat(ctx: CanvasRenderingContext2D, g: DeviceGeometry, look: Look, image: MockImage) {
  if (g.id === 'laptop') drawLaptop(ctx, g, look, image)
  else if (g.id === 'monitor') drawMonitor(ctx, g, look, image)
  else if (g.id === 'browser') drawBrowser(ctx, g, look, image)
  else if (g.id === 'window-mac' || g.id === 'window-win') drawWindow(ctx, g, look, image)
  else if (g.id === 'none') drawScreen(ctx, g, look, image)
  else drawHandheld(ctx, g, look, image)
}

type Projector = (x: number, y: number, z?: number) => Point

/** Points along the edge of a rounded box. */
function outline(rect: RoundRect): Point[] {
  const r = Math.min(rect.r, rect.w / 2, rect.h / 2)
  const corners = [
    [rect.x + rect.w - r, rect.y + r, -90],
    [rect.x + rect.w - r, rect.y + rect.h - r, 0],
    [rect.x + r, rect.y + rect.h - r, 90],
    [rect.x + r, rect.y + r, 180],
  ]
  const steps = r > 0 ? 10 : 0
  return corners.flatMap(([cx, cy, from]) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const angle = ((from + (steps ? (i * 90) / steps : 0)) * Math.PI) / 180
      return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r }
    }),
  )
}

/** The corners of a solid part of the device. */
type Solid = (Point & { z: number })[]

const extrude = (edge: readonly Point[], front: number, back: number): Solid =>
  edge.flatMap(({ x, y }) => [
    { x, y, z: front },
    { x, y, z: back },
  ])

/** How long the lower half of the laptop is, and how thick. */
const DECK = 1060
const THICK = 24

/**
 * Where a point of the laptop's lower half is: `down` from the hinge, `under`
 * its top. The laptop opens as wide as it takes for the keys to be seen from above.
 */
function deckPlace(g: DeviceGeometry, angle: Angle) {
  const open = ((Math.max(0, angle.lean) + 14) * Math.PI) / 180
  const [sin, cos] = [Math.sin(open), Math.cos(open)]
  const hinge = g.base?.y ?? 0
  return (x: number, down: number, under = 0) => ({
    x,
    y: hinge + down * sin + under * cos,
    z: under * sin - down * cos,
  })
}

/** The solid parts, the one with the screen first. Seen from the front they are flat. */
function solidsOf(g: DeviceGeometry, angle: Angle): Solid[] {
  const flat = isFlat(angle)
  const depth = flat ? 0 : (DEPTHS[g.id] ?? 0)
  const list = [extrude(outline(g.body), 0, depth)]
  if (g.base && flat) list.push(extrude(outline({ ...g.base, r: 4 }), 0, 0))
  else if (g.base) {
    const { x, w } = g.base
    const place = deckPlace(g, angle)
    const round = outline({ x, y: -40, w, h: DECK + 40, r: 40 })
    list.push(round.flatMap((point) => [0, THICK].map((under) => place(point.x, Math.max(0, point.y), under))))
  }
  if (g.stand) {
    list.push(extrude(outline({ ...g.stand.neck, r: 0 }), depth * 0.4, depth))
    list.push(extrude(outline(g.stand.foot), flat ? 0 : -90, flat ? 0 : 130))
  }
  return list
}

const outlineOf = (solid: Solid, at: Projector) => hull(solid.map(({ x, y, z }) => at(x, y, z)))

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]) {
  points.forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

function fillShape(ctx: CanvasRenderingContext2D, points: readonly Point[], colour: string) {
  ctx.beginPath()
  trace(ctx, points)
  ctx.fillStyle = colour
  ctx.fill()
}

/** Draws the flat front as it looks when it is turned: every pixel of the page asks where on the front it lies. */
function drawTurned(
  ctx: CanvasRenderingContext2D,
  g: DeviceGeometry,
  look: Look,
  image: MockImage,
  at: Projector,
  /** From device pixels around `ox`, `oy` to pixels of the canvas. */
  scale: number,
  ox: number,
  oy: number,
) {
  // Only the lid of the laptop and the panel of the monitor: their feet are solid and drawn apart.
  const front: DeviceGeometry = { ...g, base: undefined, stand: undefined }
  const pad = 4
  const area = { width: g.width + pad * 2, height: g.body.y + g.body.h + pad * 2 }
  const detail = Math.min(scale * 1.2, 5000 / Math.max(area.width, area.height))
  const flat = document.createElement('canvas')
  flat.width = Math.ceil(area.width * detail)
  flat.height = Math.ceil(area.height * detail)
  const fctx = flat.getContext('2d', { willReadFrequently: true })
  if (!fctx) return
  fctx.scale(detail, detail)
  fctx.translate(pad, pad)
  drawFlat(fctx, front, look, image)
  const source = fctx.getImageData(0, 0, flat.width, flat.height)

  const place = (x: number, y: number) => {
    const point = at(x - pad, y - pad)
    return { x: ox + point.x * scale, y: oy + point.y * scale }
  }
  const box = boundsOf([place(0, 0), place(area.width, 0), place(area.width, area.height), place(0, area.height)])
  const left = Math.max(0, Math.floor(box.left))
  const top = Math.max(0, Math.floor(box.top))
  const right = Math.min(ctx.canvas.width, Math.ceil(box.right))
  const bottom = Math.min(ctx.canvas.height, Math.ceil(box.bottom))
  if (right <= left || bottom <= top) return
  const m = unproject(area, place)
  const out = new ImageData(right - left, bottom - top)
  const from = source.data
  const to = out.data
  const [sw, sh] = [source.width, source.height]
  let o = 0
  for (let y = top; y < bottom; y += 1) {
    const py = y + 0.5
    let nx = m[0] * (left + 0.5) + m[1] * py + m[2]
    let ny = m[3] * (left + 0.5) + m[4] * py + m[5]
    let d = m[6] * (left + 0.5) + m[7] * py + m[8]
    for (let x = left; x < right; x += 1, o += 4, nx += m[0], ny += m[3], d += m[6]) {
      const u = (nx / d) * detail - 0.5
      const v = (ny / d) * detail - 0.5
      const iu = Math.floor(u)
      const iv = Math.floor(v)
      if (iu < 0 || iv < 0 || iu >= sw - 1 || iv >= sh - 1) continue
      const fu = u - iu
      const fv = v - iv
      const i = (iv * sw + iu) * 4
      const j = i + sw * 4
      const w0 = (1 - fu) * (1 - fv) * from[i + 3]
      const w1 = fu * (1 - fv) * from[i + 7]
      const w2 = (1 - fu) * fv * from[j + 3]
      const w3 = fu * fv * from[j + 7]
      const alpha = w0 + w1 + w2 + w3
      if (alpha < 0.5) continue
      to[o] = (from[i] * w0 + from[i + 4] * w1 + from[j] * w2 + from[j + 4] * w3) / alpha + 0.5
      to[o + 1] = (from[i + 1] * w0 + from[i + 5] * w1 + from[j + 1] * w2 + from[j + 5] * w3) / alpha + 0.5
      to[o + 2] = (from[i + 2] * w0 + from[i + 6] * w1 + from[j + 2] * w2 + from[j + 6] * w3) / alpha + 0.5
      to[o + 3] = alpha + 0.5
    }
  }
  const sheet = document.createElement('canvas')
  sheet.width = out.width
  sheet.height = out.height
  sheet.getContext('2d')?.putImageData(out, 0, 0)
  ctx.save()
  ctx.resetTransform()
  ctx.drawImage(sheet, left, top)
  ctx.restore()
}

/** The top of the laptop's lower half: keys and touchpad. */
function drawDeck(ctx: CanvasRenderingContext2D, g: DeviceGeometry, finish: Finish, angle: Angle, at: Projector) {
  const base = g.base
  if (!base) return
  const shade = FINISHES[finish]
  const place = deckPlace(g, angle)
  const patch = (edge: readonly Point[], colour: string) =>
    fillShape(
      ctx,
      edge.map((point) => {
        const { x, y, z } = place(point.x, Math.max(0, point.y))
        return at(x, y, z)
      }),
      colour,
    )
  const box = (x: number, y: number, w: number, h: number, colour: string, r = 6) =>
    patch(outline({ x, y, w, h, r }), colour)
  box(base.x, -40, base.w, DECK + 40, shade.body, 40)
  const side = base.w * 0.09
  const keysW = base.w - side * 2
  box(base.x + side - 10, 60, keysW + 20, 520, '#141416', 14)
  const rows = [
    ...[14, 14, 13, 12, 11].map((count) => Array.from({ length: count }, () => 1)),
    [1, 1, 1, 1.2, 5.4, 1.2, 1, 1, 1],
  ]
  rows.forEach((keys, row) => {
    const unit = keysW / keys.reduce((sum, n) => sum + n, 0)
    let x = base.x + side
    for (const n of keys) {
      box(x + 4, 72 + row * 84, n * unit - 8, 74, '#2c2c30', 10)
      x += n * unit
    }
  })
  box(base.x + base.w * 0.31, 630, base.w * 0.38, 380, shade.base, 18)
}

function drawDevice(
  ctx: CanvasRenderingContext2D,
  g: DeviceGeometry,
  look: Look,
  image: MockImage,
  angle: Angle,
  shadow: number,
  scale: number,
  x: number,
  y: number,
) {
  const at = projector(g, angle)
  const flat = isFlat(angle)
  const hulls = solidsOf(g, angle).map((solid) => outlineOf(solid, at))
  ctx.save()
  ctx.setTransform(scale, 0, 0, scale, x, y)
  if (shadow > 0) {
    ctx.save()
    ctx.shadowColor = `rgba(0, 0, 0, ${0.12 + shadow * 0.33})`
    ctx.shadowBlur = (16 + shadow * 70) * scale
    ctx.shadowOffsetY = (6 + shadow * 26) * scale
    ctx.beginPath()
    for (const points of hulls) trace(ctx, points)
    ctx.fillStyle = '#000000'
    ctx.fill()
    ctx.restore()
  }
  if (flat) {
    ctx.rotate((angle.tilt * Math.PI) / 180)
    ctx.translate(-g.width / 2, -g.height / 2)
    drawFlat(ctx, g, look, image)
    ctx.restore()
    return
  }
  const shade = FINISHES[look.finish]
  // Back to front: the foot of a monitor, the panel, then the keyboard.
  if (g.stand) {
    fillShape(ctx, hulls[1], shade.edge)
    fillShape(ctx, hulls[2], shade.base)
  }
  const depth = DEPTHS[g.id] ?? 0
  if (depth) {
    fillShape(ctx, hulls[0], shade.edge)
    fillShape(ctx, outlineOf(extrude(outline(g.body), 0, depth * 0.4), at), shade.base)
  }
  drawTurned(ctx, g, look, image, at, scale, x, y)
  if (g.base) {
    fillShape(ctx, hulls[1], shade.edge)
    drawDeck(ctx, g, look.finish, angle, at)
  }
  ctx.restore()
}

export type Mockup = {
  looks: Look[]
  arrangement: Arrangement
  angle: Angle
  /** The devices at the sides face the middle one. */
  mirror: boolean
  background: Fill
  /** A picture behind everything, in place of the fill. */
  backdrop?: { image: NonNullable<MockImage>; blur: number } | null
  /** 0 to 1. */
  shadow: number
  /** Space around the scene, in base pixels. */
  padding: number
  size: CanvasSize
  /** 1 keeps every device on the page; more lets them run off its edge. */
  grow?: number
  heading: string
  headingColour: string
}

const HEADING = `700 100px ${UI_FONT}`

function headingLines(text: string, width: number): { lines: string[]; size: number } {
  if (!text.trim()) return { lines: [], size: 0 }
  const size = width * 0.075
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return { lines: [text], size }
  ctx.font = HEADING
  const lines = wrapText((words) => (ctx.measureText(words).width * size) / 100, text.trim(), width * 0.86)
  return { lines, size }
}

export type MockupPlan = {
  page: Page
  scene: Scene
  geometry: DeviceGeometry[]
  angles: Angle[]
}

export function planMockup(mockup: Mockup, images: readonly MockImage[]): MockupPlan {
  const geometry = mockup.looks.map((look, i) => geometryOf(look, images[i] ?? null))
  const angles = sceneAngles(geometry.length, mockup.angle, mockup.mirror)
  const boxes = geometry.map((g, i) => {
    const at = projector(g, angles[i])
    return boundsOf(solidsOf(g, angles[i]).flatMap((solid) => outlineOf(solid, at)))
  })
  const scene = layoutScene(boxes, mockup.arrangement)
  const page = layoutPage(scene, mockup.padding, mockup.size, (width) => {
    const { lines, size } = headingLines(mockup.heading, width)
    return lines.length * size * 1.18
  })
  return { page, scene, geometry, angles }
}

/** Pixels of the finished picture. A store size is exact; anything else is `times` the base size, up to `most`. */
export function mockupPixels(page: Page, size: CanvasSize, times: number, most = 8000) {
  if (size.exact) return { ...size.exact, scale: size.exact.width / page.width }
  const scale = Math.max(0.05, Math.min(times, most / Math.max(page.width, page.height)))
  return {
    width: Math.max(1, Math.round(page.width * scale)),
    height: Math.max(1, Math.round(page.height * scale)),
    scale,
  }
}

/** Paints the whole mockup on a canvas of this size. */
export function drawMockup(
  canvas: HTMLCanvasElement,
  mockup: Mockup,
  images: readonly MockImage[],
  plan: MockupPlan,
  pixels: { width: number; height: number; scale: number },
): void {
  canvas.width = pixels.width
  canvas.height = pixels.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { scale } = pixels
  if (mockup.backdrop) {
    const { image, blur } = mockup.backdrop
    // A blurred picture fades towards its own edge, so it is laid a little over the page.
    const over = blur > 0 ? 1.08 : 1
    const box = fitRect(image.width, image.height, pixels.width * over, pixels.height * over, 'cover')
    const fit = image.width / box.w
    const crop = { sx: -box.x * fit, sy: -box.y * fit, sw: pixels.width * over * fit, sh: pixels.height * over * fit }
    const edgeX = (pixels.width * (over - 1)) / 2
    const edgeY = (pixels.height * (over - 1)) / 2
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, pixels.width, pixels.height)
    ctx.imageSmoothingQuality = 'high'
    drawSoftBlur(
      ctx,
      image.source,
      crop,
      { x: -edgeX, y: -edgeY, w: pixels.width * over, h: pixels.height * over },
      blur / 100,
    )
  } else {
    paintFill(ctx, mockup.background, 0, 0, pixels.width, pixels.height)
  }
  const { page, scene } = plan
  if (page.heading) {
    const { lines, size } = headingLines(mockup.heading, page.width)
    ctx.save()
    ctx.scale(scale, scale)
    ctx.font = HEADING.replace('100px', `${size}px`)
    ctx.fillStyle = mockup.headingColour
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const top = Math.max(mockup.padding, size * 0.6)
    lines.forEach((line, i) => ctx.fillText(line, page.width / 2, top + (i + 0.5) * size * 1.18))
    ctx.restore()
  }
  const grow = mockup.grow ?? 1
  // Under a heading the devices grow downwards, away from the words.
  const midX = page.x + scene.width / 2
  const midY = page.heading ? page.y : page.y + scene.height / 2
  for (const spot of scene.devices) {
    drawDevice(
      ctx,
      plan.geometry[spot.index],
      mockup.looks[spot.index],
      images[spot.index] ?? null,
      plan.angles[spot.index],
      mockup.shadow,
      scale * spot.scale * grow,
      (midX + (page.x + spot.x - midX) * grow) * scale,
      (midY + (page.y + spot.y - midY) * grow) * scale,
    )
  }
}

/** One screenshot in a window, with the pixels it came with. For pipelines, where nobody turns any knobs. */
export function frameScreenshot(
  picture: HTMLCanvasElement,
  options: { device: DeviceId; dark: boolean; stops: string[]; padding: number; size: string },
): HTMLCanvasElement {
  const [first] = options.stops
  const image = { source: picture, width: picture.width, height: picture.height }
  const look: Look = {
    device: options.device,
    finish: 'black',
    landscape: false,
    theme: options.dark ? 'dark' : 'light',
    url: '',
    tabTitle: '',
    windowTitle: '',
    fit: 'cover',
    posX: 0,
    posY: 0,
    zoom: 100,
  }
  const { screen } = geometryOf(look, image)
  const mockup: Mockup = {
    looks: [look],
    arrangement: 'row',
    angle: { turn: 0, lean: 0, tilt: 0 },
    mirror: false,
    background: {
      kind: options.stops.length > 1 ? 'gradient' : 'solid',
      color: first,
      stops: options.stops,
      angle: 135,
    },
    shadow: 0.6,
    padding: Math.max(screen.w, screen.h) * options.padding,
    size: canvasSize(options.size, false),
    heading: '',
    headingColour: '#ffffff',
  }
  const plan = planMockup(mockup, [image])
  const canvas = document.createElement('canvas')
  drawMockup(canvas, mockup, [image], plan, mockupPixels(plan.page, mockup.size, picture.width / screen.w))
  return canvas
}
