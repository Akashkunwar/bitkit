import { clipText, escapeXml, seriesColor, svgText, textWidth, visibleChars } from './chartParts'
import { pieData, pieHeight, pieSvg, shareText } from './chartPie'
import { columnType, toNumber, type Table } from './table'

export type ChartKind = 'bar' | 'groupedBar' | 'line' | 'area' | 'scatter' | 'pie' | 'donut'

export type ChartSpec = {
  kind: ChartKind
  labelColumn: number
  valueColumns: number[]
  title: string
  width: number
  height: number
  showGrid: boolean
  showLegend: boolean
  showValues: boolean
  /** Name for the smallest slices of a pie once they are added together. */
  otherLabel?: string
}

export type Series = { name: string; values: (number | null)[] }

export type ChartData = {
  labels: string[]
  series: Series[]
}

export function isRound(kind: ChartKind): boolean {
  return kind === 'pie' || kind === 'donut'
}

/** These kinds draw one value column, however many are picked. */
export function drawsOneSeries(kind: ChartKind): boolean {
  return isRound(kind) || kind === 'bar'
}

export function chartData(table: Table, spec: ChartSpec): ChartData {
  const labels = table.rows.map((row, i) => (row[spec.labelColumn] ?? `Row ${i + 1}`).trim() || `Row ${i + 1}`)
  // The legend and the axis are built from this list, so it holds only what is drawn.
  const columns = drawsOneSeries(spec.kind) ? spec.valueColumns.slice(0, 1) : spec.valueColumns
  const series = columns.map((col) => ({
    name: table.headers[col] ?? `Column ${col + 1}`,
    values: table.rows.map((row) => toNumber(row[col] ?? '')),
  }))
  return { labels, series }
}

export type DefaultColumns = {
  /** Along the axis: the first column that is not numbers, often a date. */
  axisLabels: number
  /** On the slices of a pie: words before dates. */
  sliceNames: number
  value: number
}

/** Which columns hold the names and the amounts, until the visitor picks others. */
export function defaultColumns(table: Table): DefaultColumns {
  const types = table.headers.map((_, i) =>
    table.rows.some((row) => (row[i] ?? '').trim()) ? columnType(table.rows, i) : null,
  )
  const axisLabels = Math.max(
    0,
    types.findIndex((type) => type && type !== 'number'),
  )
  const words = types.indexOf('text')
  const after = types.findIndex((type, i) => type === 'number' && i > axisLabels)
  const anywhere = types.findIndex((type, i) => type === 'number' && i !== axisLabels)
  const value = after >= 0 ? after : anywhere >= 0 ? anywhere : Math.min(1, Math.max(0, types.length - 1))
  return { axisLabels, sliceNames: words >= 0 ? words : axisLabels, value }
}

function niceStep(range: number, targetTicks: number): number {
  if (range <= 0) return 1
  const rough = range / targetTicks
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const normalized = rough / magnitude
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10
  return step * magnitude
}

/** Axis bounds rounded out to readable tick values. */
export function axisBounds(values: number[]): { min: number; max: number; step: number } {
  const finite = values.filter((v) => Number.isFinite(v))
  if (!finite.length) return { min: 0, max: 1, step: 1 }
  let min = Math.min(...finite, 0)
  let max = Math.max(...finite, 0)
  if (min === max) {
    max = min + 1
  }
  const step = niceStep(max - min, 5)
  min = Math.floor(min / step) * step
  max = Math.ceil(max / step) * step
  return { min, max, step }
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return ''
  const abs = Math.abs(n)
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (abs >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  if (Number.isInteger(n)) return String(n)
  return n.toFixed(2)
}

type Layout = {
  left: number
  right: number
  top: number
  bottom: number
  plotW: number
  plotH: number
}

const LEGEND_ROW = 20

/** Legend entries packed into as many rows as the width needs. */
function legendRows(spec: ChartSpec, names: string[]): { index: number; text: string; x: number }[][] {
  if (!spec.showLegend) return []
  const left = 56
  const room = spec.width - left - 16
  const rows: { index: number; text: string; x: number }[][] = []
  let x = room
  names.forEach((name, index) => {
    const text = clipText(name, room - 15, 12)
    const width = 15 + textWidth(text, 12)
    if (!rows.length || x + width > room) {
      rows.push([])
      x = 0
    }
    rows[rows.length - 1].push({ index, text, x: left + x })
    x += width + 12
  })
  return rows
}

function layoutOf(spec: ChartSpec, legendRowCount: number): Layout {
  const left = 56
  const right = 16
  const top = spec.title ? 44 : 20
  const bottom = 42 + legendRowCount * LEGEND_ROW
  return {
    left,
    right,
    top,
    bottom,
    plotW: spec.width - left - right,
    plotH: Math.max(40, spec.height - top - bottom),
  }
}

function legendSvg(spec: ChartSpec, data: ChartData, rows: ReturnType<typeof legendRows>): string {
  return rows
    .flatMap((row, r) => {
      const y = spec.height - 18 - (rows.length - 1 - r) * LEGEND_ROW
      return row.map(
        ({ index, text, x }) =>
          `<rect x="${x.toFixed(2)}" y="${y - 9}" width="10" height="10" rx="2" fill="${seriesColor(index)}"/>` +
          svgText(`x="${(x + 15).toFixed(2)}" y="${y}" class="lg"`, text, data.series[index].name),
      )
    })
    .join('')
}

function gridSvg(spec: ChartSpec, l: Layout, bounds: { min: number; max: number; step: number }): string {
  const parts: string[] = []
  for (let v = bounds.min; v <= bounds.max + 1e-9; v += bounds.step) {
    const y = l.top + l.plotH - ((v - bounds.min) / (bounds.max - bounds.min)) * l.plotH
    if (spec.showGrid) {
      parts.push(`<line x1="${l.left}" y1="${y.toFixed(2)}" x2="${l.left + l.plotW}" y2="${y.toFixed(2)}" class="gr"/>`)
    }
    parts.push(`<text x="${l.left - 8}" y="${(y + 4).toFixed(2)}" class="ax" text-anchor="end">${fmt(v)}</text>`)
  }
  return parts.join('')
}

function xLabelsSvg(l: Layout, labels: string[], spec: ChartSpec): string {
  const slot = l.plotW / Math.max(1, labels.length)
  // Thin the labels out rather than letting them overlap into mush.
  const stride = Math.max(1, Math.ceil((labels.length * 52) / l.plotW))
  return labels
    .map((label, i) => {
      if (i % stride !== 0) return ''
      const x = l.left + slot * (i + 0.5)
      const chars = visibleChars(label.slice(0, 200))
      const text = chars.length > 12 ? `${chars.slice(0, 11).join('')}…` : label
      return svgText(
        `x="${x.toFixed(2)}" y="${spec.height - l.bottom + 20}" class="ax" text-anchor="middle"`,
        text,
        label,
      )
    })
    .join('')
}

function barsSvg(spec: ChartSpec, data: ChartData, l: Layout, bounds: { min: number; max: number }): string {
  const groups = data.labels.length
  const slot = l.plotW / Math.max(1, groups)
  const count = data.series.length
  const inner = slot * 0.72
  const barW = inner / count
  const zeroY = l.top + l.plotH - ((0 - bounds.min) / (bounds.max - bounds.min)) * l.plotH
  const parts: string[] = []

  data.series.forEach((s, si) => {
    s.values.forEach((value, i) => {
      if (value == null) return
      const y = l.top + l.plotH - ((value - bounds.min) / (bounds.max - bounds.min)) * l.plotH
      const x = l.left + slot * i + (slot - inner) / 2 + barW * si
      const top = Math.min(y, zeroY)
      const height = Math.max(1, Math.abs(zeroY - y))
      parts.push(
        `<rect x="${x.toFixed(2)}" y="${top.toFixed(2)}" width="${Math.max(1, barW - 2).toFixed(2)}" height="${height.toFixed(2)}" rx="2" fill="${seriesColor(si)}"/>`,
      )
      if (spec.showValues && count === 1) {
        parts.push(
          `<text x="${(x + barW / 2).toFixed(2)}" y="${(top - 4).toFixed(2)}" class="vl" text-anchor="middle">${fmt(value)}</text>`,
        )
      }
    })
  })
  return parts.join('')
}

function linePath(values: (number | null)[], l: Layout, bounds: { min: number; max: number }): string {
  const slot = l.plotW / Math.max(1, values.length)
  let d = ''
  let open = false
  values.forEach((value, i) => {
    if (value == null) {
      // A gap in the data should break the line, not interpolate across it.
      open = false
      return
    }
    const x = l.left + slot * (i + 0.5)
    const y = l.top + l.plotH - ((value - bounds.min) / (bounds.max - bounds.min)) * l.plotH
    d += `${open ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`
    open = true
  })
  return d
}

/** Close each contiguous run to the baseline, so a gap does not fill across the hole. */
function areaFills(
  values: (number | null)[],
  l: Layout,
  bounds: { min: number; max: number },
  zeroY: number,
  color: string,
): string {
  const slot = l.plotW / Math.max(1, values.length)
  const parts: string[] = []
  let d = ''
  let x0 = 0
  let xLast = 0
  let open = false
  const close = () => {
    if (!open) return
    parts.push(
      `<path d="${d}L${xLast.toFixed(2)} ${zeroY.toFixed(2)}L${x0.toFixed(2)} ${zeroY.toFixed(2)}Z" fill="${color}" fill-opacity="0.18"/>`,
    )
    d = ''
    open = false
  }
  values.forEach((value, i) => {
    if (value == null) {
      close()
      return
    }
    const span = bounds.max - bounds.min
    const x = l.left + slot * (i + 0.5)
    const y = l.top + l.plotH - ((value - bounds.min) / (span || 1)) * l.plotH
    if (!open) x0 = x
    d += `${open ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`
    xLast = x
    open = true
  })
  close()
  return parts.join('')
}

function linesSvg(spec: ChartSpec, data: ChartData, l: Layout, bounds: { min: number; max: number }): string {
  const slot = l.plotW / Math.max(1, data.labels.length)
  const zeroY = l.top + l.plotH - ((0 - bounds.min) / (bounds.max - bounds.min)) * l.plotH
  const parts: string[] = []
  data.series.forEach((s, si) => {
    const color = seriesColor(si)
    const d = linePath(s.values, l, bounds)
    if (!d) return
    if (spec.kind === 'area') parts.push(areaFills(s.values, l, bounds, zeroY, color))
    parts.push(
      `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
    )
    s.values.forEach((value, i) => {
      if (value == null) return
      const x = l.left + slot * (i + 0.5)
      const y = l.top + l.plotH - ((value - bounds.min) / (bounds.max - bounds.min)) * l.plotH
      parts.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3" fill="${color}"/>`)
    })
  })
  return parts.join('')
}

function scatterSvg(data: ChartData, l: Layout, bounds: { min: number; max: number }): string {
  const slot = l.plotW / Math.max(1, data.labels.length)
  return data.series
    .flatMap((s, si) =>
      s.values.map((value, i) => {
        if (value == null) return ''
        const x = l.left + slot * (i + 0.5)
        const y = l.top + l.plotH - ((value - bounds.min) / (bounds.max - bounds.min)) * l.plotH
        return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4.5" fill="${seriesColor(si)}" fill-opacity="0.75"/>`
      }),
    )
    .join('')
}

const STYLE = `<style>
.ax{font:12px system-ui,sans-serif;fill:#5c706d}
.lg{font:12px system-ui,sans-serif;fill:#5c706d}
.vl{font:10px system-ui,sans-serif;fill:#5c706d}
.pv{font:12px system-ui,sans-serif;font-weight:600}
.pn{font:12px system-ui,sans-serif;fill:#10201f}
.lh{font:600 12px system-ui,sans-serif;fill:#5c706d}
.ti{font:600 15px system-ui,sans-serif;fill:#10201f}
.gr{stroke:#dbe4e2;stroke-width:1}
.ai{stroke:#c4d2cf;stroke-width:1}
</style>`

/** What the picture shows, for screen readers and for anyone who cannot see the colours. */
function describe(spec: ChartSpec, data: ChartData): string {
  const names = data.series.map((s) => s.name).join(', ')
  const title = spec.title.trim()
  if (!isRound(spec.kind)) return title ? `${title}: ${names}` : names
  const slices = pieData(data, spec.otherLabel).slices.map((slice) => `${slice.label} ${shareText(slice.share)}`)
  return [title, `${names}: ${slices.join(', ')}`].filter(Boolean).join('. ')
}

/**
 * The same chart sized for a given width. It gets taller when the names need
 * more lines, so nothing has to shrink to fit.
 */
export function fitChart(table: Table, spec: ChartSpec, width: number): ChartSpec {
  const wide = width >= spec.width
  const sized = { ...spec, width, height: wide ? spec.height : Math.round(Math.min(spec.height, 90 + width * 0.6)) }
  const data = chartData({ headers: table.headers, rows: isRound(spec.kind) ? table.rows : [] }, sized)
  if (isRound(spec.kind)) return { ...sized, height: pieHeight(sized, pieData(data, spec.otherLabel)) }
  const names = data.series.map((s) => s.name)
  const extraRows = Math.max(0, legendRows(sized, names).length - 1)
  return { ...sized, height: sized.height + extraRows * LEGEND_ROW }
}

export function chartSvg(table: Table, spec: ChartSpec): string {
  const data = chartData(table, spec)
  const round = isRound(spec.kind)
  const names = data.series.map((s) => s.name)
  const legend = round ? [] : legendRows(spec, names)
  const l = layoutOf(spec, legend.length)
  const titleX = round && spec.width < 520 ? 8 : l.left
  const title = clipText(spec.title, spec.width - titleX - 8, 15)
  const head = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}" viewBox="0 0 ${spec.width} ${spec.height}" role="img" aria-label="${escapeXml(describe(spec, data))}">`,
    STYLE,
    `<rect width="${spec.width}" height="${spec.height}" fill="#ffffff"/>`,
    spec.title ? svgText(`x="${titleX}" y="26" class="ti"`, title, spec.title) : '',
  ]

  if (round) return [...head, pieSvg(spec, data), '</svg>'].join('')

  const all = data.series.flatMap((s) => s.values.filter((v): v is number => v != null))
  const bounds = axisBounds(all)
  const zeroY = l.top + l.plotH - ((0 - bounds.min) / (bounds.max - bounds.min)) * l.plotH

  const body =
    spec.kind === 'bar' || spec.kind === 'groupedBar'
      ? barsSvg(spec, data, l, bounds)
      : spec.kind === 'scatter'
        ? scatterSvg(data, l, bounds)
        : linesSvg(spec, data, l, bounds)

  return [
    ...head,
    gridSvg(spec, l, bounds),
    body,
    `<line x1="${l.left}" y1="${zeroY.toFixed(2)}" x2="${l.left + l.plotW}" y2="${zeroY.toFixed(2)}" class="ai"/>`,
    `<line x1="${l.left}" y1="${l.top}" x2="${l.left}" y2="${l.top + l.plotH}" class="ai"/>`,
    xLabelsSvg(l, data.labels, spec),
    legendSvg(spec, data, legend),
    '</svg>',
  ].join('')
}

export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Could not rasterize the chart.'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth * scale
    canvas.height = img.naturalHeight * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encode failed.'))), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
