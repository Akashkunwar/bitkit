import {
  BROWSER_TABS,
  FINISHES,
  deviceGeometry,
  fitRect,
  isWindow,
  layoutMockup,
  type DeviceGeometry,
  type DeviceId,
  type Finish,
  type FitMode,
  type RoundRect,
} from '../../lib/deviceMock'
import { fontStack, paintFill, type Fill } from '../../lib/canvasPaint'

export type MockOptions = {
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
  background: Fill
  /** 0–1. */
  shadow: number
  padding: number
  tilt: number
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

export function mockGeometry(options: MockOptions, image: MockImage): DeviceGeometry {
  return deviceGeometry(options.device, {
    landscape: options.landscape,
    content: image ? { w: image.width, h: image.height } : null,
  })
}

export function mockLayout(options: MockOptions, image: MockImage) {
  return layoutMockup(mockGeometry(options, image), options.padding, options.tilt)
}

/** Outline of the whole device, used for the drop shadow. */
function silhouette(ctx: CanvasRenderingContext2D, g: DeviceGeometry) {
  ctx.beginPath()
  ctx.roundRect(g.body.x, g.body.y, g.body.w, g.body.h, g.body.r)
  if (g.base) ctx.roundRect(g.base.x, g.base.y, g.base.w, g.base.h, [2, 2, g.base.h * 0.6, g.base.h * 0.6])
  if (g.stand) {
    ctx.rect(g.stand.neck.x, g.stand.neck.y, g.stand.neck.w, g.stand.neck.h)
    ctx.roundRect(g.stand.foot.x, g.stand.foot.y, g.stand.foot.w, g.stand.foot.h, g.stand.foot.r)
  }
}

function drawPlaceholder(ctx: CanvasRenderingContext2D, screen: RoundRect, dark: boolean) {
  const gradient = ctx.createLinearGradient(screen.x, screen.y, screen.x + screen.w, screen.y + screen.h)
  gradient.addColorStop(0, dark ? '#1f2937' : '#e5e7eb')
  gradient.addColorStop(1, dark ? '#111827' : '#f3f4f6')
  ctx.fillStyle = gradient
  ctx.fillRect(screen.x, screen.y, screen.w, screen.h)
  ctx.fillStyle = dark ? '#6b7280' : '#9ca3af'
  ctx.font = `600 ${Math.round(Math.min(screen.w, screen.h) * 0.06)}px ${UI_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('Your screenshot', screen.x + screen.w / 2, screen.y + screen.h / 2, screen.w * 0.8)
}

function drawScreen(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: MockOptions, image: MockImage) {
  const s = g.screen
  ctx.save()
  rr(ctx, s.x, s.y, s.w, s.h, isWindow(g.id) ? [0, 0, g.body.r, g.body.r] : s.r)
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
    drawPlaceholder(ctx, s, dark || !isWindow(g.id))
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

function drawHandheld(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: MockOptions, image: MockImage) {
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

function drawLaptop(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: MockOptions, image: MockImage) {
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

function drawMonitor(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: MockOptions, image: MockImage) {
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

function drawBrowser(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: MockOptions, image: MockImage) {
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

function drawWindow(ctx: CanvasRenderingContext2D, g: DeviceGeometry, options: MockOptions, image: MockImage) {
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

/** Paints the whole mockup at `scale` (1 = base size). */
export function drawMockup(canvas: HTMLCanvasElement, options: MockOptions, image: MockImage, scale: number): void {
  const g = mockGeometry(options, image)
  const layout = layoutMockup(g, options.padding, options.tilt)
  canvas.width = Math.max(1, Math.round(layout.width * scale))
  canvas.height = Math.max(1, Math.round(layout.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, layout.width, layout.height)
  paintFill(ctx, options.background, 0, 0, layout.width, layout.height)
  ctx.translate(layout.cx, layout.cy)
  ctx.rotate(layout.angle)
  ctx.translate(-g.width / 2, -g.height / 2)

  if (options.shadow > 0) {
    ctx.save()
    ctx.shadowColor = `rgba(0, 0, 0, ${0.12 + options.shadow * 0.33})`
    ctx.shadowBlur = (16 + options.shadow * 70) * scale
    ctx.shadowOffsetY = (6 + options.shadow * 26) * scale
    silhouette(ctx, g)
    ctx.fillStyle = '#000000'
    ctx.fill()
    ctx.restore()
  }

  if (g.id === 'laptop') drawLaptop(ctx, g, options, image)
  else if (g.id === 'monitor') drawMonitor(ctx, g, options, image)
  else if (g.id === 'browser') drawBrowser(ctx, g, options, image)
  else if (g.id === 'window-mac' || g.id === 'window-win') drawWindow(ctx, g, options, image)
  else drawHandheld(ctx, g, options, image)
}
