import type { ChartData, ChartSpec } from './chart'
import { clipText, escapeXml, seriesColor, svgText, textWidth } from './chartParts'

export type Slice = {
  label: string
  value: number
  /** Part of the whole, 0 to 1. */
  share: number
  color: string
  /** Text colour that can be read on top of `color`. */
  ink: string
}

export type PieData = {
  slices: Slice[]
  /** How many of the smallest names were added together into the last slice. */
  grouped: number
  /** Rows with no slice: blank, not a number, or a name whose amounts add up to zero or less. */
  skipped: number
  /** Whether several rows had the same name and share one slice. */
  merged: boolean
}

/** More slices than this cannot be told apart, so the smallest are added together. */
export const MAX_SLICES = 12

/** Below this width the names go under the pie instead of beside it. */
const NARROW = 520
const ROW = 24
const NARROW_ROW = 22

const OTHER_COLOR = '#b8c4c1'
const OTHER_INK = '#10201f'

export function pieData(data: ChartData, otherLabel = 'Other'): PieData {
  const values = data.series[0]?.values ?? []
  // One name is one slice. Two "Rent" slices in different colours could not be told apart.
  const byName = new Map<string, { label: string; value: number; index: number; count: number }>()
  let skipped = 0
  values.forEach((value, index) => {
    if (value == null) {
      skipped += 1
      return
    }
    const label = data.labels[index]
    const known = byName.get(label)
    if (known) {
      known.value += value
      known.count += 1
    } else byName.set(label, { label, value, index, count: 1 })
  })
  const rows = [...byName.values()].filter((row) => {
    if (row.value > 0) return true
    skipped += row.count
    return false
  })
  const merged = rows.some((row) => row.count > 1)
  const biggest = rows.reduce((max, row) => Math.max(max, row.value), 0)

  let kept = rows
  let rest: typeof rows = []
  if (rows.length > MAX_SLICES) {
    const bySize = [...rows].sort((a, b) => b.value - a.value || a.index - b.index)
    kept = bySize.slice(0, MAX_SLICES - 1).sort((a, b) => a.index - b.index)
    rest = bySize.slice(MAX_SLICES - 1)
  }

  // Dividing by the biggest value first keeps the sum finite for very large numbers.
  const scaledTotal = rows.reduce((sum, row) => sum + row.value / biggest, 0)
  const shareOf = (list: typeof rows) => list.reduce((sum, row) => sum + row.value / biggest, 0) / scaledTotal

  const slices: Slice[] = kept.map((row, i) => ({
    label: row.label,
    value: row.value,
    share: shareOf([row]),
    color: seriesColor(i),
    ink: '#ffffff',
  }))
  if (rest.length) {
    slices.push({
      label: `${otherLabel} (${rest.length})`,
      value: rest.reduce((sum, row) => sum + row.value, 0),
      share: shareOf(rest),
      color: OTHER_COLOR,
      ink: OTHER_INK,
    })
  }
  return { slices, grouped: rest.length, skipped, merged }
}

/** "48.5%", without calling a sliver 0% or an almost full circle 100%. */
export function shareText(share: number): string {
  const percent = share * 100
  if (percent >= 100) return '100%'
  if (percent < 0.1) return '<0.1%'
  if (percent > 99.9) return '>99.9%'
  return `${Number(percent.toFixed(1))}%`
}

/** A phone has no room for a name and a percentage on one line, so they take two. */
function calloutGap(spec: ChartSpec): number {
  return spec.showValues && spec.width < NARROW ? 32 : 17
}

/** The height a pie needs at this width for every name to have its own line. */
export function pieHeight(spec: ChartSpec, pie: PieData): number {
  if (spec.width >= NARROW) return spec.height
  const top = spec.title ? 44 : 16
  if (spec.showLegend) {
    return Math.round(top + Math.min(spec.width - 32, 260) + 26 + (pie.slices.length + 1) * NARROW_ROW)
  }
  let start = 0
  let onRight = 0
  for (const { share } of pie.slices) {
    if (start + share / 2 <= 0.5) onRight += 1
    start += share
  }
  const lines = Math.max(onRight, pie.slices.length - onRight)
  return Math.round(top + Math.max(220, spec.width * 0.7, lines * calloutGap(spec) + 30))
}

type Circle = { cx: number; cy: number; radius: number; inner: number }

function slicesSvg(slices: Slice[], circle: Circle, showShare: boolean): string {
  const { cx, cy, radius, inner } = circle
  const at = (angle: number, r: number) =>
    `${(cx + Math.cos(angle) * r).toFixed(2)} ${(cy + Math.sin(angle) * r).toFixed(2)}`
  const parts: string[] = []
  const shares: string[] = []
  let angle = -Math.PI / 2

  for (const slice of slices) {
    const sweep = slice.share * Math.PI * 2
    const end = angle + sweep
    const mid = angle + sweep / 2
    const large = sweep > Math.PI ? 1 : 0

    if (sweep > Math.PI * 2 - 0.001) {
      // An arc that ends where it starts draws nothing, so a full share is a real circle.
      const ring = inner
        ? `r="${((radius + inner) / 2).toFixed(2)}" fill="none" stroke="${slice.color}" stroke-width="${(radius - inner).toFixed(2)}"`
        : `r="${radius}" fill="${slice.color}"`
      parts.push(`<circle cx="${cx}" cy="${cy}" ${ring}/>`)
    } else {
      const path = inner
        ? `M${at(angle, radius)}A${radius} ${radius} 0 ${large} 1 ${at(end, radius)}L${at(end, inner)}A${inner} ${inner} 0 ${large} 0 ${at(angle, inner)}Z`
        : `M${cx} ${cy}L${at(angle, radius)}A${radius} ${radius} 0 ${large} 1 ${at(end, radius)}Z`
      // The white edge parts neighbours, but must not cover a sliver completely.
      const edge = Math.min(1.5, sweep * radius * 0.25).toFixed(2)
      parts.push(
        `<path d="${path}" fill="${slice.color}" stroke="#ffffff" stroke-width="${edge}" stroke-linejoin="round"/>`,
      )
    }

    const label = shareText(slice.share)
    const labelRadius = inner ? (radius + inner) / 2 : radius * 0.7
    if (showShare && sweep * labelRadius > textWidth(label, 12) + 2) {
      const [x, y] = at(mid, labelRadius).split(' ').map(Number)
      shares.push(
        `<text x="${x.toFixed(2)}" y="${(y + 4).toFixed(2)}" class="pv" fill="${slice.ink}" text-anchor="middle">${escapeXml(label)}</text>`,
      )
    }
    angle = end
  }
  return parts.join('') + shares.join('')
}

function namesSvg(slices: Slice[], heading: string, x: number, top: number, width: number, row: number): string {
  const right = x + width
  const parts = [svgText(`x="${x}" y="${top + 11}" class="lh"`, clipText(heading, width, 12), heading)]
  slices.forEach((slice, i) => {
    const y = top + (i + 1) * row + 11
    const share = shareText(slice.share)
    const room = width - 20 - textWidth(share, 12) - 10
    parts.push(
      `<rect x="${x}" y="${y - 10}" width="12" height="12" rx="2" fill="${slice.color}"/>`,
      svgText(`x="${x + 20}" y="${y}" class="pn"`, clipText(slice.label, room, 12), slice.label),
      `<text x="${right}" y="${y}" class="pn" text-anchor="end">${escapeXml(share)}</text>`,
    )
  })
  return parts.join('')
}

/** Names around the pie, each joined to its slice by a line, for when the legend is off. */
function calloutsSvg(slices: Slice[], circle: Circle, spec: ChartSpec, top: number): string {
  const { cx, cy, radius } = circle
  const gap = calloutGap(spec)
  const stacked = gap > 17
  const bottom = spec.height - (stacked ? 24 : 10)
  let angle = -Math.PI / 2
  const labels = slices.map((slice) => {
    const mid = angle + slice.share * Math.PI
    angle += slice.share * Math.PI * 2
    return { slice, mid, y: cy + Math.sin(mid) * (radius + 14) + 4 }
  })

  return [1, -1]
    .flatMap((side) => {
      const list = labels.filter(({ mid }) => Math.cos(mid) >= 0 === (side === 1)).sort((a, b) => a.y - b.y)
      // Push overlapping names down, then lift the column back if it ran past the edge.
      list.forEach((item, i) => {
        item.y = Math.max(item.y, top + 10, i ? list[i - 1].y + gap : 0)
      })
      for (let i = list.length - 1; i >= 0; i -= 1) {
        list[i].y = Math.min(list[i].y, i === list.length - 1 ? bottom : list[i + 1].y - gap)
      }
      return list.map(({ slice, mid, y }) => {
        const elbow = cx + side * (radius + 14)
        const textX = elbow + side * 6
        const share = shareText(slice.share)
        const inline = spec.showValues && !stacked ? ` ${share}` : ''
        const room = (side === 1 ? spec.width - textX : textX) - 6 - textWidth(inline, 12)
        const anchor = `x="${textX.toFixed(2)}" text-anchor="${side === 1 ? 'start' : 'end'}"`
        const from = `${(cx + Math.cos(mid) * (radius + 1)).toFixed(2)},${(cy + Math.sin(mid) * (radius + 1)).toFixed(2)}`
        const name = clipText(slice.label, room, 12)
        return (
          `<polyline points="${from} ${elbow.toFixed(2)},${(y - 4).toFixed(2)}" fill="none" class="ai"/>` +
          svgText(`${anchor} y="${y.toFixed(2)}" class="pn"`, name + inline, slice.label + inline) +
          (stacked ? svgText(`${anchor} y="${(y + 14).toFixed(2)}" class="lg"`, share) : '')
        )
      })
    })
    .join('')
}

/** Every slice is named: in a list beside or below the pie, or around it when the legend is off. */
export function pieSvg(spec: ChartSpec, data: ChartData): string {
  const { slices } = pieData(data, spec.otherLabel)
  if (!slices.length) return ''
  const heading = data.series[0]?.name ?? ''
  const narrow = spec.width < NARROW
  const top = spec.title ? 44 : 16
  const area = spec.height - top - 12
  const circleAt = (cx: number, cy: number, radius: number): Circle => ({
    cx,
    cy,
    radius,
    inner: spec.kind === 'donut' ? radius * 0.58 : 0,
  })

  if (!spec.showLegend) {
    const radius = Math.max(narrow ? 40 : 50, Math.min(area / 2 - 14, spec.width / 2 - (narrow ? 96 : 190)))
    const circle = circleAt(spec.width / 2, top + area / 2, radius)
    return slicesSvg(slices, circle, false) + calloutsSvg(slices, circle, spec, top)
  }

  if (narrow) {
    const listHeight = (slices.length + 1) * NARROW_ROW
    const radius = Math.max(50, Math.min((spec.width - 32) / 2, (area - listHeight - 14) / 2, 130))
    const circle = circleAt(spec.width / 2, top + radius, radius)
    const listTop = circle.cy + radius + 18
    return (
      slicesSvg(slices, circle, spec.showValues) + namesSvg(slices, heading, 8, listTop, spec.width - 16, NARROW_ROW)
    )
  }

  const left = 56
  const radius = Math.max(50, Math.min(area / 2, (spec.width * 0.56 - left) / 2))
  const circle = circleAt(left + radius, top + area / 2, radius)
  const row = Math.min(ROW, area / (slices.length + 1))
  const listTop = circle.cy - ((slices.length + 1) * row) / 2
  const listLeft = circle.cx + radius + 32
  return (
    slicesSvg(slices, circle, spec.showValues) +
    namesSvg(slices, heading, listLeft, listTop, spec.width - listLeft - 32, row)
  )
}
