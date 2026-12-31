/** Between a page as it is stored, measured in points from the bottom left, and as a reader shows it. */
import type { PDFPage } from '@cantoo/pdf-lib'

export type Rect = { x: number; y: number; width: number; height: number }
/** Shares of the shown page, from its top left. */
export type Share = { x: number; y: number; w: number; h: number }
export type PagePlace = {
  /** The part of the paper that is shown. */
  box: Rect
  /** Quarter turns clockwise. */
  turn: number
  /** Points of the page as it is shown. */
  width: number
  height: number
}

export function placeOfPage(page: PDFPage): PagePlace {
  const media = page.getMediaBox()
  const crop = page.getCropBox()
  const x = Math.max(media.x, crop.x)
  const y = Math.max(media.y, crop.y)
  let box = {
    x,
    y,
    width: Math.min(media.x + media.width, crop.x + crop.width) - x,
    height: Math.min(media.y + media.height, crop.y + crop.height) - y,
  }
  if (box.width <= 0 || box.height <= 0) box = media
  const turn = ((Math.round(page.getRotation().angle / 90) % 4) + 4) % 4
  const [width, height] = turn % 2 ? [box.height, box.width] : [box.width, box.height]
  return { box, turn, width, height }
}

export function rectToShare({ x, y, width, height }: Rect, { box, turn }: PagePlace): Share {
  const left = (x - box.x) / box.width
  const bottom = (y - box.y) / box.height
  const w = width / box.width
  const h = height / box.height
  const top = 1 - bottom - h
  const right = 1 - left - w
  if (turn === 1) return { x: bottom, y: left, w: h, h: w }
  if (turn === 2) return { x: right, y: bottom, w, h }
  if (turn === 3) return { x: top, y: right, w: h, h: w }
  return { x: left, y: top, w, h }
}

export function shareToRect({ x, y, w, h }: Share, { box, turn }: PagePlace): Rect {
  const rect = (left: number, bottom: number, width: number, height: number): Rect => ({
    x: box.x + left * box.width,
    y: box.y + bottom * box.height,
    width: width * box.width,
    height: height * box.height,
  })
  if (turn === 1) return rect(y, x, h, w)
  if (turn === 2) return rect(1 - x - w, y, w, h)
  if (turn === 3) return rect(1 - y - h, 1 - x - w, h, w)
  return rect(x, 1 - y - h, w, h)
}

/** Turns drawing on the upright page, counted from its lower left corner, into drawing on the stored one. */
export function uprightMatrix({ box, turn }: PagePlace): [number, number, number, number, number, number] {
  const [right, top] = [box.x + box.width, box.y + box.height]
  if (turn === 1) return [0, 1, -1, 0, right, box.y]
  if (turn === 2) return [-1, 0, 0, -1, right, top]
  if (turn === 3) return [0, -1, 1, 0, box.x, top]
  return [1, 0, 0, 1, box.x, box.y]
}
