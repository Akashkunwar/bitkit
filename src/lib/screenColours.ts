import type { Fill } from './canvasPaint'
import { rgbToHex } from './contrast'
import { extractPalette, oklabToRgb, type Lab, type PaletteColor } from './paletteExtract'

const chroma = ({ a, b }: Lab) => Math.hypot(a, b)

const hexOf = (lab: Lab) => rgbToHex(oklabToRgb(lab))

/** The same hue, with a lightness and strength that suit a background. */
function toned(lab: Lab, L: number, C: number): Lab {
  const now = chroma(lab) || 1
  return { L, a: (lab.a / now) * C, b: (lab.b / now) * C }
}

/**
 * Backgrounds that go with a screenshot, made from its own colours: the
 * strongest first. A screenshot in greys gives greys.
 */
export function backgroundsFrom(palette: readonly PaletteColor[]): Fill[] {
  if (!palette.length) return []
  // Much of a screenshot is white or black, so a strong colour counts even where there is little of it.
  const strength = (colour: PaletteColor) => chroma(colour.lab) * Math.sqrt(colour.share + 0.01)
  const strong = palette.filter((colour) => chroma(colour.lab) > 0.04).sort((a, b) => strength(b) - strength(a))
  const main = (strong[0] ?? palette[0]).lab
  const vivid = strong.length > 0
  const C = vivid ? Math.min(0.19, Math.max(0.09, chroma(main))) : chroma(main)
  const other = strong.find((colour) => {
    const turn = Math.abs(Math.atan2(colour.lab.b, colour.lab.a) - Math.atan2(main.b, main.a))
    return Math.min(turn, Math.PI * 2 - turn) > 0.5
  })?.lab
  const solid = (color: string): Fill => ({ kind: 'solid', color, stops: [color, color], angle: 135 })
  const blend = (...stops: string[]): Fill => ({ kind: 'gradient', color: stops[0], stops, angle: 135 })
  const L = Math.min(0.72, Math.max(0.42, main.L))
  const fills = [
    blend(hexOf(toned(main, L + 0.08, C)), hexOf(toned(main, L - 0.14, C * 0.9))),
    blend(hexOf(toned(main, L, C)), hexOf(toned(other ?? main, other ? 0.62 : 0.86, other ? 0.14 : C * 0.4))),
    solid(hexOf(toned(main, L, C))),
    solid(hexOf(toned(main, 0.93, vivid ? 0.035 : 0))),
    solid(hexOf(toned(main, 0.24, vivid ? 0.05 : 0))),
  ]
  const seen = new Set<string>()
  return fills.filter((fill) => {
    const key = fill.kind + fill.stops.join()
    return !seen.has(key) && seen.add(key)
  })
}

/** Reads the colours of a picture at a small size. */
export function pictureBackgrounds(source: CanvasImageSource, width: number, height: number): Fill[] {
  const scale = Math.min(1, 160 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return backgroundsFrom(extractPalette(ctx.getImageData(0, 0, canvas.width, canvas.height).data, 8))
}
