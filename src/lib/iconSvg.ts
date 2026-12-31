import { ROUNDED_RADIUS, type IconShape } from './appIcons'
import type { Fill } from './canvasPaint'

/** What an SVG favicon does in a browser that is in dark mode. */
export type DarkRule = { kind: 'same' | 'colour' | 'invert'; colour: string }

const SVG_NS = 'http://www.w3.org/2000/svg'
const number = (value: string | null) => {
  const found = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/.exec(value ?? '')
  return found ? Number(found[1]) : 0
}

function parse(text: string): SVGSVGElement | null {
  const page = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = page.documentElement
  if (root.localName !== 'svg' || page.getElementsByTagName('parsererror').length) return null
  return root as unknown as SVGSVGElement
}

/** The drawing area of an SVG file, or null when the file is not a usable SVG. */
export function svgBox(text: string): [number, number, number, number] | null {
  const root = parse(text)
  if (!root) return null
  const box = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  if (box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0)
    return box as [number, number, number, number]
  const width = number(root.getAttribute('width'))
  const height = number(root.getAttribute('height'))
  return width && height ? [0, 0, width, height] : null
}

/**
 * Puts the dark-mode rule into an SVG file. The rest of the file stays as it
 * was, letter for letter. `always` leaves out the media query, to preview it.
 */
export function withDarkRule(text: string, rule: DarkRule, always = false): string {
  if (rule.kind === 'same') return text
  // The root tag itself, not one inside a comment above it.
  const root =
    /^(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>)*<(?:([\w-]+):)?svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(
      text,
    )
  if (!root || root[0].endsWith('/>')) return text
  const prefix = root[1] ? `${root[1]}:` : ''
  const colour = /^#[0-9a-f]{6}$/i.test(rule.colour) ? rule.colour : '#ffffff'
  const filter =
    rule.kind === 'invert'
      ? 'invert(1) hue-rotate(180deg)'
      : // Every drawn point takes the one colour. What is see-through stays see-through.
        'url(#dark-tab)'
  const css = `:root{filter:${filter}}`
  const flood =
    rule.kind === 'colour'
      ? `<${prefix}filter id="dark-tab" color-interpolation-filters="sRGB"><${prefix}feFlood flood-color="${colour}"/><${prefix}feComposite in2="SourceAlpha" operator="in"/></${prefix}filter>`
      : ''
  const style = `<${prefix}style>${always ? css : `@media (prefers-color-scheme:dark){${css}}`}</${prefix}style>`
  return text.slice(0, root[0].length) + flood + style + text.slice(root[0].length)
}

/** The visitor's own drawing on the background, padding and shape chosen for the PNG icons. */
export function framedSvg(
  text: string,
  options: { background: Fill; padding: number; shape: IconShape; fit: 'contain' | 'cover' },
): string | null {
  const box = svgBox(text)
  const drawing = parse(text)
  if (!box || !drawing) return null
  const page = document.implementation.createDocument(SVG_NS, 'svg')
  const root = page.documentElement
  root.setAttribute('viewBox', '0 0 100 100')
  const add = (parent: Element, name: string, attributes: Record<string, string>) => {
    const item = page.createElementNS(SVG_NS, name)
    for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, value)
    parent.append(item)
    return item
  }
  const radius = options.shape === 'circle' ? 50 : options.shape === 'rounded' ? 100 * ROUNDED_RADIUS : 0
  const corner = String(Math.round(radius * 100) / 100)
  const defs = add(root, 'defs', {})
  const { background } = options
  if (background.kind === 'gradient' && background.stops.length > 1) {
    const gradient = add(defs, 'linearGradient', {
      id: 'icon-back',
      gradientTransform: `rotate(${background.angle - 90} .5 .5)`,
    })
    background.stops.forEach((colour, at) =>
      add(gradient, 'stop', { offset: `${(at / (background.stops.length - 1)) * 100}%`, 'stop-color': colour }),
    )
  }
  if (radius) add(add(defs, 'clipPath', { id: 'icon-shape' }), 'rect', { width: '100', height: '100', rx: corner })
  const group = add(root, 'g', radius ? { 'clip-path': 'url(#icon-shape)' } : {})
  if (background.kind !== 'none') {
    const fill = background.kind === 'solid' ? background.color : 'url(#icon-back)'
    add(group, 'rect', { width: '100', height: '100', fill })
  }
  const pad = Math.max(0, Math.min(0.4, options.padding)) * 100
  const inner = page.importNode(drawing, true)
  inner.setAttribute('viewBox', box.join(' '))
  inner.setAttribute('x', String(pad))
  inner.setAttribute('y', String(pad))
  inner.setAttribute('width', String(100 - pad * 2))
  inner.setAttribute('height', String(100 - pad * 2))
  inner.setAttribute('preserveAspectRatio', options.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet')
  group.append(inner)
  return `${new XMLSerializer().serializeToString(page)}\n`
}
