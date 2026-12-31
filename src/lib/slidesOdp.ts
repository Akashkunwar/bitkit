/** Reading a LibreOffice presentation (.odp) into slides. */
import { safeHref } from './docBlocks'
import { pictureAddress } from './docPicture'
import { listNumber } from './listNumber'
import { odfLength, odfPicture, OdfStyles, openOdf } from './odf'
import { attr, descendants, kid, kids, lose, numberAttr, OfficeError, type Lost, type OfficePackage } from './officeXml'
import { presetOutline, type Outline } from './slideShapes'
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

/** What LibreOffice calls its shapes, where PowerPoint has another name for the same. */
const SHAPES: Record<string, string> = {
  ...{ rectangle: 'rect', 'round-rectangle': 'roundRect', ellipse: 'ellipse', circle: 'ellipse', diamond: 'diamond' },
  ...{ 'isosceles-triangle': 'triangle', 'right-triangle': 'rtTriangle', parallelogram: 'parallelogram' },
  ...{ trapezoid: 'trapezoid', pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', cross: 'plus' },
  ...{ ring: 'donut', can: 'can', cube: 'cube', heart: 'heart', sun: 'sun', moon: 'moon', cloud: 'cloud' },
  ...{
    smiley: 'ellipse',
    lightning: 'lightningBolt',
    star5: 'star5',
    star4: 'star4',
    star8: 'star8',
    star24: 'star24',
  },
  ...{
    star6: 'star6',
    star12: 'star12',
    bang: 'irregularSeal1',
    'right-arrow': 'rightArrow',
    'left-arrow': 'leftArrow',
  },
  ...{ 'up-arrow': 'upArrow', 'down-arrow': 'downArrow', 'left-right-arrow': 'leftRightArrow', frame: 'frame' },
  ...{ 'up-down-arrow': 'upDownArrow', chevron: 'chevron', 'pentagon-right': 'homePlate', paper: 'foldedCorner' },
  ...{ 'notched-right-arrow': 'notchedRightArrow', 'rectangular-callout': 'wedgeRectCallout' },
  ...{ 'round-rectangular-callout': 'wedgeRoundRectCallout', 'round-callout': 'wedgeEllipseCallout' },
  ...{ 'cloud-callout': 'cloudCallout', 'left-bracket': 'leftBracket', 'right-bracket': 'rightBracket' },
  ...{ 'left-brace': 'leftBrace', 'right-brace': 'rightBrace', 'block-arc': 'blockArc', forbidden: 'noSmoking' },
  ...{ 'flowchart-process': 'rect', 'flowchart-decision': 'diamond', 'flowchart-data': 'flowChartInputOutput' },
  ...{ 'flowchart-terminator': 'flowChartTerminator', 'flowchart-document': 'flowChartDocument' },
  ...{ 'flowchart-connector': 'ellipse', 'flowchart-preparation': 'flowChartPreparation' },
  ...{ 'flowchart-predefined-process': 'flowChartPredefinedProcess', 'flowchart-alternate-process': 'roundRect' },
}

type Show = {
  pack: OfficePackage
  design: Element | null
  styles: OdfStyles
  lost: Lost
  number: number
}

const color = (value: string | null): string | null => (value && /^#[0-9a-f]{6}$/i.test(value) ? value : null)
const percent = (value: string | null): number | null => (value?.endsWith('%') ? parseFloat(value) / 100 : null)

function withAlpha(hex: string, opacity: number | null): string {
  if (opacity === null || opacity >= 0.999) return hex
  return (
    hex +
    Math.round(Math.max(0, opacity) * 255)
      .toString(16)
      .padStart(2, '0')
  )
}

/** Shapes are styled as `graphic`, the boxes of a layout as `presentation`. */
type Look = (group: string, property: string) => string | null

function lookOf(show: Show, node: Element): Look {
  const names = [
    ['presentation', attr(node, 'presentation:style-name')],
    ['graphic', attr(node, 'draw:style-name')],
  ] as const
  return (group, property) => {
    for (const [family, name] of names) {
      const value = name && show.styles.value(family, name, group, property)
      if (value) return value
    }
    return null
  }
}

function fillOf(show: Show, look: Look, group = 'graphic-properties'): Fill | null {
  const kind = look(group, 'draw:fill')
  const opacity = percent(look(group, 'draw:opacity'))
  if (kind === 'solid') {
    const solid = color(look(group, 'draw:fill-color'))
    return solid ? { kind: 'color', color: withAlpha(solid, opacity) } : null
  }
  const named = (tag: string, name: string | null) =>
    name ? descendants(show.design, tag).find((one) => attr(one, 'draw:name') === name) : null
  if (kind === 'gradient') {
    const gradient = named('gradient', look(group, 'draw:fill-gradient-name'))
    const [from, to] = [
      color(attr(gradient ?? null, 'draw:start-color')),
      color(attr(gradient ?? null, 'draw:end-color')),
    ]
    if (!from || !to) return null
    const style = attr(gradient ?? null, 'draw:style')
    const turn = parseFloat(attr(gradient ?? null, 'draw:angle') ?? '0') || 0
    const angle = /deg$/.test(attr(gradient ?? null, 'draw:angle') ?? '') ? turn : turn / 10
    if (style === 'axial')
      return {
        kind: 'gradient',
        angle: 90 - angle,
        stops: [
          { at: 0, color: to },
          { at: 0.5, color: from },
          { at: 1, color: to },
        ],
      }
    if (style === 'linear')
      return {
        kind: 'gradient',
        angle: 90 - angle,
        stops: [
          { at: 0, color: from },
          { at: 1, color: to },
        ],
      }
    return {
      kind: 'gradient',
      angle: null,
      stops: [
        { at: 0, color: to },
        { at: 1, color: from },
      ],
    }
  }
  if (kind === 'bitmap') {
    const image = named('fill-image', look(group, 'draw:fill-image-name'))
    const bytes = image && odfPicture(show.pack, image)
    const src = bytes && pictureAddress(bytes)
    return src ? { kind: 'picture', src } : null
  }
  return null
}

function lineOf(look: Look): Line | null {
  const kind = look('graphic-properties', 'draw:stroke')
  if (!kind || kind === 'none') return null
  const stroke = color(look('graphic-properties', 'svg:stroke-color')) ?? '#000000'
  return {
    color: withAlpha(stroke, percent(look('graphic-properties', 'svg:stroke-opacity'))),
    width: Math.max(0.75, odfLength(look('graphic-properties', 'svg:stroke-width')) ?? 0),
    ...(kind === 'dash' ? { dash: [4, 3] } : {}),
    ...(look('graphic-properties', 'draw:marker-start') ? { start: true } : {}),
    ...(look('graphic-properties', 'draw:marker-end') ? { end: true } : {}),
  }
}

type TextLook = Omit<SlideRun, 'text' | 'href'>

/** Reads the letters' look from the nearest style that says something. */
function textLook(read: (property: string) => string | null, base: TextLook): TextLook {
  const out = { ...base }
  const size = read('fo:font-size')
  const share = percent(size)
  out.size = share !== null ? base.size * share : (odfLength(size) ?? base.size)
  out.color = color(read('fo:color')) ?? base.color
  const font = read('style:font-name') ?? read('fo:font-family')
  if (font) out.font = font.replace(/['"]/g, '').split(',')[0]
  const set = (
    key: 'bold' | 'italic' | 'underline' | 'strike' | 'caps',
    value: string | null,
    on: (one: string) => boolean,
  ) => {
    if (value === null) return
    if (on(value)) out[key] = true
    else delete out[key]
  }
  set('bold', read('fo:font-weight'), (one) => one === 'bold' || Number(one) >= 600)
  set('italic', read('fo:font-style'), (one) => one !== 'normal')
  set('underline', read('style:text-underline-style'), (one) => one !== 'none')
  set('strike', read('style:text-line-through-style'), (one) => one !== 'none')
  set('caps', read('fo:text-transform'), (one) => one === 'uppercase')
  const place = read('style:text-position')
  if (place) {
    const up = /^super/.test(place) ? 1 : /^sub/.test(place) ? -1 : Math.sign(parseFloat(place) || 0)
    if (up) out.raise = up
    else delete out.raise
  }
  const spacing = odfLength(read('fo:letter-spacing'))
  if (spacing) out.spacing = spacing
  return out
}

function runsOf(show: Show, node: Element, look: TextLook): SlideRun[] {
  const out: SlideRun[] = []
  const walk = (el: Element, style: TextLook, href?: string) => {
    const put = (text: string) => {
      if (text) out.push({ ...style, text, ...(href ? { href, underline: true } : {}) })
    }
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        put((child.textContent ?? '').replace(/[\t\r\n ]+/g, ' '))
        continue
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue
      const one = child as Element
      const name = one.localName
      if (name === 's') put(' '.repeat(Math.min(200, numberAttr(one, 'c') ?? 1)))
      else if (name === 'tab') put('\t')
      else if (name === 'line-break') put('\n')
      else if (name === 'page-number') put(String(show.number))
      else if (name === 'span') {
        const style2 = attr(one, 'text:style-name')
        walk(
          one,
          textLook((property) => show.styles.value('text', style2, 'text-properties', property), style),
          href,
        )
      } else if (name === 'a') walk(one, style, safeHref(attr(one, 'xlink:href')))
      else if (name !== 'annotation') walk(one, style, href)
    }
  }
  walk(node, look)
  return out
}

const NUMBERS: Record<string, string> = { i: 'lowerRoman', I: 'upperRoman', a: 'lowerLetter', A: 'upperLetter' }

function parasOf(show: Show, holder: Element | null, look: Look, base: TextLook, outline = false): SlidePara[] {
  const { styles } = show
  const box = (property: string) => look('paragraph-properties', property)
  const own = textLook((property) => look('text-properties', property), base)

  const para = (node: Element, depth: number, list: Element | null, count: number | null): SlidePara => {
    const name = attr(node, 'text:style-name')
    // A box for points has one style for each depth, named after the first.
    const parent =
      outline && depth
        ? `${(attr(holder?.parentElement ?? null, 'presentation:style-name') && outlineName(show, holder)) || ''}`
        : ''
    const level = parent ? parent.replace(/\d+$/, String(depth + 1)) : null
    const fromLevel = level
      ? textLook((property) => styles.value('presentation', level, 'text-properties', property), own)
      : own
    const runLook = textLook((property) => styles.value('paragraph', name, 'text-properties', property), fromLevel)
    const word = (property: string) =>
      styles.value('paragraph', name, 'paragraph-properties', property) ??
      (level ? styles.value('presentation', level, 'paragraph-properties', property) : null) ??
      box(property)
    const runs = runsOf(show, node, runLook)
    if (!runs.length) runs.push({ ...runLook, text: '\u200b' })
    const align = word('fo:text-align')
    const rtl = word('style:writing-mode') === 'rl-tb'
    const height = word('fo:line-height')
    const share = percent(height)
    const tag = list && kids(list).find((one) => numberAttr(one, 'level') === depth + 1)
    const place = kid(tag ?? null, 'list-level-properties')
    const aligned = kid(place, 'list-level-label-alignment')
    const before = odfLength(attr(place, 'text:space-before')) ?? 0
    const width = odfLength(attr(place, 'text:min-label-width')) ?? 0
    const made: SlidePara = {
      ...{ runs, rtl, level: depth },
      align:
        align === 'center'
          ? 'center'
          : align === 'end' || align === 'right'
            ? 'right'
            : align === 'justify'
              ? 'justify'
              : 'left',
      margin: aligned
        ? (odfLength(attr(aligned, 'fo:margin-left')) ?? 0)
        : tag
          ? before + width
          : (odfLength(word('fo:margin-left')) ?? 0),
      indent: aligned
        ? (odfLength(attr(aligned, 'fo:text-indent')) ?? 0)
        : tag
          ? -width
          : (odfLength(word('fo:text-indent')) ?? 0),
      before: odfLength(word('fo:margin-top')) ?? 0,
      after: odfLength(word('fo:margin-bottom')) ?? 0,
      line: share !== null ? { share } : odfLength(height) ? { px: odfLength(height)! } : { share: 1 },
    }
    const first = runs.find((run) => run.text.replace(/\u200b/g, '').trim())
    if (tag && first && count !== null) {
      const own = kid(tag, 'text-properties')
      const size = percent(attr(own, 'fo:font-size')) ?? 1
      const format = attr(tag, 'style:num-format')
      const symbol = attr(tag, 'text:bullet-char') ?? '•'
      const text =
        tag.localName === 'list-level-style-number'
          ? format
            ? `${attr(tag, 'style:num-prefix') ?? ''}${listNumber(count, NUMBERS[format] ?? 'decimal')}${attr(tag, 'style:num-suffix') ?? ''}`
            : ''
          : /[\ue000-\uf8ff]/.test(symbol)
            ? '•'
            : symbol
      const seen = attr(own, 'style:use-window-font-color') === 'true' ? null : color(attr(own, 'fo:color'))
      if (text) made.bullet = { text, color: seen ?? first.color, size: first.size * size }
    }
    return made
  }

  const lines = (node: Element | null, depth: number, list: Element | null): SlidePara[] => {
    let count = 0
    return kids(node).flatMap((one): SlidePara[] => {
      if (one.localName === 'p' || one.localName === 'h') return [para(one, Math.max(0, depth), null, null)]
      if (one.localName !== 'list') return []
      const named = styles.lists.get(attr(one, 'text:style-name') ?? '') ?? list
      return kids(one).flatMap((item) => {
        const starts = numberAttr(item, 'start-value')
        let first = item.localName === 'list-item'
        return kids(item).flatMap((inner): SlidePara[] => {
          if (inner.localName === 'list') return lines(item, depth + 1, named).filter(() => inner === kid(item, 'list'))
          if (inner.localName !== 'p' && inner.localName !== 'h') return []
          if (first) count = starts ?? count + 1
          const made = para(inner, depth + 1, named, first ? count : null)
          first = false
          return [made]
        })
      })
    })
  }
  return lines(holder, -1, null)
}

function outlineName(show: Show, holder: Element | null): string | null {
  const name = attr(holder?.parentElement ?? null, 'presentation:style-name')
  return (
    show.styles
      .chain('presentation', name)
      .map((one) => attr(one, 'style:name') ?? '')
      .find((one) => /outline\d+$/.test(one)) ?? null
  )
}

type Box = Pick<SlideShape, 'x' | 'y' | 'w' | 'h' | 'turn'>

function boxOf(node: Element): Box {
  const read = (name: string) => odfLength(attr(node, name)) ?? 0
  const box = { x: read('svg:x'), y: read('svg:y'), w: read('svg:width'), h: read('svg:height'), turn: 0 }
  const transform = attr(node, 'draw:transform')
  if (!transform) return box
  const turn = parseFloat(/rotate\s*\(\s*([-\d.e]+)/.exec(transform)?.[1] ?? '0')
  const shift = /translate\s*\(\s*(\S+)\s+(\S+?)\s*\)/.exec(transform)
  const [dx, dy] = [odfLength(shift?.[1] ?? null) ?? 0, odfLength(shift?.[2] ?? null) ?? 0]
  // It is turned, against the clock, around its corner. Here a shape turns around its middle.
  const [cos, sin] = [Math.cos(-turn), Math.sin(-turn)]
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2]
  return {
    ...box,
    x: cx * cos - cy * sin + dx - box.w / 2,
    y: cx * sin + cy * cos + dy - box.h / 2,
    turn: (-turn * 180) / Math.PI,
  }
}

/** The points or the path of a hand-drawn shape, stretched from its own measure to the box. */
function drawnPath(node: Element, w: number, h: number): Outline | null {
  const [, , wide, high] = (attr(node, 'svg:viewBox') ?? '').split(/[\s,]+/).map(Number)
  if (!wide && !high) return null
  const [sx, sy] = [wide ? w / wide : 1, high ? h / high : 1]
  const closed = node.localName !== 'polyline'
  const points = attr(node, 'draw:points')
  if (points) {
    const list = points
      .trim()
      .split(/\s+/)
      .map((one) => one.split(',').map(Number))
    const d = `M${list.map(([x, y]) => `${x * sx} ${y * sy}`).join('L')}${closed ? 'Z' : ''}`
    return { paths: [{ d, fill: closed, line: true }] }
  }
  const source = attr(node, 'svg:d')
  if (!source) return null
  let d = ''
  for (const [, letter, rest] of source.matchAll(/([a-z])([^a-z]*)/gi)) {
    const numbers = (rest.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number)
    const kind = letter.toLowerCase()
    if (kind === 'a') return null
    d += letter + numbers.map((value, i) => value * (kind === 'h' || (kind !== 'v' && i % 2 === 0) ? sx : sy)).join(' ')
  }
  return { paths: [{ d, fill: /z/i.test(d), line: true }] }
}

const BASE: TextLook = { size: 24, color: '#000000' }
const PRESENTATION_KIND: Record<string, SlideShape['role']> = { title: 'title', subtitle: 'subtitle', outline: 'body' }

function readNode(show: Show, node: Element, behind: boolean): SlideShape[] {
  const kind = attr(node, 'presentation:class')
  if (behind && kind) return []
  if (attr(node, 'presentation:placeholder') === 'true') return []
  const name = node.localName
  if (name === 'g' || name === 'a') return kids(node).flatMap((one) => readNode(show, one, behind))
  const box = boxOf(node)
  const look = lookOf(show, node)
  const extra = { role: PRESENTATION_KIND[kind ?? ''] ?? ('other' as const), ...(behind ? { behind: true } : {}) }

  if (name === 'line' || name === 'connector' || name === 'measure') {
    const read = (one: string) => odfLength(attr(node, one)) ?? 0
    const [x1, y1, x2, y2] = [read('svg:x1'), read('svg:y1'), read('svg:x2'), read('svg:y2')]
    const [w, h] = [Math.abs(x2 - x1), Math.abs(y2 - y1)]
    const bent = name === 'connector' && !/^(?:line|lines)$/.test(attr(node, 'draw:type') ?? '') && w > 2 && h > 2
    const shape = { ...plainShape(Math.min(x1, x2), Math.min(y1, y2), w, h), flipX: x2 < x1, flipY: y2 < y1, ...extra }
    const curved = attr(node, 'draw:type') === 'curve'
    const preset = !bent ? 'line' : curved ? 'curvedConnector3' : 'bentConnector3'
    return [{ ...shape, line: lineOf(look), outline: presetOutline(preset, w, h, new Map()) }]
  }

  const shape: SlideShape = { ...plainShape(0, 0, 0, 0), ...box, ...extra }
  if (name === 'frame') {
    const table = kid(node, 'table')
    if (table) return [{ ...shape, table: readTable(show, table) }]
    if (!kid(node, 'text-box')) {
      const object = kid(node, 'object') ?? kid(node, 'object-ole')
      const alt = (kid(node, 'desc') ?? kid(node, 'title'))?.textContent ?? ''
      if (kid(node, 'plugin')) lose(show.lost, 'media')
      for (const image of kids(node, 'image')) {
        const bytes = odfPicture(show.pack, image)
        const src = bytes && pictureAddress(bytes)
        if (!src) continue
        return [
          {
            ...shape,
            line: lineOf(look),
            picture: { src, alt, cut: NO_CUT, opacity: percent(look('graphic-properties', 'draw:image-opacity')) ?? 1 },
          },
        ]
      }
      const web = kids(node, 'image').some((image) => /^https?:/i.test(attr(image, 'xlink:href') ?? ''))
      if (!kid(node, 'plugin')) lose(show.lost, object ? 'charts' : web ? 'webPictures' : 'pictures')
      return []
    }
  } else if (
    ![
      'custom-shape',
      'rect',
      'ellipse',
      'circle',
      'polygon',
      'polyline',
      'path',
      'regular-polygon',
      'caption',
    ].includes(name)
  ) {
    return []
  }

  let outline: Outline | null
  if (name === 'custom-shape') {
    const geometry = kid(node, 'enhanced-geometry')
    const type = attr(geometry, 'draw:type') ?? 'rectangle'
    outline = presetOutline(SHAPES[type] ?? type.replace(/^ooxml-/, ''), box.w, box.h, new Map())
    if (!outline) lose(show.lost, 'shapes')
    shape.flipX = attr(geometry, 'draw:mirror-horizontal') === 'true'
    shape.flipY = attr(geometry, 'draw:mirror-vertical') === 'true'
  } else if (name === 'ellipse' || name === 'circle') outline = presetOutline('ellipse', box.w, box.h, new Map())
  else if (/^(?:polygon|polyline|path)$/.test(name)) {
    outline = drawnPath(node, box.w, box.h)
    if (!outline) lose(show.lost, 'shapes')
  } else {
    const round = odfLength(attr(node, 'draw:corner-radius')) ?? 0
    const adjust = new Map([['adj', (round / Math.max(1, Math.min(box.w, box.h))) * 100_000]])
    outline = presetOutline(round ? 'roundRect' : 'rect', box.w, box.h, adjust)
  }
  shape.outline = outline ?? presetOutline('rect', box.w, box.h, new Map())
  shape.fill = name === 'polyline' ? null : fillOf(show, look)
  shape.line = lineOf(look)

  const holder = kid(node, 'text-box') ?? node
  const paras = parasOf(show, holder, look, BASE, kind === 'outline')
  if (paras.some((para) => para.runs.some((run) => run.text.replace(/\u200b/g, '').trim()))) {
    const inset = (side: string) =>
      odfLength(look('graphic-properties', `fo:padding-${side}`) ?? look('graphic-properties', 'fo:padding')) ??
      (/top|bottom/.test(side) ? 4.7 : 9.4)
    const anchor = look('graphic-properties', 'draw:textarea-vertical-align')
    const fit = look('graphic-properties', 'draw:fit-to-size')
    const text: SlideText = {
      paras,
      inset: { left: inset('left'), top: inset('top'), right: inset('right'), bottom: inset('bottom') },
      anchor: anchor === 'middle' ? 'middle' : anchor === 'bottom' ? 'bottom' : 'top',
      wrap: look('graphic-properties', 'fo:wrap-option') !== 'no-wrap' || name === 'frame',
      ...{ shrink: fit === 'shrink-to-fit' || fit === 'true', scale: 1 },
    }
    shape.text = text
    // A box that grows with its words can be written without a height.
    if (!shape.h) shape.h = odfLength(attr(kid(node, 'text-box'), 'fo:min-height')) ?? 0
  }
  return shape.fill || shape.line || shape.text ? [shape] : []
}

function readTable(show: Show, table: Element): SlideShape['table'] {
  const { styles } = show
  const columns: number[] = []
  for (const one of descendants(table, 'table-column')) {
    const width =
      odfLength(
        styles.value('table-column', attr(one, 'table:style-name'), 'table-column-properties', 'style:column-width'),
      ) ?? 96
    for (let i = 0; i < Math.min(200, numberAttr(one, 'number-columns-repeated') ?? 1); i += 1) columns.push(width)
  }
  return {
    columns,
    rows: descendants(table, 'table-row').map((row) => ({
      height:
        odfLength(
          styles.value('table-row', attr(row, 'table:style-name'), 'table-row-properties', 'style:row-height'),
        ) ?? 0,
      cells: kids(row).map((cell): SlideCell => {
        const name = attr(cell, 'table:style-name') ?? attr(row, 'table:default-cell-style-name')
        const look: Look = (group, property) => styles.value('table-cell', name, group, property)
        const borders: SlideCell['borders'] = {}
        for (const side of ['left', 'right', 'top', 'bottom'] as const) {
          const [width, kind, tone] = (
            look('paragraph-properties', `fo:border-${side}`) ??
            look('paragraph-properties', 'fo:border') ??
            ''
          ).split(' ')
          if (tone && kind !== 'none') borders[side] = { color: color(tone) ?? '#000000', width: odfLength(width) ?? 1 }
        }
        return {
          paras: parasOf(show, cell, look, { ...BASE, size: 24 }),
          fill: fillOf(show, look),
          inset: { left: 9.4, top: 4.7, right: 9.4, bottom: 4.7 },
          anchor: look('graphic-properties', 'draw:textarea-vertical-align') === 'middle' ? 'middle' : 'top',
          borders,
          across: numberAttr(cell, 'number-columns-spanned') ?? 1,
          down: numberAttr(cell, 'number-rows-spanned') ?? 1,
          covered: cell.localName === 'covered-table-cell',
        }
      }),
    })),
  }
}

export async function readOdp(bytes: Uint8Array): Promise<{ deck: SlideDeck; lost: Lost }> {
  const pack = await openOdf(bytes)
  const content = pack.xml('content.xml')
  const show = kid(content, 'body', 'presentation')
  if (!show) {
    throw new OfficeError(
      'This presentation is damaged and could not be read. Open it in LibreOffice and save it again.',
      'यह प्रेज़ेंटेशन ख़राब है और पढ़ी नहीं जा सकी। इसे LibreOffice में खोलकर फिर से सेव करें।',
    )
  }
  const design = pack.xml('styles.xml')
  const lost: Lost = {}
  const slideStyles = new OdfStyles(design, content)
  // The same short names stand for other styles in the two files.
  const masterStyles = new OdfStyles(design)
  const masters = new Map(
    kids(kid(design, 'master-styles'), 'master-page').map((one) => [attr(one, 'style:name') ?? '', one]),
  )
  const layouts = new Map(
    kids(kid(design, 'automatic-styles'), 'page-layout').map((one) => [
      attr(one, 'style:name') ?? '',
      kid(one, 'page-layout-properties'),
    ]),
  )
  const pages = kids(show, 'page')
  const layout = layouts.get(
    attr(masters.get(attr(pages[0] ?? null, 'draw:master-page-name') ?? '') ?? null, 'style:page-layout-name') ?? '',
  )
  const deck: SlideDeck = {
    width: odfLength(attr(layout ?? null, 'fo:page-width')) ?? 1058,
    height: odfLength(attr(layout ?? null, 'fo:page-height')) ?? 595,
    slides: [],
  }
  pages.forEach((page, i) => {
    const name = attr(page, 'draw:style-name')
    if (slideStyles.value('drawing-page', name, 'drawing-page-properties', 'presentation:visibility') === 'hidden') {
      lose(lost, 'hiddenSlides')
      return
    }
    const master = masters.get(attr(page, 'draw:master-page-name') ?? '') ?? null
    const own: Show = { pack, design, styles: slideStyles, lost, number: i + 1 }
    const back: Show = { pack, design, styles: masterStyles, lost: {}, number: i + 1 }
    const paper = (where: Show, style: string | null) =>
      fillOf(
        where,
        (group, property) => where.styles.value('drawing-page', style, group, property),
        'drawing-page-properties',
      )
    const shows =
      slideStyles.value('drawing-page', name, 'drawing-page-properties', 'presentation:background-objects-visible') !==
      'false'
    const slide: Slide = {
      background: paper(own, name) ?? paper(back, attr(master, 'draw:style-name')),
      shapes: [
        ...(shows ? kids(master).flatMap((node) => readNode(back, node, true)) : []),
        ...kids(page).flatMap((node) => readNode(own, node, false)),
      ],
    }
    deck.slides.push(slide)
    if (kid(page, 'notes') && descendants(kid(page, 'notes'), 'p').some((one) => one.textContent?.trim()))
      lose(lost, 'notes')
    if (kids(page, 'annotation').length) lose(lost, 'comments')
  })
  return { deck, lost }
}
