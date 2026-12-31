import { parseHex, relativeLuminance } from './contrast'
import { mulberry32 } from './paletteExtract'

function hexColor(input: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(input)) throw new Error('Use a hex colour like #c45b2d.')
  return input
}

export function blobSvg(seed: number, fill = '#c45b2d'): string {
  const color = hexColor(fill)
  const rand = mulberry32(seed)
  const n = 8
  const points = Array.from({ length: n }, (_, index) => {
    const angle = (index / n) * Math.PI * 2
    const radius = 42 + rand() * 38
    return [100 + Math.cos(angle) * radius, 100 + Math.sin(angle) * radius]
  })
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  let d = `M ${mid(points[0], points[1])
    .map((n) => n.toFixed(1))
    .join(' ')}`
  for (let i = 0; i < n; i += 1) {
    const point = points[(i + 1) % n]
    const next = mid(point, points[(i + 2) % n])
    d += ` Q ${point[0].toFixed(1)} ${point[1].toFixed(1)} ${next[0].toFixed(1)} ${next[1].toFixed(1)}`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="${d} Z" fill="${color}"/></svg>`
}

export type PatternKind = 'dots' | 'grid' | 'stripes'

type PatternLook = {
  /** Side of the square that repeats. */
  step?: number
  weight?: number
  background?: string | null
  width?: number
  height?: number
}

/** A repeating pattern. As a CSS background, make it one `step` wide and high and it joins up with itself. */
export function patternSvg(kind: PatternKind, fill = '#c45b2d', look: PatternLook = {}): string {
  const color = hexColor(fill)
  const { step = 16, weight = kind === 'grid' ? 1 : 2, background, width = 160, height = 160 } = look
  const half = step / 2
  const tile =
    kind === 'grid'
      ? `<path d="M${half} 0V${step}M0 ${half}H${step}" fill="none" stroke="${color}" stroke-width="${weight}"/>`
      : kind === 'stripes'
        ? // The corners need the ends of the next stripes, or the line looks notched where tiles meet.
          `<path d="M${-half} ${half}L${half} ${-half}M0 ${step}L${step} 0M${half} ${step + half}L${step + half} ${half}" fill="none" stroke="${color}" stroke-width="${weight}"/>`
        : `<circle cx="${half}" cy="${half}" r="${weight}" fill="${color}"/>`
  const back = background ? `<rect width="${width}" height="${height}" fill="${hexColor(background)}"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><pattern id="p" width="${step}" height="${step}" patternUnits="userSpaceOnUse">${tile}</pattern></defs>${back}<rect width="${width}" height="${height}" fill="url(#p)"/></svg>`
}

const escapeXml = (text: string) =>
  // Control characters are not allowed in an SVG at all.
  // eslint-disable-next-line no-control-regex
  text.replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[<>&"]/g, (sign) => `&#${sign.charCodeAt(0)};`)

const dark = (hex: string) => relativeLuminance(parseHex(hex)!) < 0.25

/** A sized box with a label, for layout placeholders. */
export function placeholderSvg(width: number, height: number, label = '', fill = '#e7e5e4'): string {
  const color = hexColor(fill)
  const w = Math.min(8000, Math.max(1, Math.round(width)))
  const h = Math.min(8000, Math.max(1, Math.round(height)))
  const words = label.trim() || `${w}×${h}`
  const text = escapeXml(words)
  // A long label gets smaller letters, so that it stays inside.
  const size = Math.max(4, Math.min(Math.round(Math.min(w, h) / 6), Math.floor((w * 0.9) / ([...words].length * 0.62))))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="${dark(color) ? '#ffffff' : '#292524'}" font-family="sans-serif" font-size="${size}">${text}</text></svg>`
}
