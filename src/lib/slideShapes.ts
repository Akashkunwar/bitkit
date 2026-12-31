/**
 * The outlines of the ready-made shapes in PowerPoint and LibreOffice, and of
 * hand-drawn ones, as SVG paths for a box of `w` by `h`.
 */
import { attr, kid, kids, numberAttr } from './officeXml'

export type ShapePath = { d: string; fill: boolean; line: boolean }
/** Where the words of a shape stand, inside its box. */
export type TextBox = { x: number; y: number; w: number; h: number }
export type Outline = { paths: ShapePath[]; text?: TextBox }

type Point = readonly [number, number]
const n = (value: number) => String(Math.round(value * 100) / 100)
const at = ([x, y]: Point) => `${n(x)} ${n(y)}`
const poly = (...points: Point[]) => `M${points.map(at).join('L')}Z`
const open = (...points: Point[]) => `M${points.map(at).join('L')}`

const rad = (degrees: number) => (degrees * Math.PI) / 180
const onEllipse = (cx: number, cy: number, rx: number, ry: number, degrees: number): Point => [
  cx + rx * Math.cos(rad(degrees)),
  cy + ry * Math.sin(rad(degrees)),
]
/** Clockwise from one angle over so many degrees. Zero is on the right. */
function arcTo(cx: number, cy: number, rx: number, ry: number, start: number, sweep: number): string {
  // A full turn has the same start and end, so it goes in two halves.
  if (Math.abs(sweep) >= 359.9) return arcTo(cx, cy, rx, ry, start, 180) + arcTo(cx, cy, rx, ry, start + 180, 180)
  const end = onEllipse(cx, cy, rx, ry, start + sweep)
  return `A${n(rx)} ${n(ry)} 0 ${Math.abs(sweep) > 180 ? 1 : 0} ${sweep >= 0 ? 1 : 0} ${at(end)}`
}
const oval = (cx: number, cy: number, rx: number, ry: number) =>
  `M${at([cx + rx, cy])}${arcTo(cx, cy, rx, ry, 0, 360)}Z`

/** Corners in the order top left, top right, bottom right, bottom left. */
function corners(w: number, h: number, radius: [number, number, number, number], cut = false): string {
  const [a, b, c, d] = radius
  const turn = (r: number, x: number, y: number) => (cut ? `L${at([x, y])}` : `A${n(r)} ${n(r)} 0 0 1 ${at([x, y])}`)
  return (
    `M${at([a, 0])}L${at([w - b, 0])}${b ? turn(b, w, b) : ''}L${at([w, h - c])}${c ? turn(c, w - c, h) : ''}` +
    `L${at([d, h])}${d ? turn(d, 0, h - d) : ''}L${at([0, a])}${a ? turn(a, a, 0) : ''}Z`
  )
}

function regular(w: number, h: number, sides: number, first: number): string {
  const points = Array.from({ length: sides }, (_, i) =>
    onEllipse(w / 2, h / 2, w / 2, h / 2, first + (i * 360) / sides),
  )
  return poly(...points)
}

function star(w: number, h: number, points: number, inner: number): string {
  const out: Point[] = []
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 ? inner * 2 : 1
    out.push(onEllipse(w / 2, h / 2, (w / 2) * r, (h / 2) * r, -90 + (i * 180) / points))
  }
  return poly(...out)
}

/** The tail of a speech bubble goes to a point given from the middle, as shares of the size. */
function bubble(w: number, h: number, dx: number, dy: number, round: number): string {
  const tip: Point = [w / 2 + dx * w, h / 2 + dy * h]
  const r = Math.min(w, h) * round
  const sideways = Math.abs(dx * h) < Math.abs(dy * w) ? false : true
  const place = (value: number, size: number): [number, number] =>
    value > 0 ? [(size * 7) / 12, (size * 10) / 12] : [(size * 2) / 12, (size * 5) / 12]
  const [x1, x2] = place(dx, w)
  const [y1, y2] = place(dy, h)
  const tail = (on: boolean, ...points: Point[]) => (on ? `L${points.map(at).join('L')}` : '')
  const turn = (x: number, y: number) => (r ? `A${n(r)} ${n(r)} 0 0 1 ${at([x, y])}` : '')
  return (
    `M${at([r, 0])}${tail(!sideways && dy < 0, [x1, 0], tip, [x2, 0])}L${at([w - r, 0])}${turn(w, r)}` +
    `${tail(sideways && dx > 0, [w, y1], tip, [w, y2])}L${at([w, h - r])}${turn(w - r, h)}` +
    `${tail(!sideways && dy > 0, [x2, h], tip, [x1, h])}L${at([r, h])}${turn(0, h - r)}` +
    `${tail(sideways && dx < 0, [0, y2], tip, [0, y1])}L${at([0, r])}${turn(r, 0)}Z`
  )
}

const arrowRight = (w: number, h: number, thick: number, head: number, both = false): string => {
  const length = Math.min(w / (both ? 2 : 1), Math.min(w, h) * head)
  const top = (h * (1 - Math.min(1, thick))) / 2
  const left: Point[] = both
    ? [
        [length, h - top],
        [length, h],
        [0, h / 2],
        [length, 0],
        [length, top],
      ]
    : [
        [0, h - top],
        [0, top],
      ]
  return poly(...left, [w - length, top], [w - length, 0], [w, h / 2], [w - length, h], [w - length, h - top])
}
/** Turns a shape made for a lying box into a standing one. */
const turned = (path: string, map: (x: number, y: number) => Point) =>
  path.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) => at(map(Number(x), Number(y))))

const CLOUD =
  'M39 144C10 140 -5 105 22 85C8 55 40 30 70 45C85 12 130 12 145 36C165 5 210 8 220 34C250 5 300 15 302 50C335 55 345 95 325 112C345 140 325 175 292 175C290 210 240 220 220 196C200 225 145 225 130 195C100 215 55 205 50 178C25 180 15 155 39 144Z'

type Draw = (w: number, h: number, adj: (index: number, standard: number) => number) => string | Outline

const filled = (d: string): ShapePath => ({ d, fill: true, line: true })
const stroke = (d: string): ShapePath => ({ d, fill: false, line: true })
const body = (d: string): ShapePath => ({ d, fill: true, line: false })
const small = (w: number, h: number) => Math.min(w, h)

const PRESETS: Record<string, Draw> = {
  rect: (w, h) => corners(w, h, [0, 0, 0, 0]),
  roundRect: (w, h, a) => {
    const r = small(w, h) * Math.min(0.5, a(1, 0.16667))
    const pad = r * 0.29
    return { paths: [filled(corners(w, h, [r, r, r, r]))], text: { x: pad, y: pad, w: w - pad * 2, h: h - pad * 2 } }
  },
  round1Rect: (w, h, a) => corners(w, h, [0, small(w, h) * Math.min(0.5, a(1, 0.16667)), 0, 0]),
  round2SameRect: (w, h, a) => {
    const [t, b] = [a(1, 0.16667), a(2, 0)].map((one) => small(w, h) * Math.min(0.5, one))
    return corners(w, h, [t, t, b, b])
  },
  round2DiagRect: (w, h, a) => {
    const [t, b] = [a(1, 0.16667), a(2, 0)].map((one) => small(w, h) * Math.min(0.5, one))
    return corners(w, h, [t, b, t, b])
  },
  snip1Rect: (w, h, a) => corners(w, h, [0, small(w, h) * a(1, 0.16667), 0, 0], true),
  snip2SameRect: (w, h, a) => {
    const [t, b] = [a(1, 0.16667), a(2, 0)].map((one) => small(w, h) * Math.min(0.5, one))
    return corners(w, h, [t, t, b, b], true)
  },
  snip2DiagRect: (w, h, a) => {
    const [t, b] = [a(1, 0), a(2, 0.16667)].map((one) => small(w, h) * Math.min(0.5, one))
    return corners(w, h, [t, b, t, b], true)
  },
  ellipse: (w, h) => ({
    paths: [filled(oval(w / 2, h / 2, w / 2, h / 2))],
    text: { x: w * 0.1464, y: h * 0.1464, w: w * 0.7072, h: h * 0.7072 },
  }),
  triangle: (w, h, a) => {
    const x = w * a(1, 0.5)
    return { paths: [filled(poly([0, h], [x, 0], [w, h]))], text: { x: x / 2, y: h / 2, w: w / 2, h: h / 2 } }
  },
  rtTriangle: (w, h) => ({
    paths: [filled(poly([0, 0], [w, h], [0, h]))],
    text: { x: w / 12, y: (h * 7) / 12, w: w / 2, h: h / 3 },
  }),
  diamond: (w, h) => ({
    paths: [filled(poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]))],
    text: { x: w / 4, y: h / 4, w: w / 2, h: h / 2 },
  }),
  parallelogram: (w, h, a) => {
    const x = Math.min(w, small(w, h) * a(1, 0.25))
    return poly([0, h], [x, 0], [w, 0], [w - x, h])
  },
  trapezoid: (w, h, a) => {
    const x = Math.min(w / 2, small(w, h) * a(1, 0.25))
    return poly([0, h], [x, 0], [w - x, 0], [w, h])
  },
  pentagon: (w, h) => {
    // Five corners on a circle do not fill the box, so they are stretched to it.
    const points = Array.from({ length: 5 }, (_, i) => onEllipse(0, 0, 1, 1, -90 + i * 72))
    const [wide, low] = [points[1][0], points[2][1]]
    return poly(...points.map(([x, y]): Point => [w / 2 + (x / wide) * (w / 2), ((y + 1) / (low + 1)) * h]))
  },
  hexagon: (w, h, a) => {
    const x = Math.min(w / 2, small(w, h) * a(1, 0.25))
    return poly([0, h / 2], [x, 0], [w - x, 0], [w, h / 2], [w - x, h], [x, h])
  },
  heptagon: (w, h) => regular(w, h, 7, -90),
  octagon: (w, h, a) => {
    const r = small(w, h) * Math.min(0.5, a(1, 0.29289))
    return corners(w, h, [r, r, r, r], true)
  },
  decagon: (w, h) => regular(w, h, 10, 0),
  dodecagon: (w, h) => regular(w, h, 12, 15),
  star4: (w, h, a) => star(w, h, 4, a(1, 0.125)),
  star5: (w, h, a) => star(w, h, 5, a(1, 0.19098)),
  star6: (w, h, a) => star(w, h, 6, a(1, 0.28868)),
  star7: (w, h, a) => star(w, h, 7, a(1, 0.34601)),
  star8: (w, h, a) => star(w, h, 8, a(1, 0.375)),
  star10: (w, h, a) => star(w, h, 10, a(1, 0.42533)),
  star12: (w, h, a) => star(w, h, 12, a(1, 0.375)),
  star16: (w, h, a) => star(w, h, 16, a(1, 0.375)),
  star24: (w, h, a) => star(w, h, 24, a(1, 0.375)),
  star32: (w, h, a) => star(w, h, 32, a(1, 0.375)),
  irregularSeal1: (w, h) => star(w, h, 12, 0.32),
  irregularSeal2: (w, h) => star(w, h, 14, 0.34),
  rightArrow: (w, h, a) => arrowRight(w, h, a(1, 0.5), a(2, 0.5)),
  leftArrow: (w, h, a) => turned(arrowRight(w, h, a(1, 0.5), a(2, 0.5)), (x, y) => [w - x, y]),
  downArrow: (w, h, a) => turned(arrowRight(h, w, a(1, 0.5), a(2, 0.5)), (x, y) => [w - y, x]),
  upArrow: (w, h, a) => turned(arrowRight(h, w, a(1, 0.5), a(2, 0.5)), (x, y) => [y, h - x]),
  leftRightArrow: (w, h, a) => arrowRight(w, h, a(1, 0.5), a(2, 0.5), true),
  upDownArrow: (w, h, a) => turned(arrowRight(h, w, a(1, 0.5), a(2, 0.5), true), (x, y) => [w - y, x]),
  notchedRightArrow: (w, h, a) => {
    const length = Math.min(w, small(w, h) * a(2, 0.5))
    const top = (h * (1 - a(1, 0.5))) / 2
    const notch = ((h / 2 - top) * length) / (h / 2)
    return poly(
      [0, top],
      [w - length, top],
      [w - length, 0],
      [w, h / 2],
      [w - length, h],
      [w - length, h - top],
      [0, h - top],
      [notch, h / 2],
    )
  },
  bentArrow: (w, h, a) => {
    const s = small(w, h)
    const [thick, half, head] = [s * a(1, 0.25), s * a(2, 0.25), s * a(3, 0.25)]
    const r = Math.min(s * a(4, 0.4375), w - head, h - half + thick / 2)
    const top = half - thick / 2
    const inner = Math.max(0, r - thick)
    return (
      `M0 ${n(h)}L${at([0, top + r])}A${n(r)} ${n(r)} 0 0 1 ${at([r, top])}L${at([w - head, top])}L${at([w - head, 0])}` +
      `L${at([w, half])}L${at([w - head, half * 2])}L${at([w - head, top + thick])}L${at([thick + inner, top + thick])}` +
      `A${n(inner)} ${n(inner)} 0 0 0 ${at([thick, top + thick + inner])}L${at([thick, h])}Z`
    )
  },
  homePlate: (w, h, a) => {
    const x = Math.max(0, w - small(w, h) * a(1, 0.5))
    return poly([0, 0], [x, 0], [w, h / 2], [x, h], [0, h])
  },
  chevron: (w, h, a) => {
    const x = Math.min(w, small(w, h) * a(1, 0.5))
    return {
      paths: [filled(poly([0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h], [x, h / 2]))],
      text: { x: Math.min(x, w / 3), y: 0, w: Math.max(w / 3, w - x * 2), h },
    }
  },
  plus: (w, h, a) => {
    const r = small(w, h) * Math.min(0.5, a(1, 0.25))
    return poly(
      [r, 0],
      [w - r, 0],
      [w - r, r],
      [w, r],
      [w, h - r],
      [w - r, h - r],
      [w - r, h],
      [r, h],
      [r, h - r],
      [0, h - r],
      [0, r],
      [r, r],
    )
  },
  mathPlus: (w, h, a) => {
    const t = (small(w, h) * a(1, 0.2352)) / 2
    const [x, y] = [w * 0.1325, h * 0.1325]
    const [cx, cy] = [w / 2, h / 2]
    return poly(
      [cx - t, y],
      [cx + t, y],
      [cx + t, cy - t],
      [w - x, cy - t],
      [w - x, cy + t],
      [cx + t, cy + t],
      [cx + t, h - y],
      [cx - t, h - y],
      [cx - t, cy + t],
      [x, cy + t],
      [x, cy - t],
      [cx - t, cy - t],
    )
  },
  mathMinus: (w, h, a) => {
    const t = (h * a(1, 0.2352)) / 2
    return poly([w * 0.1325, h / 2 - t], [w * 0.8675, h / 2 - t], [w * 0.8675, h / 2 + t], [w * 0.1325, h / 2 + t])
  },
  mathMultiply: (w, h, a) => {
    const t = (small(w, h) * a(1, 0.2352)) / 2
    const r = small(w, h) * 0.37
    const bar = (degrees: number) => {
      const [c, s] = [Math.cos(rad(degrees)), Math.sin(rad(degrees))]
      const point = (x: number, y: number): Point => [w / 2 + x * c - y * s, h / 2 + x * s + y * c]
      return poly(point(-r, -t), point(r, -t), point(r, t), point(-r, t))
    }
    return { paths: [body(bar(45)), body(bar(-45))] }
  },
  mathEqual: (w, h, a) => {
    const [t, gap] = [h * a(1, 0.2352), (h * a(2, 0.1176)) / 2]
    const bar = (y: number) => poly([w * 0.1325, y], [w * 0.8675, y], [w * 0.8675, y + t], [w * 0.1325, y + t])
    return bar(h / 2 - gap - t) + bar(h / 2 + gap)
  },
  donut: (w, h, a) => {
    const t = small(w, h) * Math.min(0.5, a(1, 0.25))
    // The hole goes the other way round, or it would be filled.
    const [rx, ry] = [w / 2 - t, h / 2 - t]
    return `${oval(w / 2, h / 2, w / 2, h / 2)}M${at([w / 2 + rx, h / 2])}${arcTo(w / 2, h / 2, rx, ry, 0, -180)}${arcTo(w / 2, h / 2, rx, ry, 180, -180)}Z`
  },
  noSmoking: (w, h, a) => {
    const t = small(w, h) * Math.min(0.5, a(1, 0.1875))
    const [x, y] = [(w / 2 - t / 2) * Math.SQRT1_2, (h / 2 - t / 2) * Math.SQRT1_2]
    const d = (t / 2) * Math.SQRT1_2
    const [cx, cy] = [w / 2, h / 2]
    const [rx, ry] = [w / 2 - t, h / 2 - t]
    return {
      paths: [
        filled(
          `${oval(cx, cy, w / 2, h / 2)}M${at([cx + rx, cy])}${arcTo(cx, cy, rx, ry, 0, -180)}${arcTo(cx, cy, rx, ry, 180, -180)}Z`,
        ),
        body(
          poly([cx - x + d, cy - y - d], [cx + x + d, cy + y - d], [cx + x - d, cy + y + d], [cx - x - d, cy - y + d]),
        ),
      ],
    }
  },
  pie: (w, h, a) => {
    const [from, to] = [a(1, 0) * (100_000 / 60_000), a(2, 162) * (100_000 / 60_000)]
    return `M${at([w / 2, h / 2])}L${at(onEllipse(w / 2, h / 2, w / 2, h / 2, from))}${arcTo(w / 2, h / 2, w / 2, h / 2, from, (to - from + 360) % 360 || 360)}Z`
  },
  chord: (w, h, a) => {
    const [from, to] = [a(1, 27) * (100_000 / 60_000), a(2, 162) * (100_000 / 60_000)]
    return `M${at(onEllipse(w / 2, h / 2, w / 2, h / 2, from))}${arcTo(w / 2, h / 2, w / 2, h / 2, from, (to - from + 360) % 360 || 360)}Z`
  },
  arc: (w, h, a) => {
    const [from, to] = [a(1, 162) * (100_000 / 60_000), a(2, 0) * (100_000 / 60_000)]
    return {
      paths: [
        stroke(
          `M${at(onEllipse(w / 2, h / 2, w / 2, h / 2, from))}${arcTo(w / 2, h / 2, w / 2, h / 2, from, (to - from + 360) % 360 || 360)}`,
        ),
      ],
    }
  },
  blockArc: (w, h, a) => {
    const [from, to] = [a(1, 108) * (100_000 / 60_000), a(2, 0) * (100_000 / 60_000)]
    const t = small(w, h) * Math.min(0.5, a(3, 0.25))
    const sweep = (to - from + 360) % 360 || 360
    const [cx, cy] = [w / 2, h / 2]
    return `M${at(onEllipse(cx, cy, cx, cy, from))}${arcTo(cx, cy, cx, cy, from, sweep)}L${at(onEllipse(cx, cy, cx - t, cy - t, to))}${arcTo(cx, cy, cx - t, cy - t, to, -sweep)}Z`
  },
  teardrop: (w, h) =>
    `M${at([w, h / 2])}${arcTo(w / 2, h / 2, w / 2, h / 2, 0, 270)}Q${at([w * 0.75, 0])} ${at([w, 0])}Q${at([w, h * 0.25])} ${at([w, h / 2])}Z`,
  frame: (w, h, a) => {
    const t = small(w, h) * Math.min(0.5, a(1, 0.125))
    return `${poly([0, 0], [w, 0], [w, h], [0, h])}${poly([t, t], [t, h - t], [w - t, h - t], [w - t, t])}`
  },
  halfFrame: (w, h, a) => {
    const [t, l] = [small(w, h) * a(1, 0.33333), small(w, h) * a(2, 0.33333)]
    return poly([0, 0], [w, 0], [w - (t * w) / h, t], [l, t], [l, h - (l * h) / w], [0, h])
  },
  corner: (w, h, a) => {
    const [b, l] = [small(w, h) * a(1, 0.5), small(w, h) * a(2, 0.5)]
    return poly([0, 0], [l, 0], [l, h - b], [w, h - b], [w, h], [0, h])
  },
  diagStripe: (w, h, a) => poly([0, h * a(1, 0.5)], [w * a(1, 0.5), 0], [w, 0], [0, h]),
  heart: (w, h) =>
    `M${at([w / 2, h / 4])}C${at([(w * 17) / 24, -h / 3])} ${at([w * 1.17, h / 4])} ${at([w / 2, h])}C${at([-w * 0.17, h / 4])} ${at([(w * 7) / 24, -h / 3])} ${at([w / 2, h / 4])}Z`,
  lightningBolt: (w, h) =>
    poly(
      ...(
        [
          [8472, 0],
          [12860, 6080],
          [11050, 6797],
          [16577, 12007],
          [14767, 12877],
          [21600, 21600],
          [10012, 14915],
          [12222, 13987],
          [5022, 9705],
          [7602, 8382],
          [0, 3890],
        ] as const
      ).map(([x, y]): Point => [(x / 21600) * w, (y / 21600) * h]),
    ),
  sun: (w, h, a) => {
    const r = 0.5 - a(1, 0.25)
    const rays = Array.from({ length: 8 }, (_, i) => {
      const turn = i * 45
      const side = (off: number) => onEllipse(w / 2, h / 2, w * (r + 0.06), h * (r + 0.06), turn + off)
      return poly(side(-13), onEllipse(w / 2, h / 2, w / 2, h / 2, turn), side(13))
    })
    return oval(w / 2, h / 2, w * r, h * r) + rays.join('')
  },
  moon: (w, h, a) => {
    const x = w * a(1, 0.5)
    return `M${at([w, 0])}A${n(w)} ${n(h / 2)} 0 0 0 ${at([w, h])}A${n(Math.max(1, (w - x) * 1.2))} ${n(h / 1.9)} 0 0 1 ${at([w, 0])}Z`
  },
  cloud: (w, h) => turned(CLOUD, (x, y) => [((x - 10) / 330) * w, ((y - 12) / 205) * h]),
  cloudCallout: (w, h, a) => {
    const [x, y] = [w / 2 + a(1, -0.20833) * w, h / 2 + a(2, 0.625) * h]
    const step = (part: number, r: number) =>
      oval(w / 2 + (x - w / 2) * part, h / 2 + (y - h / 2) * part, small(w, h) * r, small(w, h) * r)
    return `${turned(CLOUD, (px, py) => [((px - 10) / 330) * w, ((py - 12) / 205) * h])}${step(0.85, 0.05)}${step(1, 0.03)}`
  },
  wedgeRectCallout: (w, h, a) => bubble(w, h, a(1, -0.20833), a(2, 0.625), 0),
  wedgeRoundRectCallout: (w, h, a) => bubble(w, h, a(1, -0.20833), a(2, 0.625), a(3, 0.16667)),
  wedgeEllipseCallout: (w, h, a) => {
    const [dx, dy] = [a(1, -0.20833), a(2, 0.625)]
    const middle = (Math.atan2(dy * h * w, dx * w * h) * 180) / Math.PI
    return `M${at([w / 2 + dx * w, h / 2 + dy * h])}L${at(onEllipse(w / 2, h / 2, w / 2, h / 2, middle + 11))}${arcTo(w / 2, h / 2, w / 2, h / 2, middle + 11, 338)}Z`
  },
  can: (w, h, a) => {
    const r = Math.min(h / 2, (small(w, h) * a(1, 0.25)) / 2)
    const lid = oval(w / 2, r, w / 2, r)
    return {
      paths: [
        filled(
          `M0 ${n(r)}A${n(w / 2)} ${n(r)} 0 0 1 ${at([w, r])}L${at([w, h - r])}A${n(w / 2)} ${n(r)} 0 0 1 ${at([0, h - r])}Z`,
        ),
        stroke(lid),
      ],
      text: { x: 0, y: r * 2, w, h: h - r * 3 },
    }
  },
  cube: (w, h, a) => {
    const t = small(w, h) * a(1, 0.25)
    return {
      paths: [
        filled(poly([0, t], [t, 0], [w, 0], [w, h - t], [w - t, h], [0, h])),
        stroke(`${open([0, t], [w - t, t], [w - t, h])}${open([w - t, t], [w, 0])}`),
      ],
      text: { x: 0, y: t, w: w - t, h: h - t },
    }
  },
  bevel: (w, h, a) => {
    const t = small(w, h) * a(1, 0.125)
    return {
      paths: [
        filled(corners(w, h, [0, 0, 0, 0])),
        stroke(
          `${poly([t, t], [w - t, t], [w - t, h - t], [t, h - t])}${open([0, 0], [t, t])}${open([w, 0], [w - t, t])}${open([w, h], [w - t, h - t])}${open([0, h], [t, h - t])}`,
        ),
      ],
      text: { x: t, y: t, w: w - t * 2, h: h - t * 2 },
    }
  },
  foldedCorner: (w, h, a) => {
    const t = small(w, h) * a(1, 0.16667)
    return {
      paths: [
        filled(poly([0, 0], [w, 0], [w, h - t], [w - t, h], [0, h])),
        stroke(open([w - t, h], [w - t * 0.8, h - t * 0.8], [w, h - t])),
      ],
    }
  },
  plaque: (w, h, a) =>
    corners(w, h, [1, 1, 1, 1].map(() => small(w, h) * a(1, 0.16667)) as [number, number, number, number]).replaceAll(
      ' 0 0 1 ',
      ' 0 0 0 ',
    ),
  leftBracket: (w, h, a) => {
    const r = Math.min(h / 2, small(w, h) * a(1, 0.08333))
    return {
      paths: [
        stroke(
          `M${at([w, h])}A${n(w)} ${n(r)} 0 0 1 ${at([0, h - r])}L${at([0, r])}A${n(w)} ${n(r)} 0 0 1 ${at([w, 0])}`,
        ),
      ],
    }
  },
  rightBracket: (w, h, a) => {
    const r = Math.min(h / 2, small(w, h) * a(1, 0.08333))
    return {
      paths: [stroke(`M0 0A${n(w)} ${n(r)} 0 0 1 ${at([w, r])}L${at([w, h - r])}A${n(w)} ${n(r)} 0 0 1 ${at([0, h])}`)],
    }
  },
  leftBrace: (w, h, a) => {
    const [r, y] = [Math.min(h / 4, small(w, h) * a(1, 0.08333)), h * a(2, 0.5)]
    const q = w / 2
    return {
      paths: [
        stroke(
          `M${at([w, h])}A${n(q)} ${n(r)} 0 0 1 ${at([q, h - r])}L${at([q, y + r])}A${n(q)} ${n(r)} 0 0 0 ${at([0, y])}A${n(q)} ${n(r)} 0 0 0 ${at([q, y - r])}L${at([q, r])}A${n(q)} ${n(r)} 0 0 1 ${at([w, 0])}`,
        ),
      ],
    }
  },
  rightBrace: (w, h, a) => {
    const [r, y] = [Math.min(h / 4, small(w, h) * a(1, 0.08333)), h * a(2, 0.5)]
    const q = w / 2
    return {
      paths: [
        stroke(
          `M0 0A${n(q)} ${n(r)} 0 0 1 ${at([q, r])}L${at([q, y - r])}A${n(q)} ${n(r)} 0 0 0 ${at([w, y])}A${n(q)} ${n(r)} 0 0 0 ${at([q, y + r])}L${at([q, h - r])}A${n(q)} ${n(r)} 0 0 1 ${at([0, h])}`,
        ),
      ],
    }
  },
  bracketPair: (w, h, a) => {
    const r = small(w, h) * a(1, 0.16667)
    return {
      paths: [
        stroke(
          `M${at([r, h])}A${n(r)} ${n(r)} 0 0 1 ${at([0, h - r])}L${at([0, r])}A${n(r)} ${n(r)} 0 0 1 ${at([r, 0])}M${at([w - r, 0])}A${n(r)} ${n(r)} 0 0 1 ${at([w, r])}L${at([w, h - r])}A${n(r)} ${n(r)} 0 0 1 ${at([w - r, h])}`,
        ),
      ],
    }
  },
  flowChartInputOutput: (w, h) => poly([0, h], [w / 5, 0], [w, 0], [(w * 4) / 5, h]),
  flowChartTerminator: (w, h) => {
    const r = small(w, h) / 2
    return corners(w, h, [r, r, r, r])
  },
  flowChartAlternateProcess: (w, h) => {
    const r = small(w, h) / 6
    return corners(w, h, [r, r, r, r])
  },
  flowChartPredefinedProcess: (w, h) => ({
    paths: [
      filled(corners(w, h, [0, 0, 0, 0])),
      stroke(`${open([w / 8, 0], [w / 8, h])}${open([(w * 7) / 8, 0], [(w * 7) / 8, h])}`),
    ],
    text: { x: w / 8, y: 0, w: (w * 3) / 4, h },
  }),
  flowChartInternalStorage: (w, h) => ({
    paths: [
      filled(corners(w, h, [0, 0, 0, 0])),
      stroke(`${open([w / 8, 0], [w / 8, h])}${open([0, h / 8], [w, h / 8])}`),
    ],
  }),
  flowChartDocument: (w, h) =>
    `M0 0L${at([w, 0])}L${at([w, h * 0.8])}C${at([w / 2, h * 0.8])} ${at([w / 2, h * 1.1])} ${at([0, h * 0.93])}Z`,
  flowChartPreparation: (w, h) =>
    poly([0, h / 2], [w / 5, 0], [(w * 4) / 5, 0], [w, h / 2], [(w * 4) / 5, h], [w / 5, h]),
  flowChartManualInput: (w, h) => poly([0, h / 5], [w, 0], [w, h], [0, h]),
  flowChartManualOperation: (w, h) => poly([0, 0], [w, 0], [(w * 4) / 5, h], [w / 5, h]),
  flowChartOffpageConnector: (w, h) => poly([0, 0], [w, 0], [w, h * 0.8], [w / 2, h], [0, h * 0.8]),
  flowChartPunchedCard: (w, h) => poly([w / 5, 0], [w, 0], [w, h], [0, h], [0, h / 5]),
  flowChartDelay: (w, h) => `M0 0L${at([w / 2, 0])}A${n(w / 2)} ${n(h / 2)} 0 0 1 ${at([w / 2, h])}L0 ${n(h)}Z`,
  flowChartMerge: (w, h) => poly([0, 0], [w, 0], [w / 2, h]),
  flowChartSort: (w, h) => ({
    paths: [filled(poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2])), stroke(open([0, h / 2], [w, h / 2]))],
  }),
  flowChartOnlineStorage: (w, h) =>
    `M${at([w / 6, 0])}L${at([w, 0])}A${n(w / 6)} ${n(h / 2)} 0 0 0 ${at([w, h])}L${at([w / 6, h])}A${n(w / 6)} ${n(h / 2)} 0 0 1 ${at([w / 6, 0])}Z`,
  flowChartSummingJunction: (w, h) => {
    const [x, y] = [w * 0.1464, h * 0.1464]
    return {
      paths: [
        filled(oval(w / 2, h / 2, w / 2, h / 2)),
        stroke(`${open([x, y], [w - x, h - y])}${open([w - x, y], [x, h - y])}`),
      ],
    }
  },
  flowChartOr: (w, h) => ({
    paths: [
      filled(oval(w / 2, h / 2, w / 2, h / 2)),
      stroke(`${open([0, h / 2], [w, h / 2])}${open([w / 2, 0], [w / 2, h])}`),
    ],
  }),
  line: (w, h) => ({ paths: [stroke(open([0, 0], [w, h]))] }),
  bentConnector2: (w, h) => ({ paths: [stroke(open([0, 0], [w, 0], [w, h]))] }),
  bentConnector3: (w, h, a) => {
    const x = w * a(1, 0.5)
    return { paths: [stroke(open([0, 0], [x, 0], [x, h], [w, h]))] }
  },
  bentConnector4: (w, h, a) => {
    const [x, y] = [w * a(1, 0.5), h * a(2, 0.5)]
    return { paths: [stroke(open([0, 0], [x, 0], [x, y], [w, y], [w, h]))] }
  },
  bentConnector5: (w, h, a) => {
    const [x, y, z] = [w * a(1, 0.5), h * a(2, 0.5), w * a(3, 0.5)]
    return { paths: [stroke(open([0, 0], [x, 0], [x, y], [z, y], [z, h], [w, h]))] }
  },
  curvedConnector2: (w, h) => ({ paths: [stroke(`M0 0C${at([w / 2, 0])} ${at([w, h / 2])} ${at([w, h])}`)] }),
  curvedConnector3: (w, h, a) => {
    const x = w * a(1, 0.5)
    return {
      paths: [
        stroke(
          `M0 0C${at([x / 2, 0])} ${at([x, h / 4])} ${at([x, h / 2])}C${at([x, (h * 3) / 4])} ${at([(x + w) / 2, h])} ${at([w, h])}`,
        ),
      ],
    }
  },
}

const SAME: Record<string, string> = {
  flowChartProcess: 'rect',
  flowChartDecision: 'diamond',
  flowChartConnector: 'ellipse',
  flowChartExtract: 'triangle',
  flowChartMagneticDisk: 'can',
  textRect: 'rect',
  actionButtonBlank: 'rect',
  round2SameRectangle: 'round2SameRect',
  straightConnector1: 'line',
  borderCallout1: 'rect',
  callout1: 'rect',
  snipRoundRect: 'snip1Rect',
  ribbon2: 'rect',
  ribbon: 'rect',
}

/** Adjustments come as shares of 100000. Null for a shape that is not known here. */
export function presetOutline(name: string, w: number, h: number, adjust: Map<string, number>): Outline | null {
  const draw = PRESETS[name] ?? PRESETS[SAME[name]]
  if (!draw) return null
  const made = draw(w, h, (index, standard) => {
    const value = adjust.get(`adj${index}`) ?? (index === 1 ? adjust.get('adj') : undefined)
    return value === undefined ? standard : value / 100_000
  })
  return typeof made === 'string' ? { paths: [filled(made)] } : made
}

/** Works out the sums a hand-drawn shape gives its points with, such as `*\/ w 1 2`. */
function makeSums(w: number, h: number) {
  const known = new Map<string, number>(
    Object.entries({
      ...{ w, h, l: 0, t: 0, r: w, b: h, hc: w / 2, vc: h / 2, ss: Math.min(w, h), ls: Math.max(w, h) },
      ...{ cd2: 10_800_000, cd4: 5_400_000, cd8: 2_700_000, '3cd4': 16_200_000, '3cd8': 8_100_000 },
      ...{ '5cd8': 13_500_000, '7cd8': 18_900_000 },
    }),
  )
  for (const part of [2, 3, 4, 5, 6, 8, 10, 12, 16, 32]) {
    known.set(`wd${part}`, w / part)
    known.set(`hd${part}`, h / part)
    known.set(`ssd${part}`, Math.min(w, h) / part)
  }
  const value = (word: string | null | undefined): number => {
    if (!word) return 0
    const number = Number(word)
    return Number.isFinite(number) ? number : (known.get(word) ?? 0)
  }
  const angle = (one: number) => rad(one / 60_000)
  const work = (formula: string): number => {
    const [kind, ...words] = formula.trim().split(/\s+/)
    const [x, y, z] = words.map(value)
    switch (kind) {
      case '*/':
        return z ? (x * y) / z : 0
      case '+-':
        return x + y - z
      case '+/':
        return z ? (x + y) / z : 0
      case '?:':
        return x > 0 ? y : z
      case 'abs':
        return Math.abs(x)
      case 'at2':
        return (Math.atan2(y, x) * 180 * 60_000) / Math.PI
      case 'cat2':
        return x * Math.cos(Math.atan2(z, y))
      case 'sat2':
        return x * Math.sin(Math.atan2(z, y))
      case 'cos':
        return x * Math.cos(angle(y))
      case 'sin':
        return x * Math.sin(angle(y))
      case 'tan':
        return x * Math.tan(angle(y))
      case 'max':
        return Math.max(x, y)
      case 'min':
        return Math.min(x, y)
      case 'mod':
        return Math.hypot(x, y, z)
      case 'pin':
        return Math.min(z, Math.max(x, y))
      case 'sqrt':
        return Math.sqrt(Math.max(0, x))
      default:
        return x ?? 0
    }
  }
  return { value, define: (name: string, formula: string) => known.set(name, work(formula)) }
}

/** A `custGeom`. `w` and `h` are in CSS pixels. */
export function drawnOutline(geometry: Element, w: number, h: number): Outline | null {
  const paths: ShapePath[] = []
  for (const path of kids(kid(geometry, 'pathLst'), 'path')) {
    const own = { w: numberAttr(path, 'w') || w * 9525, h: numberAttr(path, 'h') || h * 9525 }
    const sums = makeSums(w * 9525, h * 9525)
    for (const list of ['avLst', 'gdLst']) {
      for (const one of kids(kid(geometry, list), 'gd')) sums.define(attr(one, 'name') ?? '', attr(one, 'fmla') ?? '')
    }
    const [sx, sy] = [w / own.w, h / own.h]
    let pen: Point = [0, 0]
    let d = ''
    for (const step of kids(path)) {
      const points = kids(step, 'pt').map((pt): Point => [
        sums.value(attr(pt, 'x')) * sx,
        sums.value(attr(pt, 'y')) * sy,
      ])
      const last = points[points.length - 1]
      if (step.localName === 'moveTo' && last) d += `M${at(last)}`
      else if (step.localName === 'lnTo' && last) d += `L${at(last)}`
      else if (step.localName === 'cubicBezTo' && points.length === 3) d += `C${points.map(at).join(' ')}`
      else if (step.localName === 'quadBezTo' && points.length === 2) d += `Q${points.map(at).join(' ')}`
      else if (step.localName === 'close') d += 'Z'
      else if (step.localName === 'arcTo') {
        const read = (name: string) => sums.value(attr(step, name))
        const [rx, ry] = [read('wR') * sx, read('hR') * sy]
        const [start, sweep] = [read('stAng') / 60_000, read('swAng') / 60_000]
        const cx = pen[0] - rx * Math.cos(rad(start))
        const cy = pen[1] - ry * Math.sin(rad(start))
        d += arcTo(cx, cy, rx, ry, start, sweep)
        pen = onEllipse(cx, cy, rx, ry, start + sweep)
        continue
      }
      if (last) pen = last
    }
    if (d) paths.push({ d, fill: attr(path, 'fill') !== 'none', line: attr(path, 'stroke') !== '0' })
  }
  return paths.length ? { paths } : null
}
