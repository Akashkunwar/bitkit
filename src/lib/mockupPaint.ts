/** Draws the fake chats and posts. Sizes are in points; `scale` makes the picture sharper. */
import type { Sized } from './canvasPaint'
import {
  clockText,
  drawingScale,
  type ChatColours,
  type ChatMessage,
  type ChatTheme,
  type PostColours,
  type Receipt,
} from './mockups'

export type Picture = ImageBitmap | HTMLImageElement | HTMLCanvasElement
/** Words drawn into the picture, in the visitor's language. */
export type MockWords = { mark: string | null; read: string; delivered: string; sent: string; name: string }

const FAMILY = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Noto Sans", "Noto Sans Devanagari", sans-serif'
export const font = (size: number, weight = 400) => `${weight} ${size}px ${FAMILY}`

export const RTL = /^[^\p{L}]*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u

const letters = (word: string): string[] =>
  typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter().segment(word), (part) => part.segment)
    : [...word]

/** Breaks at spaces and line ends, and inside a word that is wider than a whole line. */
export function wrapText(measure: (text: string) => number, text: string, width: number): string[] {
  const rows: string[] = []
  for (const paragraph of text.split('\n')) {
    let row = ''
    for (const word of paragraph.split(/[^\S\n]+/)) {
      const next = row ? `${row} ${word}` : word
      if (measure(next) <= width) {
        row = next
        continue
      }
      if (row) rows.push(row)
      row = ''
      if (measure(word) <= width) {
        row = word
        continue
      }
      for (const letter of letters(word)) {
        if (row && measure(row + letter) > width) {
          rows.push(row)
          row = ''
        }
        row += letter
      }
    }
    rows.push(row)
  }
  return rows
}

export function clip(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  const all = letters(text)
  while (all.length && ctx.measureText(`${all.join('')}…`).width > width) all.pop()
  return `${all.join('')}…`
}

/** Sizes the canvas and returns a context that draws in points. */
export function startDrawing(canvas: HTMLCanvasElement, size: Sized, wanted: number): CanvasRenderingContext2D | null {
  const scale = drawingScale(size.width, size.height, wanted)
  canvas.width = Math.round(size.width * scale)
  canvas.height = Math.round(size.height * scale)
  const ctx = canvas.getContext('2d')
  ctx?.setTransform(scale, 0, 0, scale, 0, 0)
  return ctx
}

export function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  colour: string,
) {
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
  ctx.fill()
}

export function cover(ctx: CanvasRenderingContext2D, picture: Picture, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / picture.width, h / picture.height)
  const [cw, ch] = [w / scale, h / scale]
  ctx.drawImage(picture, (picture.width - cw) / 2, (picture.height - ch) / 2, cw, ch, x, y, w, h)
}

/** A round picture, or the first letter of the name when there is none. */
export function drawFace(
  ctx: CanvasRenderingContext2D,
  picture: Picture | undefined,
  name: string,
  cx: number,
  cy: number,
  r: number,
) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.clip()
  if (picture) cover(ctx, picture, cx - r, cy - r, r * 2, r * 2)
  else {
    ctx.fillStyle = '#8696a0'
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
    ctx.fillStyle = '#ffffff'
    ctx.font = font(r, 600)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText((letters(name.trim())[0] ?? '?').toUpperCase(), cx, cy + r * 0.06)
  }
  ctx.restore()
}

function drawTicks(ctx: CanvasRenderingContext2D, right: number, y: number, receipt: Receipt, seen: string) {
  ctx.save()
  ctx.strokeStyle = receipt === 'read' ? seen : (ctx.fillStyle as string)
  ctx.lineWidth = 1.5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const x of receipt === 'sent' ? [right - 11] : [right - 15, right - 10]) {
    ctx.beginPath()
    ctx.moveTo(x, y + 0.5)
    ctx.lineTo(x + 3, y + 3.5)
    ctx.lineTo(x + 9, y - 4)
    ctx.stroke()
  }
  ctx.restore()
}

/** The small "Mock-up" label. It has its own background, so it reads on anything. */
export function drawMark(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number) {
  ctx.save()
  ctx.font = font(12, 600)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(text).width + 18
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)'
  ctx.lineWidth = 1
  box(ctx, cx - width / 2, cy - 10, width, 20, 10, 'rgba(255, 255, 255, 0.94)')
  ctx.stroke()
  ctx.fillStyle = '#222222'
  ctx.fillText(text, cx, cy + 0.5)
  ctx.restore()
}
const MARK_ROOM = 34

export type ChatPicture = {
  theme: ChatTheme
  colours: ChatColours
  name: string
  status: string
  avatar?: Picture
  messages: ChatMessage[]
  photos: ReadonlyMap<string, Picture>
  times: boolean
  hours: '12' | '24'
  words: MockWords
}

export const CHAT_WIDTH = 420
const ROW = 22
const TEXT_MAX = 268
const PHOTO_WIDTH = 250

export function drawChat(canvas: HTMLCanvasElement, chat: ChatPicture, scale: number): void {
  const { theme, colours, words } = chat
  let ctx = canvas.getContext('2d')
  if (!ctx) return
  const marks = theme.receipts === 'marks'
  const head = theme.centred ? 84 : 64
  const lastMine = chat.messages.reduce((at, item, index) => (item.kind === 'message' && item.mine ? index : at), -1)

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  let y = head + 16
  const blocks = chat.messages.map((item, index) => {
    const before = chat.messages[index - 1]
    if (index) y += before.kind === 'message' && item.kind === 'message' && before.mine === item.mine ? 4 : 11
    const top = y
    if (item.kind === 'date') {
      y += 26
      return {
        item,
        top,
        rows: [],
        width: 0,
        height: 26,
        photoHeight: 0,
        meta: '',
        metaWidth: 0,
        metaLeft: false,
        below: '',
      }
    }
    const photo = item.photo ? chat.photos.get(item.photo) : undefined
    const photoHeight = photo ? Math.min(320, Math.max(110, (PHOTO_WIDTH * photo.height) / photo.width)) : 0
    ctx!.font = font(12)
    const meta = chat.times ? clockText(item.time, chat.hours) : ''
    const metaWidth = (meta ? ctx!.measureText(meta).width : 0) + (marks && item.mine ? 19 : 0)
    ctx!.font = font(16)
    const measure = (text: string) => ctx!.measureText(text).width
    const rows =
      item.text.trim() || !photo ? wrapText(measure, item.text || ' ', photo ? PHOTO_WIDTH - 20 : TEXT_MAX) : []
    const widest = Math.max(0, ...rows.map(measure))
    // The time shares the last line when there is room, as it does in the apps.
    const beside = metaWidth > 0 && rows.length > 0
    const last = rows.length ? measure(rows[rows.length - 1]) : 0
    const limit = photo ? PHOTO_WIDTH - 20 : TEXT_MAX
    const sameLine = beside && last + 12 + metaWidth <= limit
    const width = photo
      ? PHOTO_WIDTH + 8
      : Math.max(48, Math.max(widest, beside ? (sameLine ? last + 12 + metaWidth : metaWidth) : 0) + 28)
    const height =
      (photo ? photoHeight + 8 : 0) + (rows.length ? rows.length * ROW + 14 + (beside && !sameLine ? 16 : 0) : 0)
    y += height
    // Right-to-left words end on the left, so that is where the free room is.
    const metaLeft = sameLine && RTL.test(rows[rows.length - 1])
    const below = !marks && index === lastMine ? words[item.receipt] : ''
    if (below) y += 18
    return { item, top, rows, width, height, photoHeight, meta, metaWidth, metaLeft, below }
  })
  const height = Math.max(320, y + 16 + (words.mark ? MARK_ROOM - 8 : 0))

  ctx = startDrawing(canvas, { width: CHAT_WIDTH, height }, scale)
  if (!ctx) return
  ctx.fillStyle = colours.bg
  ctx.fillRect(0, 0, CHAT_WIDTH, height)
  drawHeader(ctx, chat, head)

  for (const { item, top, rows, width, height: tall, photoHeight, meta, metaWidth, metaLeft, below } of blocks) {
    if (item.kind === 'date') {
      ctx.font = font(12.5, 500)
      const text = clip(ctx, item.text, 300)
      const wide = ctx.measureText(text).width + 24
      box(ctx, (CHAT_WIDTH - wide) / 2, top, wide, 26, 9, colours.theirs)
      ctx.fillStyle = colours.theirsText
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, CHAT_WIDTH / 2, top + 13.5)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      continue
    }
    const x = item.mine ? CHAT_WIDTH - 14 - width : 14
    const ink = item.mine ? colours.mineText : colours.theirsText
    box(ctx, x, top, width, tall, 16, item.mine ? colours.mine : colours.theirs)
    const photo = item.photo ? chat.photos.get(item.photo) : undefined
    if (photo) {
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(x + 4, top + 4, PHOTO_WIDTH, photoHeight, 13)
      ctx.clip()
      cover(ctx, photo, x + 4, top + 4, PHOTO_WIDTH, photoHeight)
      ctx.restore()
    }
    const text = top + (photo ? photoHeight + 4 : 0)
    ctx.fillStyle = ink
    ctx.font = font(16)
    rows.forEach((row, index) => {
      const rtl = RTL.test(row)
      ctx!.direction = rtl ? 'rtl' : 'ltr'
      ctx!.textAlign = rtl ? 'right' : 'left'
      ctx!.fillText(row, rtl ? x + width - 14 : x + 14, text + 23 + index * ROW)
    })
    ctx.direction = 'ltr'
    ctx.textAlign = 'left'
    if (metaWidth) {
      const right = metaLeft ? x + 14 + metaWidth : x + width - (photo && !rows.length ? 14 : 12)
      const base = top + tall - (photo && !rows.length ? 12 : 9)
      // On top of a photo the time needs a background of its own.
      if (photo && !rows.length)
        box(ctx, right - metaWidth - 7, base - 13, metaWidth + 14, 19, 9, 'rgba(0, 0, 0, 0.55)')
      ctx.fillStyle = photo && !rows.length ? '#ffffff' : ink
      ctx.globalAlpha = photo && !rows.length ? 1 : 0.72
      ctx.font = font(12)
      ctx.fillText(meta, right - metaWidth, base)
      ctx.globalAlpha = 1
      if (marks && item.mine) {
        const light = ink !== '#111111' || (photo && !rows.length)
        drawTicks(ctx, right, base - 4, item.receipt, light ? '#7fd4ff' : '#0277bd')
      }
    }
    if (below) {
      ctx.fillStyle = colours === theme.dark ? '#a5a8ad' : '#5f6368'
      ctx.font = font(12)
      ctx.textAlign = 'right'
      ctx.fillText(below, CHAT_WIDTH - 18, top + tall + 15)
      ctx.textAlign = 'left'
    }
  }
  if (words.mark) drawMark(ctx, words.mark, CHAT_WIDTH / 2, height - 19)
}

function drawHeader(ctx: CanvasRenderingContext2D, chat: ChatPicture, head: number) {
  const { theme, colours, words } = chat
  const name = chat.name.trim() || words.name
  ctx.fillStyle = colours.header
  ctx.fillRect(0, 0, CHAT_WIDTH, head)
  ctx.fillStyle = colours.headerText
  ctx.globalAlpha = 0.14
  ctx.fillRect(0, head - 1, CHAT_WIDTH, 1)
  ctx.globalAlpha = 1
  ctx.strokeStyle = colours.headerText
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(22, head / 2 - 8)
  ctx.lineTo(14, head / 2)
  ctx.lineTo(22, head / 2 + 8)
  ctx.stroke()
  ctx.beginPath()
  for (const dot of [-6, 0, 6]) {
    ctx.moveTo(CHAT_WIDTH - 20, head / 2 + dot)
    ctx.arc(CHAT_WIDTH - 20, head / 2 + dot, 1.8, 0, Math.PI * 2)
  }
  ctx.fill()
  if (theme.centred) {
    drawFace(ctx, chat.avatar, name, CHAT_WIDTH / 2, 28, 20)
    ctx.textAlign = 'center'
    ctx.font = font(13, 600)
    ctx.fillText(clip(ctx, name, 300), CHAT_WIDTH / 2, 63)
    ctx.font = font(11.5)
    ctx.globalAlpha = 0.75
    ctx.fillText(clip(ctx, chat.status, 300), CHAT_WIDTH / 2, 77)
  } else {
    drawFace(ctx, chat.avatar, name, 54, head / 2, 19)
    const status = chat.status.trim()
    ctx.font = font(17, 600)
    ctx.fillText(clip(ctx, name, 290), 84, status ? 29 : 38)
    ctx.font = font(13)
    ctx.globalAlpha = 0.85
    ctx.fillText(clip(ctx, status, 290), 84, 48)
  }
  ctx.globalAlpha = 1
  ctx.textAlign = 'left'
}

export type PostPicture = {
  colours: PostColours
  name: string
  handle: string
  body: string
  /** The line of small grey words under the post. */
  when: string
  likes: string
  comments: string
  shares: string
  avatar?: Picture
  photo?: Picture
  words: MockWords
}

export const POST_WIDTH = 480
export const HEART =
  'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5'
export const BUBBLE =
  'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719'
const REPEAT = 'm17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3'

export function drawPost(canvas: HTMLCanvasElement, post: PostPicture, scale: number): void {
  const { colours, words } = post
  let ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.font = font(17)
  const inner = POST_WIDTH - 72
  const measure = (text: string) => ctx!.measureText(text).width
  const rows = post.body.trim() ? wrapText(measure, post.body, inner) : []
  const photoHeight = post.photo ? Math.min(560, Math.max(160, (inner * post.photo.height) / post.photo.width)) : 0
  const counts = [
    [HEART, post.likes],
    [BUBBLE, post.comments],
    [REPEAT, post.shares],
  ].filter(([, count]) => count.trim())
  const bodyTop = 100
  const photoTop = bodyTop + rows.length * 25 + (rows.length ? 8 : 0)
  const whenTop = photoTop + (photoHeight ? photoHeight + 14 : 0)
  const countTop = whenTop + (post.when.trim() ? 28 : 0)
  const cardBottom = countTop + (counts.length ? 38 : 0) + 14
  const height = cardBottom + 16 + (words.mark ? MARK_ROOM - 8 : 0)

  ctx = startDrawing(canvas, { width: POST_WIDTH, height }, scale)
  if (!ctx) return
  ctx.fillStyle = colours.bg
  ctx.fillRect(0, 0, POST_WIDTH, height)
  box(ctx, 16, 16, POST_WIDTH - 32, cardBottom - 16, 14, colours.card)
  if (colours.card === colours.bg) {
    ctx.strokeStyle = colours.muted
    ctx.globalAlpha = 0.35
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  const name = post.name.trim() || words.name
  drawFace(ctx, post.avatar, name, 58, 58, 22)
  ctx.fillStyle = colours.ink
  ctx.font = font(17, 650)
  ctx.fillText(clip(ctx, name, 320), 92, 55)
  ctx.fillStyle = colours.muted
  ctx.font = font(14.5)
  ctx.fillText(clip(ctx, post.handle, 320), 92, 75)
  ctx.beginPath()
  for (const dot of [0, 7, 14]) {
    ctx.moveTo(POST_WIDTH - 54 + dot, 52)
    ctx.arc(POST_WIDTH - 54 + dot, 52, 1.9, 0, Math.PI * 2)
  }
  ctx.fill()

  ctx.fillStyle = colours.ink
  ctx.font = font(17)
  rows.forEach((row, index) => {
    const rtl = RTL.test(row)
    ctx!.direction = rtl ? 'rtl' : 'ltr'
    ctx!.textAlign = rtl ? 'right' : 'left'
    ctx!.fillText(row, rtl ? POST_WIDTH - 36 : 36, bodyTop + 18 + index * 25)
  })
  ctx.direction = 'ltr'
  ctx.textAlign = 'left'
  if (post.photo) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(36, photoTop, inner, photoHeight, 12)
    ctx.clip()
    cover(ctx, post.photo, 36, photoTop, inner, photoHeight)
    ctx.restore()
  }
  ctx.fillStyle = colours.muted
  ctx.font = font(14)
  if (post.when.trim()) ctx.fillText(clip(ctx, post.when, inner), 36, whenTop + 15)
  counts.forEach(([shape, count], index) => {
    const x = 36 + index * 118
    ctx!.save()
    ctx!.translate(x, countTop + 8)
    ctx!.scale(0.8, 0.8)
    ctx!.lineWidth = 2
    ctx!.lineCap = 'round'
    ctx!.lineJoin = 'round'
    ctx!.strokeStyle = shape === HEART ? colours.accent : colours.muted
    ctx!.stroke(new Path2D(shape))
    ctx!.restore()
    ctx!.fillStyle = colours.muted
    ctx!.fillText(clip(ctx!, count, 80), x + 27, countTop + 23)
  })
  if (words.mark) drawMark(ctx, words.mark, POST_WIDTH / 2, height - 19)
}
