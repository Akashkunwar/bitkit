/** Reading a PowerPoint file (.pptx) into slides, with its theme, its layouts and what they hand down. */
import { chartSvg, type ChartKind } from './chart'
import { safeHref } from './docBlocks'
import { pictureAddress } from './docPicture'
import { SYMBOLS } from './docxRead'
import { listNumber } from './listNumber'
import {
  attr,
  choices,
  descendants,
  emuToPx,
  kid,
  kids,
  lose,
  numberAttr,
  OfficeError,
  OfficePackage,
  type Lost,
  type Relation,
} from './officeXml'
import { drawnOutline, presetOutline, type Outline } from './slideShapes'
import {
  NO_CUT,
  plainShape,
  type Fill,
  type Line,
  type Slide,
  type SlideCell,
  type SlideDeck,
  type SlidePara,
  type SlideRun,
  type SlideShape,
  type SlideText,
} from './slides'

type Rgba = { r: number; g: number; b: number; a: number }

const NAMED: Record<string, string> = {
  ...{ black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00' },
  ...{ orange: 'FFA500', purple: '800080', gray: '808080', grey: '808080', cyan: '00FFFF', magenta: 'FF00FF' },
  ...{ ltGray: 'D3D3D3', lightGray: 'D3D3D3', dkGray: 'A9A9A9', darkGray: 'A9A9A9', silver: 'C0C0C0' },
  ...{ navy: '000080', teal: '008080', maroon: '800000', olive: '808000', lime: '00FF00', pink: 'FFC0CB' },
  ...{ brown: 'A52A2A', gold: 'FFD700', dkBlue: '00008B', dkGreen: '006400', dkRed: '8B0000' },
}

const fromHex = (hex: string): Rgba => {
  const value = parseInt(hex.slice(0, 6), 16) || 0
  return { r: value >> 16, g: (value >> 8) & 255, b: value & 255, a: 1 }
}

function toHsl({ r, g, b }: Rgba): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255]
  const [max, min] = [Math.max(x, y, z), Math.min(x, y, z)]
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === x ? (y - z) / d + (y < z ? 6 : 0) : max === y ? (z - x) / d + 2 : (x - y) / d + 4
  return [h / 6, s, l]
}

function fromHsl(h: number, s: number, l: number, a: number): Rgba {
  const hue = (t: number) => {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s
    const p = 2 * l - q
    const u = ((t % 1) + 1) % 1
    const value = u < 1 / 6 ? p + (q - p) * 6 * u : u < 1 / 2 ? q : u < 2 / 3 ? p + (q - p) * (2 / 3 - u) * 6 : p
    return Math.round(value * 255)
  }
  return { r: hue(h + 1 / 3), g: hue(h), b: hue(h - 1 / 3), a }
}

const clamp = (value: number, most = 1) => Math.min(most, Math.max(0, value))
const css = ({ r, g, b, a }: Rgba) =>
  a >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`

type Theme = {
  colors: Map<string, string>
  fonts: { major: string; minor: string }
  fills: Element[]
  backgrounds: Element[]
  lines: Element[]
  relations: Map<string, Relation>
}

const EMPTY_THEME: Theme = {
  colors: new Map(),
  fonts: { major: '', minor: '' },
  fills: [],
  backgrounds: [],
  lines: [],
  relations: new Map(),
}

/** What a slide, its layout and its master have between them. */
type Scene = {
  pack: OfficePackage
  lost: Lost
  relations: Map<string, Relation>
  theme: Theme
  /** `tx1` can mean the dark or the light colour of the theme. */
  map: Map<string, string>
  /** The colour that stands in for `phClr` in a style of the theme. */
  own?: Rgba
}

function readTheme(root: Element | null, relations: Map<string, Relation>): Theme {
  const elements = kid(root, 'themeElements')
  const colors = new Map<string, string>()
  for (const one of kids(kid(elements, 'clrScheme'))) {
    const value = one.firstElementChild
    colors.set(one.localName, attr(value, 'lastClr') ?? attr(value, 'val') ?? '000000')
  }
  const face = (kind: string) => attr(kid(elements, 'fontScheme', kind, 'latin'), 'typeface') ?? ''
  const format = kid(elements, 'fmtScheme')
  return {
    colors,
    fonts: { major: face('majorFont'), minor: face('minorFont') },
    fills: kids(kid(format, 'fillStyleLst')),
    backgrounds: kids(kid(format, 'bgFillStyleLst')),
    lines: kids(kid(format, 'lnStyleLst')),
    relations,
  }
}

/** The colour inside a tag such as `solidFill`. */
function colorIn(scene: Scene, holder: Element | null): Rgba | null {
  const node = kids(holder).find((one) => /Clr$/.test(one.localName))
  if (!node) return null
  let color: Rgba
  const value = attr(node, 'val') ?? ''
  if (node.localName === 'srgbClr') color = fromHex(value)
  else if (node.localName === 'sysClr')
    color = fromHex(attr(node, 'lastClr') ?? (value === 'window' ? 'FFFFFF' : '000000'))
  else if (node.localName === 'prstClr') color = fromHex(NAMED[value] ?? '808080')
  else if (node.localName === 'schemeClr') {
    if (value === 'phClr') color = scene.own ?? fromHex('000000')
    else color = fromHex(scene.theme.colors.get(scene.map.get(value) ?? value) ?? '000000')
  } else if (node.localName === 'hslClr') {
    const part = (name: string, by: number) => (numberAttr(node, name) ?? 0) / by
    color = fromHsl(part('hue', 21_600_000), part('sat', 100_000), part('lum', 100_000), 1)
  } else {
    const part = (name: string) => Math.round(255 * clamp((numberAttr(node, name) ?? 0) / 100_000) ** (1 / 2.2))
    color = { r: part('r'), g: part('g'), b: part('b'), a: 1 }
  }
  for (const change of kids(node)) {
    const by = (numberAttr(change, 'val') ?? 0) / 100_000
    const [h, s, l] = toHsl(color)
    const mix = (to: number) => ({
      r: Math.round(color.r * by + to * (1 - by)),
      g: Math.round(color.g * by + to * (1 - by)),
      b: Math.round(color.b * by + to * (1 - by)),
      a: color.a,
    })
    switch (change.localName) {
      case 'alpha':
        color = { ...color, a: clamp(by) }
        break
      case 'lumMod':
        color = fromHsl(h, s, clamp(l * by), color.a)
        break
      case 'lumOff':
        color = fromHsl(h, s, clamp(l + by), color.a)
        break
      case 'satMod':
        color = fromHsl(h, clamp(s * by), l, color.a)
        break
      case 'satOff':
        color = fromHsl(h, clamp(s + by), l, color.a)
        break
      case 'hueOff':
        color = fromHsl(h + (numberAttr(change, 'val') ?? 0) / 21_600_000, s, l, color.a)
        break
      case 'tint':
        color = mix(255)
        break
      case 'shade':
        color = mix(0)
        break
      case 'gray': {
        const grey = Math.round(color.r * 0.3 + color.g * 0.59 + color.b * 0.11)
        color = { r: grey, g: grey, b: grey, a: color.a }
        break
      }
      case 'inv':
        color = { r: 255 - color.r, g: 255 - color.g, b: 255 - color.b, a: color.a }
        break
    }
  }
  return color
}

/** `undefined` when nothing is said, so that something else may decide. */
function fillIn(scene: Scene, holder: Element | null, group?: Fill | null): Fill | null | undefined {
  for (const node of kids(holder)) {
    switch (node.localName) {
      case 'noFill':
        return null
      case 'grpFill':
        return group ?? null
      case 'solidFill': {
        const color = colorIn(scene, node)
        return color ? { kind: 'color', color: css(color) } : null
      }
      case 'pattFill': {
        // From a distance a pattern is the mix of its two colours.
        const [front, back] = [colorIn(scene, kid(node, 'fgClr')), colorIn(scene, kid(node, 'bgClr'))]
        if (!front || !back) return null
        const share = /^pct(\d+)$/.exec(attr(node, 'prst') ?? '')
        const part = share ? Number(share[1]) / 100 : 0.4
        const mix = (a: number, b: number) => Math.round(a * part + b * (1 - part))
        return {
          kind: 'color',
          color: css({ r: mix(front.r, back.r), g: mix(front.g, back.g), b: mix(front.b, back.b), a: 1 }),
        }
      }
      case 'gradFill': {
        const stops = kids(kid(node, 'gsLst'), 'gs')
          .map((stop) => ({
            at: (numberAttr(stop, 'pos') ?? 0) / 100_000,
            color: css(colorIn(scene, stop) ?? fromHex('808080')),
          }))
          .sort((a, b) => a.at - b.at)
        if (!stops.length) return null
        const angle = kid(node, 'path') ? null : (numberAttr(kid(node, 'lin'), 'ang') ?? 0) / 60_000
        return { kind: 'gradient', stops, angle }
      }
      case 'blipFill': {
        const src = blipAddress(scene, kid(node, 'blip'))
        return src ? { kind: 'picture', src } : null
      }
    }
  }
  return undefined
}

function blipAddress(scene: Scene, blip: Element | null): string | null {
  const relation = scene.relations.get(attr(blip, 'r:embed') ?? '') ?? scene.relations.get(attr(blip, 'r:link') ?? '')
  const bytes = relation && !relation.external ? scene.pack.bytes(relation.target) : null
  const src = bytes && pictureAddress(bytes)
  if (!src) lose(scene.lost, relation?.external ? 'webPictures' : 'pictures')
  return src
}

const DASHES: Record<string, number[]> = {
  ...{ dot: [1, 3], sysDot: [1, 1], dash: [4, 3], sysDash: [3, 1], lgDash: [8, 3] },
  ...{ dashDot: [4, 3, 1, 3], lgDashDot: [8, 3, 1, 3], sysDashDot: [3, 1, 1, 1], lgDashDotDot: [8, 3, 1, 3, 1, 3] },
}

function lineIn(scene: Scene, ln: Element | null, base: Line | null): Line | null {
  if (!ln) return base
  const fill = fillIn(scene, ln)
  if (fill === null) return null
  const color = fill?.kind === 'color' ? fill.color : fill?.kind === 'gradient' ? fill.stops[0].color : base?.color
  if (!color) return null
  const width = numberAttr(ln, 'w')
  const dash = kid(ln, 'prstDash') ? DASHES[attr(kid(ln, 'prstDash'), 'val') ?? ''] : base?.dash
  const head = (name: string) => !/^(?:none)?$/.test(attr(kid(ln, name), 'type') ?? '')
  return {
    color,
    width: width === null ? (base?.width ?? 1) : Math.max(0.5, emuToPx(width)),
    ...(dash ? { dash } : {}),
    ...(head('headEnd') ? { start: true } : {}),
    ...(head('tailEnd') ? { end: true } : {}),
  }
}

/** A filling or line of the theme, named by a number, in the colour given with it. */
function styled(scene: Scene, reference: Element | null): { scene: Scene; index: number } {
  return { scene: { ...scene, own: colorIn(scene, reference) ?? undefined }, index: numberAttr(reference, 'idx') ?? 0 }
}

function themeFill(scene: Scene, reference: Element | null): Fill | null {
  if (!reference) return null
  const { scene: own, index } = styled(scene, reference)
  const node = index > 1000 ? scene.theme.backgrounds[index - 1001] : scene.theme.fills[index - 1]
  if (!node) return null
  const holder = node.ownerDocument.createElementNS(null, 'holder')
  holder.append(node.cloneNode(true))
  return fillIn({ ...own, relations: scene.theme.relations }, holder) ?? null
}

function themeLine(scene: Scene, reference: Element | null): Line | null {
  if (!reference) return null
  const { scene: own, index } = styled(scene, reference)
  return index ? lineIn(own, scene.theme.lines[index - 1] ?? null, null) : null
}

/** Moves and stretches what is inside a group. */
type Move = {
  x: number
  y: number
  sx: number
  sy: number
  turn: number
  cx: number
  cy: number
  flipX: boolean
  flipY: boolean
}
const STILL: Move = { x: 0, y: 0, sx: 1, sy: 1, turn: 0, cx: 0, cy: 0, flipX: false, flipY: false }

type Place = Pick<SlideShape, 'x' | 'y' | 'w' | 'h' | 'turn' | 'flipX' | 'flipY'>

function placeOf(xfrm: Element | null): Place | null {
  const [off, ext] = [kid(xfrm, 'off'), kid(xfrm, 'ext')]
  if (!off || !ext) return null
  const read = (node: Element, name: string) => emuToPx(numberAttr(node, name) ?? 0)
  const on = (name: string) => /^(?:1|true)$/.test(attr(xfrm, name) ?? '')
  return {
    ...{ x: read(off, 'x'), y: read(off, 'y'), w: read(ext, 'cx'), h: read(ext, 'cy') },
    ...{ turn: (numberAttr(xfrm, 'rot') ?? 0) / 60_000, flipX: on('flipH'), flipY: on('flipV') },
  }
}

/** Through all the groups around it, from the inside out. */
function moved(place: Place, moves: Move[]): Place {
  return moves.reduceRight((at, move) => {
    // Standing on its side, a shape is stretched the other way.
    const aside = Math.abs(at.turn % 180) > 45 && Math.abs(at.turn % 180) < 135
    const w = at.w * (aside ? move.sy : move.sx)
    const h = at.h * (aside ? move.sx : move.sy)
    let cx = move.x + (at.x + at.w / 2) * move.sx
    let cy = move.y + (at.y + at.h / 2) * move.sy
    if (move.flipX) cx = move.cx * 2 - cx
    if (move.flipY) cy = move.cy * 2 - cy
    const angle = (move.turn * Math.PI) / 180
    const [dx, dy] = [cx - move.cx, cy - move.cy]
    cx = move.cx + dx * Math.cos(angle) - dy * Math.sin(angle)
    cy = move.cy + dx * Math.sin(angle) + dy * Math.cos(angle)
    const turn = move.flipX !== move.flipY ? -at.turn : at.turn
    return {
      ...{ x: cx - w / 2, y: cy - h / 2, w, h, turn: turn + move.turn },
      ...{ flipX: at.flipX !== move.flipX, flipY: at.flipY !== move.flipY },
    }
  }, place)
}

function groupMove(xfrm: Element | null): Move {
  const place = placeOf(xfrm)
  const [off, ext] = [kid(xfrm, 'chOff'), kid(xfrm, 'chExt')]
  if (!place || !off || !ext) return STILL
  const wide = emuToPx(numberAttr(ext, 'cx') ?? 0)
  const high = emuToPx(numberAttr(ext, 'cy') ?? 0)
  const [sx, sy] = [wide ? place.w / wide : 1, high ? place.h / high : 1]
  return {
    ...{ sx, sy, turn: place.turn, flipX: place.flipX, flipY: place.flipY },
    x: place.x - emuToPx(numberAttr(off, 'x') ?? 0) * sx,
    y: place.y - emuToPx(numberAttr(off, 'y') ?? 0) * sy,
    cx: place.x + place.w / 2,
    cy: place.y + place.h / 2,
  }
}

function outlineOf(scene: Scene, spPr: Element | null, w: number, h: number): Outline | null {
  const drawn = kid(spPr, 'custGeom')
  if (drawn) return drawnOutline(drawn, w, h)
  const preset = kid(spPr, 'prstGeom')
  if (!preset) return null
  const adjust = new Map<string, number>()
  for (const one of kids(kid(preset, 'avLst'), 'gd')) {
    adjust.set(attr(one, 'name') ?? '', Number((attr(one, 'fmla') ?? '').replace('val ', '')) || 0)
  }
  const made = presetOutline(attr(preset, 'prst') ?? 'rect', w, h, adjust)
  if (made) return made
  lose(scene.lost, 'shapes')
  return presetOutline('rect', w, h, adjust)
}

const PT_TO_PX = 96 / 72

/** Paragraph settings from the nearest place that has them to the furthest. */
class Styles {
  constructor(
    private readonly scene: Scene,
    private readonly lists: (Element | null)[],
    private readonly fontColor: string | null,
    private readonly fontFace: string | null,
  ) {}

  private levels(level: number, own: Element | null): Element[] {
    const name = `lvl${level + 1}pPr`
    return [own, ...this.lists.map((list) => kid(list, name))].filter((one): one is Element => !!one)
  }

  private find<T>(places: (Element | null)[], read: (el: Element) => T | null | undefined): T | undefined {
    for (const place of places) {
      const value = place ? read(place) : undefined
      if (value !== null && value !== undefined) return value
    }
    return undefined
  }

  run(rPr: Element | null, level: number, text: string): SlideRun {
    const { scene } = this
    const places = [rPr, ...this.levels(level, null).map((one) => kid(one, 'defRPr'))]
    const word = (name: string) => this.find(places, (el) => attr(el, name))
    const on = (name: string) => /^(?:1|true)$/.test(word(name) ?? '')
    const link = kid(rPr, 'hlinkClick')
    const href = link ? safeHref(scene.relations.get(attr(link, 'r:id') ?? '')?.target) : undefined
    const colour = (el: Element) => {
      const fill = fillIn(scene, el)
      return fill?.kind === 'color' ? fill.color : fill?.kind === 'gradient' ? fill.stops[0].color : undefined
    }
    const themeLink = scene.theme.colors.get(scene.map.get('hlink') ?? 'hlink')
    const color =
      (href && themeLink ? css(fromHex(themeLink)) : undefined) ??
      this.find([rPr], colour) ??
      this.fontColor ??
      this.find(places.slice(1), colour) ??
      css(fromHex(scene.theme.colors.get(scene.map.get('tx1') ?? 'dk1') ?? '000000'))
    const named =
      this.find([rPr], (el) => attr(kid(el, 'latin'), 'typeface')) ??
      this.fontFace ??
      this.find(places.slice(1), (el) => attr(kid(el, 'latin'), 'typeface'))
    const { major, minor } = scene.theme.fonts
    const font = named?.startsWith('+mj') ? major : named?.startsWith('+mn') || !named ? minor : named
    const raise = Number(word('baseline') ?? 0) || 0
    const spacing = (Number(word('spc') ?? 0) || 0) / 100
    const symbol = kid(rPr, 'sym') || /wingdings|symbol|webdings/i.test(font)
    return {
      text: symbol ? text.replace(/[\uf020-\uf0ff]/g, (ch) => SYMBOLS[ch.charCodeAt(0).toString(16)] ?? '•') : text,
      size: ((Number(word('sz') ?? 1800) || 1800) / 100) * PT_TO_PX,
      color,
      ...(font ? { font } : {}),
      ...(on('b') ? { bold: true } : {}),
      ...(on('i') ? { italic: true } : {}),
      ...(href || !/^(?:none)?$/.test(word('u') ?? '') ? { underline: true } : {}),
      ...(!/^(?:noStrike)?$/.test(word('strike') ?? '') ? { strike: true } : {}),
      ...(/^(?:all|small)$/.test(word('cap') ?? '') ? { caps: true } : {}),
      ...(raise ? { raise } : {}),
      ...(spacing ? { spacing: spacing * PT_TO_PX } : {}),
      ...(href ? { href } : {}),
    }
  }

  para(p: Element, counts: Map<number, { kind: string; at: number }>, number: number): SlidePara {
    const pPr = kid(p, 'pPr')
    const level = Math.min(8, numberAttr(pPr, 'lvl') ?? 0)
    const places = this.levels(level, pPr)
    const word = (name: string) => this.find(places, (el) => attr(el, name))
    const runs: SlideRun[] = []
    for (const child of kids(p)) {
      const rPr = kid(child, 'rPr')
      if (child.localName === 'r') runs.push(this.run(rPr, level, kid(child, 't')?.textContent ?? ''))
      else if (child.localName === 'br') runs.push(this.run(rPr, level, '\n'))
      else if (child.localName === 'fld') {
        const own = attr(child, 'type') === 'slidenum' ? String(number) : (kid(child, 't')?.textContent ?? '')
        runs.push(this.run(rPr, level, own))
      } else if (child.localName === 'm' || child.localName === 'AlternateContent') {
        // A formula gives its letters in a row.
        const inside = child.localName === 'm' ? [child] : (choices(child)[0] ?? [])
        const text = inside
          .flatMap((one) => descendants(one, 't'))
          .map((one) => one.textContent)
          .join('')
        if (text) runs.push({ ...this.run(null, level, text), italic: true })
      }
    }
    const empty = !runs.some((run) => run.text.trim())
    if (empty && !runs.length) runs.push(this.run(kid(p, 'endParaRPr'), level, '\u200b'))
    const size = Math.max(...runs.map((run) => run.size))
    const gap = (name: string) => {
      const found = this.find(places, (el) => kid(el, name))
      const points = numberAttr(kid(found ?? null, 'spcPts'), 'val')
      if (points !== null) return (points / 100) * PT_TO_PX
      return (parsePercent(attr(kid(found ?? null, 'spcPct'), 'val')) ?? 0) * size * 1.2
    }
    const lineNode = this.find(places, (el) => kid(el, 'lnSpc')) ?? null
    const points = numberAttr(kid(lineNode, 'spcPts'), 'val')
    const align = word('algn')
    const rtl = /^(?:1|true)$/.test(word('rtl') ?? '')
    const para: SlidePara = {
      ...{ runs, rtl, level },
      align:
        align === 'ctr'
          ? 'center'
          : align === 'r'
            ? 'right'
            : align === 'just' || align === 'dist'
              ? 'justify'
              : rtl && !align
                ? 'right'
                : 'left',
      margin: emuToPx(Number(word('marL') ?? 0) || 0),
      indent: emuToPx(Number(word('indent') ?? 0) || 0),
      before: gap('spcBef'),
      after: gap('spcAft'),
      line:
        points === null
          ? { share: parsePercent(attr(kid(lineNode, 'spcPct'), 'val')) ?? 1 }
          : { px: (points / 100) * PT_TO_PX },
    }
    const kind = this.find(places, (el) => kids(el).find((one) => /^bu(?:None|Char|AutoNum|Blip)$/.test(one.localName)))
    if (empty || !kind || kind.localName === 'buNone') {
      if (!empty) for (const key of [...counts.keys()]) if (key >= level) counts.delete(key)
      return para
    }
    const first = runs.find((run) => run.text.trim())!
    let text = attr(kind, 'char') ?? '•'
    let font = this.find(places, (el) => attr(kid(el, 'buFont'), 'typeface'))
    if (kind.localName === 'buAutoNum') {
      const type = attr(kind, 'type') ?? 'arabicPeriod'
      const last = counts.get(level)
      const count = last?.kind === type ? last.at + 1 : (numberAttr(kind, 'startAt') ?? 1)
      counts.set(level, { kind: type, at: count })
      const format = /^alphaLc/.test(type)
        ? 'lowerLetter'
        : /^alphaUc/.test(type)
          ? 'upperLetter'
          : /^romanLc/.test(type)
            ? 'lowerRoman'
            : /^romanUc/.test(type)
              ? 'upperRoman'
              : 'decimal'
      text = listNumber(count, format)
      if (/ParenBoth$/.test(type)) text = `(${text})`
      else if (/ParenR$/.test(type)) text += ')'
      else if (/Period$/.test(type)) text += '.'
      font = undefined
    } else if (/wingdings|symbol|webdings/i.test(font ?? '')) {
      const code = text.charCodeAt(0)
      text = SYMBOLS[(code < 0x100 ? 0xf000 + code : code).toString(16)] ?? '•'
      font = undefined
    }
    for (const key of [...counts.keys()]) if (key > level) counts.delete(key)
    const colour = this.find(places, (el) => colorIn(this.scene, kid(el, 'buClr')))
    const share = parsePercent(this.find(places, (el) => attr(kid(el, 'buSzPct'), 'val')) ?? null) ?? 1
    para.bullet = {
      text,
      color: colour ? css(colour) : first.color,
      size: first.size * share,
      ...(font && !font.startsWith('+') ? { font } : {}),
    }
    return para
  }
}

/** "90000" and "90%" are both ninety hundredths. */
function parsePercent(value: string | null): number | null {
  if (value === null) return null
  const number = parseFloat(value)
  return Number.isFinite(number) ? number / (value.includes('%') ? 100 : 100_000) : null
}

type Holder = { sp: Element; type: string; idx: string }

const phOf = (sp: Element) =>
  descendants(kid(sp, 'nvSpPr') ?? kid(sp, 'nvPicPr') ?? kid(sp, 'nvGraphicFramePr'), 'ph')[0] ?? null

const placeholders = (tree: Element | null): Holder[] =>
  descendants(tree, 'sp', 'pic').flatMap((sp) => {
    const ph = phOf(sp)
    return ph ? [{ sp, type: attr(ph, 'type') ?? 'obj', idx: attr(ph, 'idx') ?? '0' }] : []
  })

const KINDS: Record<string, string> = { ctrTitle: 'title', subTitle: 'body', obj: 'body', title: 'title', body: 'body' }
const kindOf = (type: string) => KINDS[type] ?? type

/** The box of the layout or master that a box on the slide fills in. */
function matching(list: Holder[], type: string, idx: string, byNumber: boolean): Element | null {
  const found =
    (byNumber && idx !== '0' ? list.find((one) => one.idx === idx) : undefined) ??
    list.find((one) => one.type === type) ??
    list.find((one) => kindOf(one.type) === kindOf(type))
  return found?.sp ?? null
}

const CHARTS: Record<string, ChartKind> = {
  ...{ barChart: 'groupedBar', bar3DChart: 'groupedBar', lineChart: 'line', line3DChart: 'line', areaChart: 'area' },
  ...{ area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'donut' },
  scatterChart: 'line',
}

/** A chart drawn anew from the numbers saved with it, as a picture. Null for a kind that cannot be drawn. */
export function chartPicture(root: Element | null, w: number, h: number): string | null {
  const plot = kid(root, 'chart', 'plotArea')
  const drawn = kids(plot).filter((one) => CHARTS[one.localName])
  if (!drawn.length) return null
  const points = (holder: Element | null): string[] => {
    const cache = descendants(holder, 'strCache', 'numCache', 'strLit', 'numLit')[0] ?? null
    const out: string[] = []
    for (const pt of kids(cache, 'pt')) out[numberAttr(pt, 'idx') ?? out.length] = kid(pt, 'v')?.textContent ?? ''
    return Array.from(out, (value) => value ?? '')
  }
  const series = drawn.flatMap((one) => kids(one, 'ser'))
  const values = series.map((one) => points(kid(one, 'val') ?? kid(one, 'yVal')))
  const labels = series.map((one) => points(kid(one, 'cat') ?? kid(one, 'xVal'))).find((one) => one.length) ?? []
  const count = Math.max(0, ...values.map((one) => one.length))
  if (!count) return null
  const names = series.map((one, i) => points(kid(one, 'tx'))[0] || `${i + 1}`)
  const table = {
    headers: ['', ...names],
    rows: Array.from({ length: count }, (_, i) => [labels[i] || `${i + 1}`, ...values.map((one) => one[i] ?? '')]),
  }
  const title = descendants(kid(root, 'chart', 'title'), 't')
    .map((one) => one.textContent)
    .join('')
  const kind = CHARTS[drawn[0].localName]
  // Drawn small and then enlarged, so that its letters can be read on a slide.
  const width = Math.max(320, Math.min(720, w))
  const svg = chartSvg(table, {
    ...{ kind, labelColumn: 0, valueColumns: names.map((_, i) => i + 1), title, width },
    ...{
      height: Math.max(180, (width * h) / Math.max(1, w)),
      showGrid: true,
      showLegend: names.length > 1,
      showValues: false,
    },
  })
  return pictureAddress(new TextEncoder().encode(svg))
}

type Source = {
  tree: Element | null
  layout: Holder[]
  master: Holder[]
  /** The list styles of the master, by the kind of box. */
  text: { title: Element | null; body: Element | null; other: Element | null }
  standard: Element | null
  tables: Map<string, Element>
  number: number
  /** Boxes to fill in show only where a slide has filled them. */
  behind: boolean
}

function insetOf(places: (Element | null)[]): SlideText['inset'] {
  const side = (name: string, standard: number) => {
    for (const one of places) {
      const value = numberAttr(one, name)
      if (value !== null) return emuToPx(value)
    }
    return standard
  }
  return { left: side('lIns', 9.6), top: side('tIns', 4.8), right: side('rIns', 9.6), bottom: side('bIns', 4.8) }
}

const anchorOf = (value: string | null | undefined): SlideText['anchor'] =>
  value === 'ctr' ? 'middle' : value === 'b' ? 'bottom' : 'top'

function readShapes(scene: Scene, source: Source, nodes: Element[], moves: Move[], group: Fill | null): SlideShape[] {
  return nodes.flatMap((node): SlideShape[] => {
    switch (node.localName) {
      case 'sp':
      case 'cxnSp':
        return readShape(scene, source, node, moves, group)
      case 'pic':
        return readPicture(scene, source, node, moves)
      case 'graphicFrame':
        return readFrame(scene, source, node, moves)
      case 'grpSp': {
        const own = kid(node, 'grpSpPr')
        const fill = fillIn(scene, own, group)
        return readShapes(
          scene,
          source,
          kids(node),
          [...moves, groupMove(kid(own, 'xfrm'))],
          fill === undefined ? group : fill,
        )
      }
      case 'AlternateContent': {
        for (const option of choices(node)) {
          // Only what can really be shown counts. The newest kinds are pictures of themselves in the stand-in.
          const known = option.some((one) => /^(?:sp|cxnSp|pic|grpSp|graphicFrame)$/.test(one.localName))
          if (!known) continue
          const before = { ...scene.lost }
          const made = readShapes(scene, source, option, moves, group)
          if (made.length) return made
          for (const key of Object.keys(scene.lost) as (keyof Lost)[]) delete scene.lost[key]
          Object.assign(scene.lost, before)
        }
        lose(scene.lost, 'drawings')
        return []
      }
      default:
        return []
    }
  })
}

const isHidden = (node: Element) =>
  descendants(node, 'cNvPr')
    .slice(0, 1)
    .some((one) => attr(one, 'hidden') === '1')

function readShape(scene: Scene, source: Source, node: Element, moves: Move[], group: Fill | null): SlideShape[] {
  if (isHidden(node)) return []
  const ph = node.localName === 'sp' ? phOf(node) : null
  if (ph && source.behind) return []
  const type = attr(ph, 'type') ?? 'obj'
  const layout = ph ? matching(source.layout, type, attr(ph, 'idx') ?? '0', true) : null
  const master = ph ? matching(source.master, attr(phOf(layout ?? node), 'type') ?? type, '0', false) : null
  const chain = [node, layout, master]
  const props = chain.map((one) => kid(one, 'spPr'))
  const place = props.map((one) => placeOf(kid(one, 'xfrm'))).find((one) => one)
  if (!place) return []
  const at = moved(place, moves)
  const style = kid(node, 'style')
  const first = <T>(read: (el: Element) => T | undefined): T | undefined => {
    for (const one of props) {
      const value = one ? read(one) : undefined
      if (value !== undefined) return value
    }
    return undefined
  }
  const geometry = props.find((one) => kid(one, 'prstGeom') || kid(one, 'custGeom')) ?? null
  const fill = first((el) => fillIn(scene, el, group)) ?? null
  const says = first((el) => (fillIn(scene, el, group) === undefined ? undefined : true))
  const lines = [...props].reverse().map((one) => kid(one, 'ln'))
  const line = lines.reduce<Line | null>((base, ln) => lineIn(scene, ln, base), themeLine(scene, kid(style, 'lnRef')))
  const shape: SlideShape = {
    ...at,
    outline: outlineOf(scene, geometry, at.w, at.h) ?? presetOutline('rect', at.w, at.h, new Map()),
    fill: says ? fill : themeFill(scene, kid(style, 'fillRef')),
    line,
    role: !ph
      ? 'other'
      : kindOf(type) === 'title'
        ? 'title'
        : type === 'subTitle'
          ? 'subtitle'
          : /^(?:dt|ftr|sldNum)$/.test(type)
            ? 'other'
            : 'body',
    ...(source.behind || /^(?:dt|ftr|sldNum)$/.test(type) ? { behind: true } : {}),
  }
  const body = kid(node, 'txBody')
  if (body) {
    const text = readText(scene, source, node, chain, body, ph ? kindOf(type) : 'other')
    if (text.paras.some((para) => para.runs.some((run) => run.text.replace(/\u200b/g, '').trim()))) shape.text = text
    // SmartArt says apart where its words stand.
    const own = placeOf(kid(node, 'txXfrm'))
    if (own && shape.text && shape.outline) {
      const words = moved(own, moves)
      shape.outline = { ...shape.outline, text: { x: words.x - at.x, y: words.y - at.y, w: words.w, h: words.h } }
    }
  }
  // An empty box to fill in shows nothing, except when it is painted.
  return shape.fill || shape.line || shape.text ? [shape] : []
}

function readText(
  scene: Scene,
  source: Source,
  node: Element,
  chain: (Element | null)[],
  body: Element,
  kind: string,
): SlideText {
  const holders = chain.map((one) => kid(one, 'txBody'))
  const boxes = holders.map((one) => kid(one, 'bodyPr'))
  const say = (name: string) => boxes.map((one) => attr(one, name)).find((one) => one !== null && one !== undefined)
  const master = kind === 'title' ? source.text.title : kind === 'body' ? source.text.body : source.text.other
  const reference = kid(node, 'style', 'fontRef')
  const face = attr(reference, 'idx')
  const color = colorIn(scene, reference)
  const styles = new Styles(
    scene,
    [...holders.map((one) => kid(one, 'lstStyle')), master, source.standard],
    color ? css(color) : null,
    face === 'major' ? '+mj-lt' : face === 'minor' ? '+mn-lt' : null,
  )
  const counts = new Map<number, { kind: string; at: number }>()
  const fit = boxes.map((one) => kids(one).find((el) => /Autofit$/i.test(el.localName))).find((one) => one)
  const vert = say('vert')
  return {
    paras: kids(body, 'p').map((p) => styles.para(p, counts, source.number)),
    inset: insetOf(boxes),
    anchor: anchorOf(say('anchor')),
    wrap: say('wrap') !== 'none',
    shrink: fit?.localName === 'normAutofit',
    scale: (fit?.localName === 'normAutofit' && parsePercent(attr(fit, 'fontScale'))) || 1,
    ...(vert === 'vert' || vert === 'eaVert'
      ? { upright: 'down' as const }
      : vert === 'vert270'
        ? { upright: 'up' as const }
        : {}),
  }
}

function readPicture(scene: Scene, source: Source, node: Element, moves: Move[]): SlideShape[] {
  if (isHidden(node)) return []
  const ph = phOf(node)
  const layout = ph ? matching(source.layout, attr(ph, 'type') ?? 'pic', attr(ph, 'idx') ?? '0', true) : null
  const props = [kid(node, 'spPr'), kid(layout, 'spPr')]
  const place = props.map((one) => placeOf(kid(one, 'xfrm'))).find((one) => one)
  if (!place) return []
  if (descendants(kid(node, 'nvPicPr'), 'videoFile', 'audioFile', 'wavAudioFile').length) lose(scene.lost, 'media')
  const at = moved(place, moves)
  const fill = kid(node, 'blipFill')
  const blip = kid(fill, 'blip')
  const alt = attr(descendants(node, 'cNvPr')[0] ?? null, 'descr') ?? ''
  const src = blipAddress(scene, blip)
  const line = lineIn(scene, kid(props[0], 'ln'), null)
  const preset = attr(kid(props[0], 'prstGeom'), 'prst')
  const shaped = kid(props[0], 'custGeom') || (preset && preset !== 'rect')
  if (!src) return [missing(at, alt)]
  const rect = kid(fill, 'srcRect')
  const cut = (name: string) => parsePercent(attr(rect, name)) ?? 0
  return [
    {
      ...at,
      outline: shaped || line ? outlineOf(scene, props[0], at.w, at.h) : null,
      ...{ fill: null, line, role: 'other' },
      picture: {
        ...{ src, alt },
        cut: rect ? { left: cut('l'), top: cut('t'), right: cut('r'), bottom: cut('b') } : NO_CUT,
        opacity: parsePercent(attr(kid(blip, 'alphaModFix'), 'amt')) ?? 1,
      },
      ...(source.behind ? { behind: true } : {}),
    },
  ]
}

/** An empty frame where something cannot be shown, so that nobody takes the slide for complete. */
function missing(place: Place, name: string): SlideShape {
  const text: SlideText = {
    paras: name
      ? [
          {
            runs: [{ text: name, size: 14, color: 'rgb(90, 90, 90)' }],
            align: 'center',
            rtl: false,
            level: 0,
            margin: 0,
            indent: 0,
            before: 0,
            after: 0,
            line: { share: 1 },
          },
        ]
      : [],
    ...{ inset: { left: 6, top: 6, right: 6, bottom: 6 }, anchor: 'middle', wrap: true, shrink: true, scale: 1 },
  }
  return {
    ...plainShape(0, 0, 0, 0),
    ...place,
    outline: presetOutline('rect', place.w, place.h, new Map()),
    fill: { kind: 'color', color: 'rgba(128, 128, 128, 0.12)' },
    line: { color: 'rgb(150, 150, 150)', width: 1, dash: [4, 3] },
    role: 'other',
    text,
  }
}

function readFrame(scene: Scene, source: Source, node: Element, moves: Move[]): SlideShape[] {
  if (isHidden(node)) return []
  const ph = phOf(node)
  const layout = ph ? matching(source.layout, attr(ph, 'type') ?? 'obj', attr(ph, 'idx') ?? '0', true) : null
  const place = placeOf(kid(node, 'xfrm')) ?? placeOf(kid(layout, 'spPr', 'xfrm'))
  if (!place) return []
  const at = moved(place, moves)
  const data = kid(node, 'graphic', 'graphicData')
  const extra = source.behind ? { behind: true } : {}
  const table = kid(data, 'tbl')
  if (table)
    return [{ ...plainShape(0, 0, 0, 0), ...at, table: readTable(scene, source, table), role: 'other', ...extra }]

  const name = attr(descendants(node, 'cNvPr')[0] ?? null, 'descr') ?? ''
  const chart = kid(data, 'chart')
  if (chart) {
    const relation = scene.relations.get(attr(chart, 'r:id') ?? '')
    const src = relation && chartPicture(scene.pack.xml(relation.target), at.w, at.h)
    lose(scene.lost, src ? 'chartsRedrawn' : 'charts')
    if (!src) return [missing(at, name)]
    return [
      {
        ...plainShape(0, 0, 0, 0),
        ...at,
        picture: { src, alt: name, cut: NO_CUT, opacity: 1 },
        role: 'other',
        ...extra,
      },
    ]
  }

  if (kid(data, 'relIds')) {
    // SmartArt keeps a finished drawing of itself in a part of its own.
    const model = scene.relations.get(attr(kid(data, 'relIds'), 'r:dm') ?? '')
    const own = attr(descendants(model ? scene.pack.xml(model.target) : null, 'dataModelExt')[0] ?? null, 'relId')
    const relation =
      scene.relations.get(own ?? '') ?? [...scene.relations.values()].find((one) => one.type === 'diagramDrawing')
    const tree = relation ? kid(scene.pack.xml(relation.target), 'spTree') : null
    if (relation && tree) {
      const inside = { ...scene, relations: scene.pack.relations(relation.target) }
      const move: Move = { ...STILL, x: at.x, y: at.y, cx: at.x + at.w / 2, cy: at.y + at.h / 2 }
      const shapes = readShapes(inside, source, kids(tree), [move], null)
      if (shapes.length) return shapes
    }
    lose(scene.lost, 'diagrams')
    return [missing(at, name)]
  }

  // A sheet or a document put into the slide comes with a picture of itself.
  const picture = descendants(data, 'pic')[0]
  if (picture) return readPicture(scene, source, picture, kid(picture, 'spPr', 'xfrm') ? moves : [])
  lose(scene.lost, 'drawings')
  return [missing(at, name)]
}

const SIDES = { lnL: 'left', lnR: 'right', lnT: 'top', lnB: 'bottom' } as const

function readTable(scene: Scene, source: Source, table: Element): SlideShape['table'] {
  const props = kid(table, 'tblPr')
  const on = (name: string) => /^(?:1|true)$/.test(attr(props, name) ?? '')
  const id = kid(props, 'tableStyleId')?.textContent?.trim() ?? ''
  const style = source.tables.get(id) ?? null
  const rows = kids(table, 'tr')
  const last = rows.length - 1
  // A style that comes with PowerPoint is only named in the file, so its usual colours stand in.
  const usual =
    !style && !!id && id !== '{2D5ABB26-0587-4C30-8999-92F81FD0307C}' && id !== '{5940675A-B579-460E-94D1-54222C63F5DA}'
  const accent = css(fromHex(scene.theme.colors.get('accent1') ?? '4472C4'))
  const pale = (share: number) => accent.replace('rgb(', 'rgba(').replace(')', `, ${share})`)

  return {
    columns: kids(kid(table, 'tblGrid'), 'gridCol').map((one) => emuToPx(numberAttr(one, 'w') ?? 0)),
    rows: rows.map((tr, r) => ({
      height: emuToPx(numberAttr(tr, 'h') ?? 0),
      cells: kids(tr, 'tc').map((tc, c, list): SlideCell => {
        const parts = [
          ...(on('firstRow') && r === 0 ? ['firstRow'] : []),
          ...(on('lastRow') && r === last ? ['lastRow'] : []),
          ...(on('firstCol') && c === 0 ? ['firstCol'] : []),
          ...(on('lastCol') && c === list.length - 1 ? ['lastCol'] : []),
          ...(on('bandRow') && (r - (on('firstRow') ? 1 : 0)) % 2 === 0 && !(on('firstRow') && r === 0)
            ? ['band1H']
            : []),
          ...(on('bandCol') && (c - (on('firstCol') ? 1 : 0)) % 2 === 0 ? ['band1V'] : []),
          'wholeTbl',
        ]
        const looks = parts.map((part) => kid(style, part))
        const tcPr = kid(tc, 'tcPr')
        const head = usual && parts[0] === 'firstRow'
        const named = looks.map((look) => {
          const holder = kid(look, 'tcStyle', 'fill')
          return holder
            ? fillIn(scene, holder)
            : kid(look, 'tcStyle', 'fillRef')
              ? themeFill(scene, kid(look, 'tcStyle', 'fillRef'))
              : undefined
        })
        const own = fillIn(scene, tcPr)
        const styledFill = named.find((one) => one !== undefined)
        const usualFill: Fill | undefined = usual
          ? { kind: 'color', color: head ? accent : pale(parts.includes('band1H') ? 0.35 : 0.15) }
          : undefined

        const words = looks.map((look) => kid(look, 'tcTxStyle')).filter((one): one is Element => !!one)
        const colour = words.map((one) => colorIn(scene, one) ?? colorIn(scene, kid(one, 'fontRef'))).find((one) => one)
        const bold = head || words.some((one) => attr(one, 'b') === 'on')
        const styles = new Styles(
          scene,
          [source.text.other, source.standard],
          head ? 'rgb(255, 255, 255)' : colour ? css(colour) : null,
          null,
        )
        const counts = new Map<number, { kind: string; at: number }>()
        const paras = kids(kid(tc, 'txBody'), 'p').map((p) => styles.para(p, counts, source.number))
        if (bold) for (const para of paras) for (const run of para.runs) run.bold = true

        const borders: SlideCell['borders'] = {}
        for (const [tag, side] of Object.entries(SIDES) as [keyof typeof SIDES, 'left'][]) {
          const ln = kid(tcPr, tag)
          if (ln) {
            const line = lineIn(scene, ln, null)
            if (line) borders[side] = line
            continue
          }
          const edge =
            side === ('top' as string)
              ? r === 0
              : side === ('bottom' as string)
                ? r === last
                : side === 'left'
                  ? c === 0
                  : c === list.length - 1
          const inner = /top|bottom/.test(side) ? 'insideH' : 'insideV'
          for (const look of looks) {
            const tcBdr = kid(look, 'tcStyle', 'tcBdr')
            const found = kid(tcBdr, side) ?? (edge ? null : kid(tcBdr, inner))
            const line = found && (lineIn(scene, kid(found, 'ln'), null) ?? themeLine(scene, kid(found, 'lnRef')))
            if (line) borders[side] = line
            if (found) break
          }
          if (usual && !borders[side]) borders[side] = { color: 'rgb(255, 255, 255)', width: 1.3 }
        }
        const inset = (name: string, standard: number) => {
          const value = numberAttr(tcPr, name)
          return value === null ? standard : emuToPx(value)
        }
        return {
          paras,
          fill: own !== undefined ? own : (styledFill ?? usualFill ?? null),
          inset: {
            left: inset('marL', 9.6),
            top: inset('marT', 4.8),
            right: inset('marR', 9.6),
            bottom: inset('marB', 4.8),
          },
          anchor: anchorOf(attr(tcPr, 'anchor')),
          borders,
          across: numberAttr(tc, 'gridSpan') ?? 1,
          down: numberAttr(tc, 'rowSpan') ?? 1,
          covered: ['hMerge', 'vMerge'].some((name) => /^(?:1|true)$/.test(attr(tc, name) ?? '')),
        }
      }),
    })),
  }
}

export async function readPptx(bytes: Uint8Array): Promise<{ deck: SlideDeck; lost: Lost }> {
  const pack = await OfficePackage.open(bytes)
  const main =
    [...pack.relations('').values()].find((one) => one.type === 'officeDocument')?.target ?? 'ppt/presentation.xml'
  const show = pack.xml(main)
  if (!show || show.localName !== 'presentation') {
    throw new OfficeError(
      'This presentation is damaged and could not be read. Open it in PowerPoint and save it again.',
      'यह प्रेज़ेंटेशन ख़राब है और पढ़ी नहीं जा सकी। इसे PowerPoint में खोलकर फिर से सेव करें।',
    )
  }
  const lost: Lost = {}
  const links = pack.relations(main)
  const size = kid(show, 'sldSz')
  const tables = new Map<string, Element>()
  const styles = [...links.values()].find((one) => one.type === 'tableStyles')
  for (const one of kids(styles ? pack.xml(styles.target) : null, 'tblStyle'))
    tables.set(attr(one, 'styleId') ?? '', one)

  const themes = new Map<string, Theme>()
  const themeAt = (path: string) => {
    const known = themes.get(path)
    if (known) return known
    const made = readTheme(pack.xml(path), pack.relations(path))
    themes.set(path, made)
    return made
  }
  const linked = (from: Map<string, Relation>, type: string) =>
    [...from.values()].find((one) => one.type === type)?.target ?? ''

  const slides: Slide[] = []
  let number = (numberAttr(show, 'firstSlideNum') ?? 1) - 1
  for (const entry of kids(kid(show, 'sldIdLst'), 'sldId')) {
    const path = links.get(attr(entry, 'r:id') ?? '')?.target
    const slide = path ? pack.xml(path) : null
    if (!path || !slide) continue
    number += 1
    if (/^(?:0|false)$/.test(attr(slide, 'show') ?? '')) {
      lose(lost, 'hiddenSlides')
      continue
    }
    const relations = pack.relations(path)
    const layoutPath = linked(relations, 'slideLayout')
    const layout = pack.xml(layoutPath)
    const layoutLinks = pack.relations(layoutPath)
    const masterPath = linked(layoutLinks, 'slideMaster')
    const master = pack.xml(masterPath)
    const masterLinks = pack.relations(masterPath)
    const themePath = linked(masterLinks, 'theme')
    const theme = themePath ? themeAt(themePath) : EMPTY_THEME

    const map = new Map<string, string>()
    const readMap = (one: Element | null) => {
      for (const { name, value } of one?.attributes ?? []) map.set(name, value)
    }
    readMap(kid(master, 'clrMap'))
    readMap(kid(layout, 'clrMapOvr', 'overrideClrMapping'))
    readMap(kid(slide, 'clrMapOvr', 'overrideClrMapping'))

    const scene = { pack, lost, theme, map }
    const levels = [
      { root: slide, relations },
      { root: layout, relations: layoutLinks },
      { root: master, relations: masterLinks },
    ]
    let background: Fill | null = null
    for (const level of levels) {
      const bg = kid(level.root, 'cSld', 'bg')
      if (!bg) continue
      const own = { ...scene, relations: level.relations }
      background = fillIn(own, kid(bg, 'bgPr')) ?? themeFill(own, kid(bg, 'bgRef')) ?? null
      const reference = kid(bg, 'bgRef')
      if (!background && reference) {
        const color = colorIn(own, reference)
        if (color) background = { kind: 'color', color: css(color) }
      }
      break
    }

    const text = kid(master, 'txStyles')
    const source: Source = {
      tree: kid(slide, 'cSld', 'spTree'),
      layout: placeholders(kid(layout, 'cSld', 'spTree')),
      master: placeholders(kid(master, 'cSld', 'spTree')),
      text: { title: kid(text, 'titleStyle'), body: kid(text, 'bodyStyle'), other: kid(text, 'otherStyle') },
      standard: kid(show, 'defaultTextStyle'),
      ...{ tables, number, behind: false },
    }
    const shows = (root: Element | null) => !/^(?:0|false)$/.test(attr(root, 'showMasterSp') ?? '')
    const behind = [
      ...(shows(slide) && shows(layout) ? [levels[2]] : []),
      ...(shows(slide) ? [levels[1]] : []),
    ].flatMap((level) => {
      const nodes = kids(kid(level.root, 'cSld', 'spTree'))
      // What a design has lost would be counted again for every slide, so it is not counted.
      return readShapes(
        { ...scene, lost: {}, relations: level.relations },
        { ...source, behind: true },
        nodes,
        [],
        null,
      )
    })
    slides.push({
      background,
      shapes: [...behind, ...readShapes({ ...scene, relations }, source, kids(source.tree), [], null)],
    })

    const notes = linked(relations, 'notesSlide')
    const words = placeholders(kid(notes ? pack.xml(notes) : null, 'cSld', 'spTree')).filter(
      (one) => one.type === 'body',
    )
    if (words.some(({ sp }) => descendants(sp, 't').some((one) => one.textContent?.trim()))) lose(lost, 'notes')
    if ([...relations.values()].some((one) => one.type === 'comments')) lose(lost, 'comments')
  }
  return {
    deck: {
      width: emuToPx(numberAttr(size, 'cx') ?? 9_144_000),
      height: emuToPx(numberAttr(size, 'cy') ?? 6_858_000),
      slides,
    },
    lost,
  }
}
