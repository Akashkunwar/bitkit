import {
  box,
  BUBBLE,
  clip,
  cover,
  drawFace,
  drawMark,
  font,
  HEART,
  RTL,
  startDrawing,
  wrapText,
  type Picture,
} from '../../lib/mockupPaint'
import { initial, minutesText, readUsage } from '../../lib/screenText'
import type { ScreenKind, ScreenSpec } from '../../lib/socialScreens'
import type { Work } from './work'

type Ctx = CanvasRenderingContext2D
export type ScreenPictures = { avatar?: Picture; photo?: Picture; tiles?: (Picture | undefined)[] }
type Scene = {
  ctx: Ctx
  work: Work
  pictures: ScreenPictures
  L: (en: string, hi: string) => string
  width: number
  height: number
}

/** Small tools of their own, which draw no picture. */
export const isHelper = ({ kind }: ScreenSpec) => ['lists', 'stamp', 'share', 'bias'].includes(kind)

const PHONE = { width: 432, height: 768 }
export const screenSize = ({ kind }: ScreenSpec) =>
  kind === 'award' ? { width: 640, height: 360 } : kind === 'wanted' ? { width: 432, height: 576 } : PHONE

/** Where the "Mock-up" mark covers nothing: its height above the foot of the picture. */
const MARK_AT: Partial<Record<ScreenKind, number>> = { story: 92, reel: 24, profile: 74, lock: 118 }

export function drawScreen(
  canvas: HTMLCanvasElement,
  spec: ScreenSpec,
  work: Work,
  pictures: ScreenPictures,
  hindi: boolean,
  mark: string | null,
  scale: number,
): void {
  const { width, height } = screenSize(spec)
  const ctx = startDrawing(canvas, { width, height }, scale)
  if (!ctx) return
  const L = (en: string, hi: string) => (hindi ? hi : en)
  PAINT[spec.kind]?.({ ctx, work, pictures, L, width, height })
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (mark) drawMark(ctx, mark, width / 2, height - (MARK_AT[spec.kind] ?? 24))
}

// --- small pieces ---

type Words = { size: number; weight?: number; colour?: string; align?: CanvasTextAlign; room?: number }

/** One line, cut short with … when it is too long. */
function say(ctx: Ctx, text: string, x: number, y: number, { size, weight, colour, align = 'left', room }: Words) {
  ctx.font = font(size, weight)
  if (colour) ctx.fillStyle = colour
  ctx.textAlign = align
  ctx.fillText(room ? clip(ctx, text, room) : text, x, y)
  ctx.textAlign = 'left'
}

type Block = Words & { room: number; line: number; most: number; draw?: boolean }

/** Several lines from the top down. Gives back the height they take. */
function tell(ctx: Ctx, text: string, x: number, y: number, block: Block): number {
  const { size, weight, colour, align = 'left', room, line, most, draw = true } = block
  if (!text.trim()) return 0
  ctx.font = font(size, weight)
  const all = wrapText((part) => ctx.measureText(part).width, text, room)
  const rows = all.slice(0, most)
  if (all.length > most) rows[most - 1] = clip(ctx, `${rows[most - 1]} ${all[most]}  `, room)
  if (draw) {
    if (colour) ctx.fillStyle = colour
    rows.forEach((row, index) => {
      const rtl = align === 'left' && RTL.test(row)
      ctx.direction = RTL.test(row) ? 'rtl' : 'ltr'
      ctx.textAlign = rtl ? 'right' : align
      ctx.fillText(row, rtl ? x + room : x, y + size + index * line)
    })
    ctx.direction = 'ltr'
    ctx.textAlign = 'left'
  }
  return rows.length * line
}

/** An outline drawn on a 24 by 24 grid. */
function icon(ctx: Ctx, shapes: string | string[], x: number, y: number, size: number, colour: string, fill = false) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 24, size / 24)
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = colour
  ctx.fillStyle = colour
  for (const shape of [shapes].flat()) {
    const path = new Path2D(shape)
    if (fill) ctx.fill(path)
    else ctx.stroke(path)
  }
  ctx.restore()
}

const SEND = [
  'M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z',
  'm21.854 2.147-10.94 10.939',
]
const PHONE_SHAPE =
  'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384'
const MIC_OFF = [
  'M12 19v3',
  'M15 9.34V5a3 3 0 0 0-5.68-1.33',
  'M16.95 16.95A7 7 0 0 1 5 12v-2',
  'M18.89 13.23A7 7 0 0 0 19 12v-2',
  'm2 2 20 20',
  'M9 9v3a3 3 0 0 0 5.12 2.12',
]
const VIDEO = [
  'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5',
  'M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
]
const SPEAKER = [
  'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z',
  'M16 9a5 5 0 0 1 0 6',
  'M19.364 18.364a9 9 0 0 0 0-12.728',
]
const KEYPAD = [5, 12, 19].flatMap((y) =>
  [5, 12, 19].map((x) => `M${x - 1.6} ${y}a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0`),
)
const PLUS = 'M12 4v16M4 12h16'
const PERSON = 'M20 21a8 8 0 0 0-16 0M12 3a5 5 0 1 0 0 10a5 5 0 0 0 0-10'
const MUSIC = 'M12 18V2l7 4M8 14a4 4 0 1 0 0 8a4 4 0 0 0 0-8'
const TORCH = [
  'M12 13v1',
  'M17 2a1 1 0 0 1 1 1v4a3 3 0 0 1-.6 1.8l-.6.8A4 4 0 0 0 16 12v8a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2v-8a4 4 0 0 0-.8-2.4l-.6-.8A3 3 0 0 1 6 7V3a1 1 0 0 1 1-1z',
  'M6 6h12',
]
const CAMERA = [
  'M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z',
  'M12 10a3 3 0 1 0 0 6a3 3 0 0 0 0-6',
]
const LOCK = ['M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M7 11V7a5 5 0 0 1 10 0v4']
const BACK = 'm15 18-6-6 6-6'
const SHARE = ['M12 3v12', 'm17 8-5-5-5 5', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4']
const GRID = 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 9h18M3 15h18M9 3v18M15 3v18'
const CLOSE = 'M18 6 6 18M6 6l12 12'

function slope(ctx: Ctx, stops: string[], x0: number, y0: number, x1: number, y1: number) {
  const paint = ctx.createLinearGradient(x0, y0, x1, y1)
  stops.forEach((stop, index) => paint.addColorStop(index / (stops.length - 1), stop))
  return paint
}

/** The visitor's photo, or an evening over hills when there is none. */
function backdrop(ctx: Ctx, photo: Picture | undefined, width: number, height: number) {
  if (photo) return cover(ctx, photo, 0, 0, width, height)
  ctx.fillStyle = slope(ctx, ['#27306b', '#8a4f8f', '#f08a72', '#f8c98b'], 0, 0, 0, height * 0.72)
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#ffe3b0'
  ctx.beginPath()
  ctx.arc(width * 0.68, height * 0.52, width * 0.1, 0, Math.PI * 2)
  ctx.fill()
  const hills: [string, number, number][] = [
    ['#7b4a7d', 0.6, 1.3],
    ['#4c3566', 0.7, 0.2],
    ['#231d3f', 0.82, 2.4],
  ]
  for (const [colour, top, turn] of hills) {
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.moveTo(0, height)
    for (let x = 0; x <= width; x += 6) {
      const wave = Math.sin((x / width) * 5 + turn) * 0.035 + Math.sin((x / width) * 11 + turn * 2) * 0.012
      ctx.lineTo(x, height * (top + wave))
    }
    ctx.lineTo(width, height)
    ctx.fill()
  }
}

/** Darkens an edge, so white words can be read on any photo. */
function shade(ctx: Ctx, from: number, to: number, width: number) {
  ctx.fillStyle = slope(ctx, ['rgba(0,0,0,0.62)', 'rgba(0,0,0,0)'], 0, from, 0, to)
  ctx.fillRect(0, Math.min(from, to), width, Math.abs(to - from))
}

function statusBar({ ctx, work, width }: Scene, colour: string) {
  say(ctx, work.clock, 26, 27, { size: 15, weight: 600, colour, room: 110 })
  ctx.fillStyle = colour
  for (let bar = 0; bar < 4; bar += 1) ctx.fillRect(width - 88 + bar * 5, 24 - bar * 2.6, 3.4, 3 + bar * 2.6)
  ctx.strokeStyle = colour
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.roundRect(width - 58, 15.5, 25, 12, 3.6)
  ctx.stroke()
  box(ctx, width - 56, 17.5, 16, 8, 2, colour)
  box(ctx, width - 31.6, 19.5, 2, 4, 1, colour)
}

const homeBar = (ctx: Ctx, width: number, height: number, colour: string) =>
  box(ctx, width / 2 - 66, height - 12, 132, 5, 3, colour)

// --- the ten screens ---

function story({ ctx, work, pictures, L, width, height }: Scene) {
  backdrop(ctx, pictures.photo, width, height)
  shade(ctx, 0, 150, width)
  shade(ctx, height, height - 170, width)
  const part = (width - 24 - 8) / 3
  for (let at = 0; at < 3; at += 1)
    box(ctx, 12 + at * (part + 4), 12, part, 2.6, 2, at === 0 ? '#ffffff' : 'rgba(255,255,255,0.42)')
  box(ctx, 12 + part + 4, 12, part * 0.45, 2.6, 2, '#ffffff')
  drawFace(ctx, pictures.avatar, work.name, 32, 45, 17)
  const handle = work.handle.replace(/^@/, '')
  say(ctx, handle, 58, 50, { size: 15, weight: 600, colour: '#ffffff', room: 220 })
  const after = 58 + ctx.measureText(clip(ctx, handle, 220)).width + 8
  say(ctx, work.ago, after, 50, { size: 15, colour: 'rgba(255,255,255,0.75)', room: 70 })
  ctx.fillStyle = '#ffffff'
  for (const dot of [0, 6, 12]) {
    ctx.beginPath()
    ctx.arc(width - 74 + dot, 45, 1.9, 0, Math.PI * 2)
    ctx.fill()
  }
  icon(ctx, CLOSE, width - 40, 33, 25, '#ffffff')
  const block = { size: 27, weight: 700, room: width - 92, line: 36, most: 8, align: 'center' as const }
  const tall = tell(ctx, work.caption, width / 2, 0, { ...block, draw: false })
  if (tall) {
    const top = height * 0.44 - tall / 2
    ctx.font = font(27, 700)
    const rows = wrapText((text) => ctx.measureText(text).width, work.caption, block.room)
    const wide = Math.max(...rows.map((row) => ctx.measureText(row).width))
    box(ctx, width / 2 - wide / 2 - 16, top - 9, wide + 32, tall + 16, 12, 'rgba(0,0,0,0.55)')
    tell(ctx, work.caption, width / 2, top, { ...block, colour: '#ffffff' })
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.roundRect(16, height - 64, width - 126, 44, 22)
  ctx.stroke()
  say(ctx, L('Send message', 'संदेश भेजें'), 36, height - 37, { size: 15, colour: '#ffffff' })
  icon(ctx, HEART, width - 94, height - 55, 27, '#ffffff')
  icon(ctx, SEND, width - 48, height - 55, 26, '#ffffff')
}

function reel({ ctx, work, pictures, L, width, height }: Scene) {
  backdrop(ctx, pictures.photo, width, height)
  shade(ctx, 0, 110, width)
  shade(ctx, height, height - 260, width)
  say(ctx, L('Reels', 'रील'), 20, 44, { size: 23, weight: 700, colour: '#ffffff' })
  icon(ctx, CAMERA, width - 48, 22, 28, '#ffffff')
  const side = width - 48
  const actions: [string | string[], string][] = [
    [HEART, work.likes],
    [BUBBLE, work.comments],
    [SEND, work.shares],
  ]
  actions.forEach(([shape, count], index) => {
    const y = height - 330 + index * 68
    icon(ctx, shape, side, y, 30, '#ffffff')
    say(ctx, count, side + 15, y + 50, { size: 13, weight: 600, colour: '#ffffff', align: 'center', room: 62 })
  })
  ctx.fillStyle = '#ffffff'
  for (const dot of [0, 7, 14]) {
    ctx.beginPath()
    ctx.arc(side + 15, height - 116 + dot, 2.1, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(side - 1, height - 82, 32, 32, 8)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.clip()
  if (pictures.avatar) cover(ctx, pictures.avatar, side - 1, height - 82, 32, 32)
  else {
    ctx.fillStyle = '#6f7fb5'
    ctx.fillRect(side - 1, height - 82, 32, 32)
    icon(ctx, MUSIC, side + 6, height - 75, 18, '#ffffff')
  }
  ctx.restore()

  const room = width - 100
  const caption = { size: 15, room, line: 21, most: 3 }
  const tall = tell(ctx, work.caption, 20, 0, { ...caption, draw: false })
  const foot = height - 56
  const top = foot - 26 - tall
  drawFace(ctx, pictures.avatar, work.name, 38, top - 28, 18)
  const handle = work.handle.replace(/^@/, '')
  say(ctx, handle, 66, top - 22, { size: 16, weight: 650, colour: '#ffffff', room: 160 })
  const button = 66 + ctx.measureText(clip(ctx, handle, 160)).width + 12
  const follow = L('Follow', 'फ़ॉलो करें')
  ctx.font = font(13.5, 600)
  const wide = ctx.measureText(follow).width + 22
  ctx.beginPath()
  ctx.roundRect(button, top - 41, wide, 27, 8)
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 1.2
  ctx.stroke()
  say(ctx, follow, button + 11, top - 22.5, { size: 13.5, weight: 600, colour: '#ffffff' })
  tell(ctx, work.caption, 20, top, { ...caption, colour: '#ffffff' })
  if (work.sound.trim()) {
    ctx.font = font(13)
    const text = clip(ctx, work.sound, room - 60)
    box(ctx, 20, foot - 20, ctx.measureText(text).width + 40, 26, 13, 'rgba(255,255,255,0.2)')
    icon(ctx, MUSIC, 29, foot - 14, 14, '#ffffff')
    say(ctx, text, 49, foot - 2, { size: 13, colour: '#ffffff' })
  }
}

function profile({ ctx, work, pictures, L, width, height }: Scene) {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  const ink = '#111111'
  statusBar({ ctx, work, pictures, L, width, height }, ink)
  icon(ctx, BACK, 8, 48, 28, ink)
  say(ctx, work.handle.replace(/^@/, ''), 46, 69, { size: 20, weight: 700, colour: ink, room: width - 110 })
  ctx.fillStyle = ink
  for (const dot of [0, 7, 14]) {
    ctx.beginPath()
    ctx.arc(width - 38 + dot, 62, 2.1, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.strokeStyle = slope(ctx, ['#f9ce34', '#ee2a7b', '#6228d7'], 20, 178, 108, 92)
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(64, 136, 44, 0, Math.PI * 2)
  ctx.stroke()
  drawFace(ctx, pictures.avatar, work.name, 64, 136, 39)
  const counts = [
    [work.posts, L('posts', 'पोस्ट')],
    [work.followers, L('followers', 'फ़ॉलोअर')],
    [work.following, L('following', 'फ़ॉलो')],
  ]
  counts.forEach(([count, label], index) => {
    const x = 176 + index * 96
    say(ctx, count, x, 134, { size: 18, weight: 700, colour: ink, align: 'center', room: 88 })
    say(ctx, label, x, 153, { size: 13.5, colour: ink, align: 'center', room: 90 })
  })
  say(ctx, work.name, 18, 207, { size: 15, weight: 700, colour: ink, room: width - 36 })
  const bio = tell(ctx, work.bio, 18, 213, { size: 14.5, colour: ink, room: width - 36, line: 20, most: 4 })
  const buttons = 226 + bio
  const half = (width - 36 - 8) / 2
  box(ctx, 18, buttons, half, 34, 8, '#0a6fe0')
  say(ctx, L('Follow', 'फ़ॉलो करें'), 18 + half / 2, buttons + 22, {
    size: 14.5,
    weight: 650,
    colour: '#ffffff',
    align: 'center',
  })
  box(ctx, 26 + half, buttons, half, 34, 8, '#efefef')
  say(ctx, L('Message', 'संदेश'), 26 + half * 1.5, buttons + 22, {
    size: 14.5,
    weight: 650,
    colour: ink,
    align: 'center',
  })
  const tabs = buttons + 48
  icon(ctx, GRID, width / 4 - 12, tabs + 6, 24, ink)
  icon(ctx, PERSON, (width * 3) / 4 - 12, tabs + 6, 24, '#8a8a8a')
  ctx.fillStyle = ink
  ctx.fillRect(0, tabs + 38, width / 2, 1.6)
  const foot = 54
  const start = tabs + 41
  const cell = (width - 4) / 3
  const soft = ['#f2b8a0', '#9fc5d8', '#e6d28f', '#b5cfa5', '#c9a7cf', '#8fa9c9', '#e59f9f', '#a8d1c4', '#d8c1a3']
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, start, width, height - foot - start)
  ctx.clip()
  for (let at = 0; at < 12; at += 1) {
    const x = (at % 3) * (cell + 2)
    const y = start + Math.floor(at / 3) * (cell + 2)
    const tile = pictures.tiles?.[at]
    if (tile) cover(ctx, tile, x, y, cell, cell)
    else {
      ctx.fillStyle = soft[at % soft.length]
      ctx.fillRect(x, y, cell, cell)
      icon(ctx, CAMERA, x + cell / 2 - 15, y + cell / 2 - 15, 30, 'rgba(255,255,255,0.75)')
    }
  }
  ctx.restore()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, height - foot, width, foot)
  ctx.fillStyle = '#dbdbdb'
  ctx.fillRect(0, height - foot, width, 1)
  const home = ['M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z']
  const search = ['M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14', 'm21 21-5-5']
  ;[home, search, [PLUS], [HEART]].forEach((shape, index) =>
    icon(ctx, shape, 30 + index * 88 - 1, height - foot + 9, 24, ink),
  )
  drawFace(ctx, undefined, work.name, 394, height - foot + 21, 13)
  homeBar(ctx, width, height + 4, ink)
}

function call({ ctx, work, pictures, L, width, height }: Scene) {
  if (pictures.photo) {
    cover(ctx, pictures.photo, 0, 0, width, height)
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
  } else ctx.fillStyle = slope(ctx, ['#3b4a5e', '#1d2531', '#12161d'], 0, 0, width * 0.4, height)
  ctx.fillRect(0, 0, width, height)
  statusBar({ ctx, work, pictures, L, width, height }, '#ffffff')
  say(ctx, work.callState, width / 2, 98, {
    size: 18,
    colour: 'rgba(255,255,255,0.78)',
    align: 'center',
    room: width - 60,
  })
  say(ctx, work.name, width / 2, 142, { size: 36, weight: 500, colour: '#ffffff', align: 'center', room: width - 50 })
  drawFace(ctx, pictures.avatar, work.name, width / 2, 290, 84)
  const keys: [string | string[], string, boolean][] = [
    [SPEAKER, L('Speaker', 'स्पीकर'), false],
    [VIDEO, L('Video', 'वीडियो'), false],
    [MIC_OFF, L('Mute', 'म्यूट'), false],
    [PLUS, L('Add', 'जोड़ें'), false],
    [PHONE_SHAPE, L('End', 'काटें'), true],
    [KEYPAD, L('Keypad', 'कीपैड'), false],
  ]
  keys.forEach(([shape, label, end], index) => {
    const x = width / 2 + ((index % 3) - 1) * 122
    const y = 496 + Math.floor(index / 3) * 122
    ctx.fillStyle = end ? '#eb4034' : 'rgba(255,255,255,0.2)'
    ctx.beginPath()
    ctx.arc(x, y, 38, 0, Math.PI * 2)
    ctx.fill()
    if (end) {
      ctx.save()
      ctx.translate(x, y + 5)
      ctx.rotate((135 * Math.PI) / 180)
      icon(ctx, shape, -17, -17, 34, '#ffffff', true)
      ctx.restore()
    } else icon(ctx, shape, x - 16, y - 16, 32, '#ffffff', shape === KEYPAD)
    say(ctx, label, x, y + 60, { size: 14, colour: '#ffffff', align: 'center', room: 112 })
  })
}

function lock({ ctx, work, pictures, width, height }: Scene) {
  backdrop(ctx, pictures.photo, width, height)
  ctx.fillStyle = 'rgba(0,0,0,0.12)'
  ctx.fillRect(0, 0, width, height)
  shade(ctx, 0, 260, width)
  icon(ctx, LOCK, width / 2 - 11, 26, 22, '#ffffff')
  say(ctx, work.day, width / 2, 92, { size: 21, weight: 500, colour: '#ffffff', align: 'center', room: width - 50 })
  say(ctx, work.clock, width / 2, 184, { size: 92, weight: 600, colour: '#ffffff', align: 'center', room: width - 30 })

  const room = width - 32 - 84
  const words = { size: 15.5, room, line: 21, most: 5 }
  const tall = tell(ctx, work.notice, 0, 0, { ...words, draw: false })
  const top = 236
  box(ctx, 16, top, width - 32, Math.max(78, tall + 52), 22, 'rgba(246,246,248,0.93)')
  const face = top + Math.max(78, tall + 52) / 2
  box(ctx, 30, face - 21, 42, 42, 10, '#2f9e5b')
  if (pictures.avatar) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(30, face - 21, 42, 42, 10)
    ctx.clip()
    cover(ctx, pictures.avatar, 30, face - 21, 42, 42)
    ctx.restore()
  } else say(ctx, initial(work.app), 51, face + 8, { size: 22, weight: 700, colour: '#ffffff', align: 'center' })
  ctx.font = font(13.5)
  const ago = clip(ctx, work.ago, 90)
  const agoWide = ctx.measureText(ago).width
  say(ctx, ago, width - 32, top + 28, { size: 13.5, colour: '#5b5b60', align: 'right' })
  say(ctx, [work.name, work.app].filter((text) => text.trim()).join(' · '), 86, top + 28, {
    size: 15.5,
    weight: 650,
    colour: '#111111',
    room: room - agoWide - 6,
  })
  tell(ctx, work.notice, 86, top + 34, { ...words, colour: '#111111' })
  for (const [shape, x] of [
    [TORCH, 66],
    [CAMERA, width - 66],
  ] as const) {
    ctx.fillStyle = 'rgba(20,20,24,0.5)'
    ctx.beginPath()
    ctx.arc(x, height - 70, 27, 0, Math.PI * 2)
    ctx.fill()
    icon(ctx, [...shape], x - 13, height - 83, 26, '#ffffff')
  }
  homeBar(ctx, width, height, '#ffffff')
}

function note(scene: Scene) {
  const { ctx, work, L, width, height } = scene
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  statusBar(scene, '#111111')
  const gold = '#a86a00'
  icon(ctx, BACK, 8, 48, 28, gold)
  say(ctx, L('Notes', 'नोट्स'), 38, 68, { size: 18, colour: gold })
  icon(ctx, SHARE, width - 82, 49, 24, gold)
  ctx.strokeStyle = gold
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.arc(width - 30, 61, 11.5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = gold
  for (const dot of [-5, 0, 5]) {
    ctx.beginPath()
    ctx.arc(width - 30 + dot, 61, 1.5, 0, Math.PI * 2)
    ctx.fill()
  }
  say(ctx, [work.day, work.clock].filter((text) => text.trim()).join(', '), width / 2, 104, {
    size: 13,
    colour: '#6b6b70',
    align: 'center',
    room: width - 40,
  })
  const head = tell(ctx, work.noteTitle, 22, 122, {
    size: 27,
    weight: 700,
    colour: '#111111',
    room: width - 44,
    line: 34,
    most: 3,
  })
  const top = 130 + head
  tell(ctx, work.note, 22, top, {
    size: 17.5,
    colour: '#111111',
    room: width - 44,
    line: 26,
    most: Math.floor((height - 96 - top) / 26),
  })
  ctx.fillStyle = '#e3e3e6'
  ctx.fillRect(0, height - 62, width, 1)
  icon(ctx, 'M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13', 32, height - 48, 22, gold)
  icon(ctx, 'M12 20h9M16.4 3.6a2 2 0 0 1 3 3L7 19l-4 1 1-4z', width - 56, height - 48, 22, gold)
}

const BARS = ['#2f7df6', '#22a6a1', '#f0883e', '#a569d9', '#e0568c', '#6c7a89']

function usage(scene: Scene) {
  const { ctx, work, L, width, height } = scene
  ctx.fillStyle = '#f2f2f7'
  ctx.fillRect(0, 0, width, height)
  statusBar(scene, '#111111')
  say(ctx, L('Screen Time', 'स्क्रीन टाइम'), 22, 86, { size: 30, weight: 700, colour: '#111111' })
  const rows = readUsage(work.usage)
  const total = rows.reduce((sum, row) => sum + row.minutes, 0)
  const words = (minutes: number) => minutesText(minutes, L('h', 'घं'), L('m', 'मि'))
  box(ctx, 16, 106, width - 32, 218, 14, '#ffffff')
  say(ctx, work.day, 34, 134, { size: 14, colour: '#6b6b70', room: width - 70 })
  say(ctx, words(total), 34, 172, { size: 34, weight: 600, colour: '#111111' })
  // Six made-up earlier days beside the real total, so the chart looks like a week.
  const week = [0.72, 0.9, 0.64, 1.06, 0.83, 0.95].map((share) => total * share).concat(total)
  const top = Math.max(1, ...week)
  week.forEach((minutes, index) => {
    const x = 40 + index * 52
    const tall = Math.max(3, (minutes / top) * 92)
    box(ctx, x, 290 - tall, 30, tall, 5, index === 6 ? '#2f7df6' : '#c3cede')
  })
  say(ctx, L('Today', 'आज'), 40 + 6 * 52 + 15, 309, { size: 12, colour: '#6b6b70', align: 'center' })
  const shown = rows.slice(0, 6)
  say(ctx, L('Most used', 'सबसे ज़्यादा इस्तेमाल'), 22, 356, { size: 14, weight: 600, colour: '#6b6b70' })
  if (!shown.length) return
  box(ctx, 16, 368, width - 32, shown.length * 58, 14, '#ffffff')
  const longest = Math.max(1, ...shown.map((row) => row.minutes))
  shown.forEach((row, index) => {
    const y = 368 + index * 58
    box(ctx, 30, y + 11, 36, 36, 9, BARS[index])
    say(ctx, initial(row.name), 48, y + 36, { size: 18, weight: 700, colour: '#ffffff', align: 'center' })
    say(ctx, row.name, 80, y + 27, { size: 15.5, weight: 500, colour: '#111111', room: 200 })
    say(ctx, words(row.minutes), width - 34, y + 27, { size: 14, colour: '#6b6b70', align: 'right' })
    box(ctx, 80, y + 36, Math.max(6, (width - 116) * (row.minutes / longest)), 6, 3, BARS[index])
    if (index) {
      ctx.fillStyle = '#e3e3e6'
      ctx.fillRect(80, y, width - 96, 1)
    }
  })
}

function year({ ctx, work, pictures, L, width, height }: Scene) {
  ctx.fillStyle = '#17123a'
  ctx.fillRect(0, 0, width, height)
  ctx.save()
  const rings: [number, number, number, string][] = [
    [width, 0, 152, '#ff5d73'],
    [width, 0, 108, '#ffb547'],
    [width, 0, 64, '#17123a'],
    [0, height * 0.97, 210, '#3a2fbf'],
    [0, height * 0.97, 150, '#23c4a8'],
    [0, height * 0.97, 92, '#17123a'],
  ]
  for (const [x, y, r, colour] of rings) {
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  drawFace(ctx, pictures.avatar, work.name, 50, 62, 24)
  say(ctx, work.name, 86, 68, { size: 17, weight: 600, colour: '#ffffff', room: 160 })
  const title = tell(ctx, work.yearTitle, 28, 128, {
    size: 34,
    weight: 800,
    colour: '#ffffff',
    room: width - 150,
    line: 40,
    most: 3,
  })
  const big = 150 + title
  ctx.font = font(76, 800)
  const wide = ctx.measureText(work.yearNumber).width
  const size = Math.min(76, (76 * (width - 56)) / Math.max(1, wide))
  say(ctx, work.yearNumber, 28, big + 66, { size, weight: 800, colour: '#ffd166' })
  say(ctx, work.yearUnit, 28, big + 98, { size: 18, weight: 600, colour: '#ffffff', room: width - 56 })
  const list = work.yearList
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5)
  const top = Math.max(big + 128, height - 74 - list.length * 47 - 34)
  if (!list.length) return
  box(ctx, 16, top, width - 32, list.length * 47 + 44, 18, 'rgba(10,8,30,0.66)')
  say(ctx, L('Top of the year', 'साल के सबसे ऊपर'), 34, top + 30, { size: 14.5, weight: 600, colour: '#c9c4ee' })
  list.forEach((line, index) => {
    const y = top + 44 + index * 47
    say(ctx, String(index + 1), 44, y + 29, { size: 22, weight: 800, colour: '#ffd166', align: 'center' })
    say(ctx, line, 70, y + 28, { size: 18, weight: 600, colour: '#ffffff', room: width - 108 })
  })
}

function wanted({ ctx, work, pictures, L, width, height }: Scene) {
  ctx.fillStyle = '#e4cb9a'
  ctx.fillRect(0, 0, width, height)
  // Old paper: soft stains and a burnt edge, in the same places every time.
  for (let at = 0; at < 46; at += 1) {
    const x = (at * 97) % width
    const y = (at * 173) % height
    const r = 14 + ((at * 31) % 46)
    const stain = ctx.createRadialGradient(x, y, 0, x, y, r)
    stain.addColorStop(0, 'rgba(126,84,34,0.09)')
    stain.addColorStop(1, 'rgba(126,84,34,0)')
    ctx.fillStyle = stain
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const edge = ctx.createRadialGradient(width / 2, height / 2, height * 0.36, width / 2, height / 2, height * 0.68)
  edge.addColorStop(0, 'rgba(94,56,18,0)')
  edge.addColorStop(1, 'rgba(94,56,18,0.55)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, width, height)
  const ink = '#3a2110'
  const serif = (size: number, weight = 700) =>
    `${weight} ${size}px Rockwell, "Roboto Slab", Georgia, "Noto Serif Devanagari", serif`
  const line = (text: string, y: number, size: number, room: number) => {
    ctx.font = serif(size)
    const wide = ctx.measureText(text).width
    ctx.font = serif(Math.min(size, (size * room) / Math.max(1, wide)))
    ctx.textAlign = 'center'
    ctx.fillStyle = ink
    ctx.fillText(text, width / 2, y)
  }
  ctx.strokeStyle = ink
  ctx.lineWidth = 3
  ctx.strokeRect(18, 18, width - 36, height - 36)
  ctx.lineWidth = 1
  ctx.strokeRect(24, 24, width - 48, height - 48)
  line(L('WANTED', 'वॉन्टेड'), 92, 68, width - 80)
  line(work.crime, 124, 19, width - 80)
  const photo = { x: 76, y: 142, w: width - 152, h: 236 }
  ctx.fillStyle = '#c9a86f'
  ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
  const picture = pictures.photo ?? pictures.avatar
  if (picture) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(photo.x, photo.y, photo.w, photo.h)
    ctx.clip()
    cover(ctx, picture, photo.x, photo.y, photo.w, photo.h)
    // Brown tint without ctx.filter, which older Safari lacks.
    ctx.globalCompositeOperation = 'color'
    ctx.fillStyle = '#8a6236'
    ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
    ctx.restore()
  } else {
    ctx.fillStyle = '#7c5a30'
    ctx.beginPath()
    ctx.arc(width / 2, photo.y + 96, 44, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(width / 2, photo.y + photo.h, 88, 84, 0, Math.PI, 0)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(width / 2, photo.y + 66, 74, 11, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(width / 2 - 36, photo.y + 26, 72, 40)
  }
  ctx.strokeStyle = ink
  ctx.lineWidth = 3
  ctx.strokeRect(photo.x, photo.y, photo.w, photo.h)
  line(work.name, 424, 38, width - 80)
  line(L('REWARD', 'इनाम'), 456, 19, width - 80)
  line(work.reward, 506, 46, width - 80)
}

function award({ ctx, work, width, height }: Scene) {
  const block = 20
  const sky = ['#6fb1f0', '#7dbaf3', '#8cc4f5', '#9ccef7', '#aed8f9']
  for (let y = 0; y < height; y += block) {
    ctx.fillStyle = sky[Math.min(4, Math.floor(y / 60))]
    ctx.fillRect(0, y, width, block)
  }
  ctx.fillStyle = '#ffffff'
  for (const [x, y, w] of [
    [2, 9, 6],
    [3, 8, 3],
    [21, 10, 7],
    [23, 9, 3],
  ])
    ctx.fillRect(x * block, y * block, w * block, block)
  const shades = ['#4f9b3f', '#5aa948', '#468c38']
  const soil = ['#7a5230', '#6c4728', '#865b36']
  for (let x = 0; x < width / block; x += 1) {
    const rise = 13 + Math.round(Math.sin(x * 0.5) * 1.2)
    for (let y = rise; y < height / block; y += 1) {
      ctx.fillStyle = y === rise ? shades[(x * 7 + y) % 3] : soil[(x * 5 + y * 3) % 3]
      ctx.fillRect(x * block, y * block, block, block)
    }
  }
  const room = 340
  ctx.font = `700 21px ui-monospace, Menlo, Consolas, "Noto Sans Devanagari", monospace`
  const mono = (text: string, x: number, y: number, colour: string) => {
    const cut = clip(ctx, text, room)
    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillText(cut, x + 2, y + 2)
    ctx.fillStyle = colour
    ctx.fillText(cut, x, y)
  }
  const [x, y, w, h] = [90, 36, 460, 104]
  // Corners cut in steps, as on an old console.
  ctx.fillStyle = '#c9c9c9'
  ctx.fillRect(x + 6, y, w - 12, h)
  ctx.fillRect(x, y + 6, w, h - 12)
  ctx.fillStyle = '#26262b'
  ctx.fillRect(x + 6, y + 6, w - 12, h - 12)
  ctx.fillStyle = '#4a4a52'
  ctx.fillRect(x + 20, y + 20, 64, 64)
  ctx.fillStyle = '#33333a'
  ctx.fillRect(x + 24, y + 24, 56, 56)
  ctx.save()
  ctx.font = '38px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffffff'
  ctx.fillText(initial(work.badge) || '⭐', x + 52, y + 54)
  ctx.restore()
  ctx.textAlign = 'left'
  mono(work.awardTitle, x + 100, y + 46, '#ffe45c')
  mono(work.award, x + 100, y + 76, '#ffffff')
}

const PAINT: Partial<Record<ScreenKind, (scene: Scene) => void>> = {
  story,
  reel,
  profile,
  call,
  lock,
  note,
  usage,
  year,
  wanted,
  award,
}
