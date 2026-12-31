/**
 * CSS snippets for the studio. Each function returns the declaration or
 * rule a person copies. Previews use the same string.
 */

export type ClipShape = 'circle' | 'ellipse' | 'triangle' | 'diamond' | 'hexagon' | 'blob'
export type PatternKind = 'dots' | 'grid' | 'stripes' | 'checker'
export type TrianglePoint = 'up' | 'down' | 'left' | 'right'

export function boxShadowCss(
  x: number,
  y: number,
  blur: number,
  spread: number,
  color: string,
  inset: boolean,
): string {
  return `${inset ? 'inset ' : ''}${x}px ${y}px ${blur}px ${spread}px ${color}`
}

export function radiusCss(topLeft: number, topRight: number, bottomRight: number, bottomLeft: number): string {
  return `${topLeft}px ${topRight}px ${bottomRight}px ${bottomLeft}px`
}

export function clipCss(shape: ClipShape): string {
  switch (shape) {
    case 'circle':
      return 'circle(50% at 50% 50%)'
    case 'ellipse':
      return 'ellipse(40% 50% at 50% 50%)'
    case 'triangle':
      return 'polygon(50% 0%, 100% 100%, 0% 100%)'
    case 'diamond':
      return 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)'
    case 'hexagon':
      return 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)'
    case 'blob':
      return 'polygon(40% 0%, 80% 10%, 100% 45%, 85% 90%, 40% 100%, 5% 70%, 0% 30%)'
  }
}

export function bezierCss(x1: number, y1: number, x2: number, y2: number): string {
  const n = (value: number) => Math.round(value * 100) / 100
  return `cubic-bezier(${n(x1)}, ${n(y1)}, ${n(x2)}, ${n(y2)})`
}

export function glassCss(blur: number, alpha: number): string {
  const a = Math.round(alpha * 100) / 100
  return `background: rgba(255, 255, 255, ${a});\nbackdrop-filter: blur(${blur}px);\n-webkit-backdrop-filter: blur(${blur}px);\nborder: 1px solid rgba(255, 255, 255, 0.35);`
}

export function patternCss(kind: PatternKind, color: string, gap: number): string {
  if (kind === 'dots') {
    return `background-image: radial-gradient(${color} 1.2px, transparent 1.2px);\nbackground-size: ${gap}px ${gap}px;`
  }
  if (kind === 'grid') {
    return `background-image: linear-gradient(${color} 1px, transparent 1px), linear-gradient(90deg, ${color} 1px, transparent 1px);\nbackground-size: ${gap}px ${gap}px;`
  }
  if (kind === 'stripes') {
    return `background-image: repeating-linear-gradient(45deg, ${color} 0 8px, transparent 8px ${gap}px);`
  }
  return `background-image: linear-gradient(45deg, ${color} 25%, transparent 25%), linear-gradient(-45deg, ${color} 25%, transparent 25%), linear-gradient(45deg, transparent 75%, ${color} 75%), linear-gradient(-45deg, transparent 75%, ${color} 75%);\nbackground-size: ${gap}px ${gap}px;\nbackground-position: 0 0, 0 ${gap / 2}px, ${gap / 2}px -${gap / 2}px, -${gap / 2}px 0;`
}

export function triangleCss(size: number, color: string, point: TrianglePoint): string {
  const base = `width: 0;\nheight: 0;`
  if (point === 'up') {
    return `${base}\nborder-left: ${size}px solid transparent;\nborder-right: ${size}px solid transparent;\nborder-bottom: ${size}px solid ${color};`
  }
  if (point === 'down') {
    return `${base}\nborder-left: ${size}px solid transparent;\nborder-right: ${size}px solid transparent;\nborder-top: ${size}px solid ${color};`
  }
  if (point === 'left') {
    return `${base}\nborder-top: ${size}px solid transparent;\nborder-bottom: ${size}px solid transparent;\nborder-right: ${size}px solid ${color};`
  }
  return `${base}\nborder-top: ${size}px solid transparent;\nborder-bottom: ${size}px solid transparent;\nborder-left: ${size}px solid ${color};`
}

export function loaderCss(color: string, size: number): string {
  return `@keyframes kit-spin {\n  to { transform: rotate(360deg); }\n}\n\n.loader {\n  width: ${size}px;\n  height: ${size}px;\n  border: 3px solid color-mix(in srgb, ${color} 25%, transparent);\n  border-top-color: ${color};\n  border-radius: 50%;\n  animation: kit-spin 0.8s linear infinite;\n}`
}

export function switchCss(on: string, off: string): string {
  return `.switch {\n  width: 44px;\n  height: 26px;\n  border-radius: 999px;\n  background: ${off};\n  position: relative;\n}\n\n.switch[aria-checked="true"] {\n  background: ${on};\n}\n\n.switch::after {\n  content: "";\n  position: absolute;\n  top: 3px;\n  left: 3px;\n  width: 20px;\n  height: 20px;\n  border-radius: 50%;\n  background: white;\n  transition: transform 0.15s ease;\n}\n\n.switch[aria-checked="true"]::after {\n  transform: translateX(18px);\n}`
}

export function glitchCss(color: string): string {
  return `@keyframes kit-glitch {\n  0% { transform: translate(0); }\n  20% { transform: translate(-2px, 1px); }\n  40% { transform: translate(2px, -1px); }\n  60% { transform: translate(-1px, -1px); }\n  100% { transform: translate(0); }\n}\n\n.glitch {\n  position: relative;\n  animation: kit-glitch 0.6s infinite;\n}\n\n.glitch::before,\n.glitch::after {\n  content: attr(data-text);\n  position: absolute;\n  inset: 0;\n}\n\n.glitch::before {\n  color: ${color};\n  transform: translate(-2px, 0);\n  mix-blend-mode: screen;\n}\n\n.glitch::after {\n  color: #5ec8ff;\n  transform: translate(2px, 0);\n  mix-blend-mode: screen;\n}`
}

export function nativeShadow(x: number, y: number, blur: number, color: string, opacity: number): string {
  const alpha = Math.round(opacity * 100) / 100
  return `shadowColor: '${color}',\nshadowOffset: { width: ${x}, height: ${y} },\nshadowOpacity: ${alpha},\nshadowRadius: ${blur},\nelevation: ${Math.max(0, Math.round(blur / 2))},`
}

export function checkboxCss(color: string): string {
  return `.check {\n  width: 20px;\n  height: 20px;\n  border: 2px solid ${color};\n  border-radius: 4px;\n  display: grid;\n  place-items: center;\n}\n\n.check[aria-checked="true"] {\n  background: ${color};\n}\n\n.check[aria-checked="true"]::after {\n  content: "";\n  width: 5px;\n  height: 9px;\n  border: solid white;\n  border-width: 0 2px 2px 0;\n  transform: rotate(45deg) translate(-1px, -1px);\n}`
}

/* ---------- Text shadow ---------- */

export type TextShadowPreset = 'layered' | 'long' | 'neon' | 'outline'

export type TextShadowOptions = {
  preset: TextShadowPreset
  color: string
  /** Second colour for the layered preset. */
  accent: string
  /** Offset per layer (layered), length (long), glow radius (neon), or stroke width (outline). */
  size: number
  /** Direction for layered and long shadows, in degrees clockwise from the x axis. */
  angle: number
}

const px = (n: number) => {
  const r = Math.round(n * 100) / 100
  return r === 0 ? '0' : `${r}px`
}

export function textShadowCss(options: TextShadowOptions): string {
  const { preset, color, accent } = options
  const size = Math.max(0, options.size)
  const rad = (options.angle * Math.PI) / 180
  const dx = Math.cos(rad)
  const dy = Math.sin(rad)
  if (preset === 'layered') {
    return [
      `${px(dx * size)} ${px(dy * size)} 0 ${color}`,
      `${px(dx * size * 2)} ${px(dy * size * 2)} 0 ${accent}`,
    ].join(', ')
  }
  if (preset === 'long') {
    // One hard copy per pixel gives a solid extruded edge; a soft shadow under it grounds it.
    const steps = Math.max(1, Math.min(60, Math.round(size)))
    const layers = Array.from({ length: steps }, (_, i) => `${px(dx * (i + 1))} ${px(dy * (i + 1))} 0 ${color}`)
    layers.push(`${px(dx * (steps + 2))} ${px(dy * (steps + 2))} ${px(steps / 2 + 2)} rgba(0, 0, 0, 0.3)`)
    return layers.join(', ')
  }
  if (preset === 'neon') {
    const r = Math.max(1, size)
    return [
      `0 0 ${px(r * 0.25)} #fff`,
      `0 0 ${px(r * 0.5)} #fff`,
      `0 0 ${px(r)} ${color}`,
      `0 0 ${px(r * 2)} ${color}`,
      `0 0 ${px(r * 4)} ${color}`,
    ].join(', ')
  }
  const w = Math.max(0.5, size)
  const dirs: [number, number][] = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
  ]
  return dirs.map(([x, y]) => `${px(x * w)} ${px(y * w)} 0 ${color}`).join(', ')
}

/* ---------- Neumorphism ---------- */

export type NeuShape = 'flat' | 'concave' | 'convex' | 'pressed'

export type NeuOptions = {
  shape: NeuShape
  color: string
  size: number
  radius: number
  distance: number
  /** 0–0.6: how much lighter and darker the two shadows are than the surface. */
  intensity: number
  blur: number
}

function hexRgb(hex: string): [number, number, number] {
  const m = hex.trim().replace('#', '')
  const full = m.length === 3 ? [...m].map((c) => c + c).join('') : m
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error('Use a hex colour like #e0e0e0.')
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)]
}

/** Scales each channel by (1 + amount) and clamps: positive lightens, negative darkens. */
export function shiftLuminance(hex: string, amount: number): string {
  return `#${hexRgb(hex)
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c + c * amount)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

/** Mixes a colour toward white (amount > 0) or black (amount < 0). Unlike scaling, this lifts pure black. */
export function tint(hex: string, amount: number): string {
  const target = amount >= 0 ? 255 : 0
  const t = Math.min(1, Math.abs(amount))
  return `#${hexRgb(hex)
    .map((c) =>
      Math.round(c + (target - c) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

export function neumorphismParts(options: NeuOptions): { background: string; boxShadow: string; borderRadius: string } {
  const { color, distance, blur, intensity } = options
  // Light comes from the top left: the dark shadow falls bottom right, the highlight top left.
  const dark = shiftLuminance(color, -intensity)
  const light = shiftLuminance(color, intensity)
  const inset = options.shape === 'pressed' ? 'inset ' : ''
  const boxShadow = `${inset}${px(distance)} ${px(distance)} ${px(blur)} ${dark}, ${inset}${px(-distance)} ${px(-distance)} ${px(blur)} ${light}`
  let background = color
  if (options.shape === 'concave')
    background = `linear-gradient(145deg, ${shiftLuminance(color, -0.1)}, ${shiftLuminance(color, 0.07)})`
  if (options.shape === 'convex')
    background = `linear-gradient(145deg, ${shiftLuminance(color, 0.07)}, ${shiftLuminance(color, -0.1)})`
  return { background, boxShadow, borderRadius: px(options.radius) }
}

export function neumorphismCss(options: NeuOptions): string {
  const parts = neumorphismParts(options)
  return `width: ${px(options.size)};\nheight: ${px(options.size)};\nborder-radius: ${parts.borderRadius};\nbackground: ${parts.background};\nbox-shadow: ${parts.boxShadow};`
}

/* ---------- Neo-brutalism ---------- */

export type BrutalOptions = {
  target: 'card' | 'button'
  border: number
  offsetX: number
  offsetY: number
  radius: number
  background: string
  text: string
  ink: string
}

export function brutalCss(
  options: BrutalOptions,
  selector = options.target === 'button' ? '.button' : '.card',
): string {
  const { border, offsetX: x, offsetY: y, ink } = options
  const base = [
    `${selector} {`,
    `  background: ${options.background};`,
    `  color: ${options.text};`,
    `  border: ${px(border)} solid ${ink};`,
    `  border-radius: ${px(options.radius)};`,
    `  box-shadow: ${px(x)} ${px(y)} 0 0 ${ink};`,
  ]
  if (options.target === 'card') return [...base, `  padding: 24px;`, `}`].join('\n')
  return [
    ...base,
    `  padding: 12px 22px;`,
    `  font-weight: 700;`,
    `  cursor: pointer;`,
    `  transition: transform 0.1s ease, box-shadow 0.1s ease;`,
    `}`,
    '',
    `${selector}:hover {`,
    `  transform: translate(-2px, -2px);`,
    `  box-shadow: ${px(x + 2)} ${px(y + 2)} 0 0 ${ink};`,
    `}`,
    '',
    `${selector}:active {`,
    `  transform: translate(${px(x)}, ${px(y)});`,
    `  box-shadow: 0 0 0 0 ${ink};`,
    `}`,
  ].join('\n')
}

/* ---------- Button generator ---------- */

export type ButtonVariant = 'solid' | 'outline' | 'soft' | 'ghost' | 'brutal'

export type ButtonOptions = {
  variant: ButtonVariant
  color: string
  text: string
  padX: number
  padY: number
  radius: number
  fontSize: number
  fontWeight: number
}

export function buttonCss(options: ButtonOptions, selector = '.button'): string {
  const { color, variant } = options
  const hover = tint(color, -0.12)
  const active = tint(color, -0.22)
  const soft = tint(color, 0.85)
  const softHover = tint(color, 0.75)
  const common = [
    `  display: inline-flex;`,
    `  align-items: center;`,
    `  justify-content: center;`,
    `  gap: 0.5em;`,
    `  padding: ${px(options.padY)} ${px(options.padX)};`,
    `  border-radius: ${px(options.radius)};`,
    `  font: ${options.fontWeight} ${px(options.fontSize)}/1.2 system-ui, sans-serif;`,
    `  cursor: pointer;`,
    `  transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease;`,
  ]
  let look: string[]
  let hoverRules: string[]
  let activeRules: string[]
  switch (variant) {
    case 'solid':
      look = [`  background: ${color};`, `  color: ${options.text};`, `  border: 1px solid ${color};`]
      hoverRules = [`  background: ${hover};`, `  border-color: ${hover};`]
      activeRules = [`  background: ${active};`, `  border-color: ${active};`, `  transform: translateY(1px);`]
      break
    case 'outline':
      look = [`  background: transparent;`, `  color: ${color};`, `  border: 2px solid ${color};`]
      hoverRules = [`  background: ${color};`, `  color: ${options.text};`]
      activeRules = [`  background: ${hover};`, `  border-color: ${hover};`, `  color: ${options.text};`]
      break
    case 'soft':
      look = [`  background: ${soft};`, `  color: ${active};`, `  border: 1px solid transparent;`]
      hoverRules = [`  background: ${softHover};`]
      activeRules = [`  background: ${tint(color, 0.65)};`, `  transform: translateY(1px);`]
      break
    case 'ghost':
      look = [`  background: transparent;`, `  color: ${color};`, `  border: 1px solid transparent;`]
      hoverRules = [`  background: ${soft};`]
      activeRules = [`  background: ${softHover};`]
      break
    case 'brutal':
      look = [
        `  background: ${color};`,
        `  color: ${options.text};`,
        `  border: 2px solid #111;`,
        `  box-shadow: 4px 4px 0 0 #111;`,
      ]
      hoverRules = [`  transform: translate(-2px, -2px);`, `  box-shadow: 6px 6px 0 0 #111;`]
      activeRules = [`  transform: translate(4px, 4px);`, `  box-shadow: 0 0 0 0 #111;`]
      break
  }
  return [
    `${selector} {`,
    ...common,
    ...look,
    `}`,
    '',
    `${selector}:hover {`,
    ...hoverRules,
    `}`,
    '',
    `${selector}:active {`,
    ...activeRules,
    `}`,
    '',
    `${selector}:focus-visible {`,
    `  outline: 2px solid ${color};`,
    `  outline-offset: 2px;`,
    `}`,
  ].join('\n')
}

/* ---------- CSS noise ---------- */

export type NoiseCssOptions = {
  baseFrequency: number
  octaves: number
  opacity: number
  background: string
}

export function noiseSvg(options: NoiseCssOptions): string {
  const freq = Math.round(options.baseFrequency * 1000) / 1000
  const octaves = Math.max(1, Math.min(8, Math.round(options.octaves)))
  const opacity = Math.round(Math.max(0, Math.min(1, options.opacity)) * 100) / 100
  return `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='${octaves}' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='${opacity}'/></svg>`
}

export function noiseDataUri(options: NoiseCssOptions): string {
  return `data:image/svg+xml,${noiseSvg(options).replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23')}`
}

export function noiseCss(options: NoiseCssOptions): string {
  return `background-color: ${options.background};\nbackground-image: url("${noiseDataUri(options)}");\nbackground-size: 240px 240px;`
}
