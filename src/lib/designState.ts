/**
 * A gradient and a theme written as rows of text, the shape a link and a saved
 * setting can hold. Reading them back checks every value, as a link can be
 * written by anyone.
 */
import { uid, type GradientStop, type MeshBlob } from './gradient'
import { isColour } from './prefs'
import type { ThemeColor } from './tailwind'

const inRange = (text: string, low: number, high: number) =>
  text.trim() !== '' && Number(text) >= low && Number(text) <= high

/** Opacity is written only where it is not 100, so older links read the same. */
const solid = (alpha?: number) => (alpha === undefined || alpha === 100 ? [] : [String(alpha)])
const readSolid = (text?: string) => (text === undefined ? {} : { alpha: Number(text) })
const isSolid = (text?: string) => text === undefined || inRange(text, 0, 100)

export const stopRows = (stops: GradientStop[]): string[][] =>
  stops.map((s) => [s.color, String(s.position), ...solid(s.alpha)])
export const rowsAreStops = (rows: string[][]) =>
  rows.length >= 2 &&
  rows.length <= 8 &&
  rows.every((r) => isColour(r[0]) && inRange(r[1] ?? '', 0, 100) && isSolid(r[2]))
export const stopsFromRows = (rows: string[][]): GradientStop[] =>
  rows.map(([color, position, alpha]) => ({ id: uid(), color, position: Number(position), ...readSolid(alpha) }))

export const blobRows = (blobs: MeshBlob[]): string[][] =>
  blobs.map((b) => [b.color, String(b.x), String(b.y), String(b.radius), ...solid(b.alpha)])
export const rowsAreBlobs = (rows: string[][]) =>
  rows.length >= 1 &&
  rows.length <= 6 &&
  rows.every(
    (r) =>
      isColour(r[0]) &&
      inRange(r[1] ?? '', 0, 100) &&
      inRange(r[2] ?? '', 0, 100) &&
      inRange(r[3] ?? '', 1, 100) &&
      isSolid(r[4]),
  )
export const blobsFromRows = (rows: string[][]): MeshBlob[] =>
  rows.map(([color, x, y, radius, alpha]) => ({
    id: uid(),
    color,
    x: Number(x),
    y: Number(y),
    radius: Number(radius),
    ...readSolid(alpha),
  }))

export const themeRows = (colors: ThemeColor[]): string[][] =>
  colors.map((c) => [c.name, String(c.hue), String(c.chroma), ...(c.base ? [c.base] : [])])
export const rowsAreTheme = (rows: string[][]) =>
  rows.length >= 1 &&
  rows.length <= 6 &&
  rows.every(
    (r) =>
      typeof r[0] === 'string' &&
      inRange(r[1] ?? '', 0, 360) &&
      inRange(r[2] ?? '', 0, 0.4) &&
      (r[3] === undefined || isColour(r[3])),
  )
export const themeFromRows = (rows: string[][]): ThemeColor[] =>
  rows.map(([name, hue, chroma, base]) => ({
    id: uid(),
    name,
    hue: Number(hue),
    chroma: Number(chroma),
    ...(base ? { base } : {}),
  }))
