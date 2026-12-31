import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { tableFromCsv, tableFromFile, tableToCsv, type Table } from '../../lib/table'
import {
  chartData,
  chartSvg,
  defaultColumns,
  drawsOneSeries,
  fitChart,
  isRound,
  svgToPng,
  type ChartKind,
  type ChartSpec,
} from '../../lib/chart'
import { pieData } from '../../lib/chartPie'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { CopyImageButton } from '../../components/CopyImageButton'

const SAMPLE = `month,signups,revenue
Jan,120,4200
Feb,168,5100
Mar,142,4800
Apr,205,7300
May,262,9100
Jun,231,8600`

const KINDS: { value: ChartKind; label: string }[] = [
  { value: 'bar', label: 'Bar' },
  { value: 'groupedBar', label: 'Grouped' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'scatter', label: 'Scatter' },
  { value: 'pie', label: 'Pie' },
  { value: 'donut', label: 'Donut' },
]

const SAMPLE_TITLE = 'Signups by month'

/** Size of the saved picture. The one on screen is drawn to fit the space it has. */
const WIDTH = 760
const HEIGHT = 440

export default function ChartTool() {
  const [csv, setCsv] = useState(SAMPLE)
  const [table, setTable] = useState<Table>(() => tableFromCsv(SAMPLE))
  const [kind, setKind] = useQueryMode<ChartKind>(
    KINDS.map((item) => item.value),
    'bar',
  )
  // Null until the visitor picks one, so a pie can take its names from another column than a line does.
  const [pickedLabel, setPickedLabel] = useState<number | null>(null)
  const [valueColumns, setValueColumns] = useState<number[]>([1])
  const [title, setTitle] = useState(SAMPLE_TITLE)
  const [showGrid, setShowGrid] = useState(true)
  const [showLegend, setShowLegend] = useState(true)
  const [showValues, setShowValues] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { copied, copy } = useCopied()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const previewRef = useRef<HTMLDivElement | null>(null)
  const [room, setRoom] = useState(WIDTH)

  useEffect(() => {
    const el = previewRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width)
      if (width > 0) setRoom(Math.max(200, Math.min(WIDTH, width)))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const adopt = (next: Table) => {
    setTable((current) => {
      const sameShape = current.headers.join('\u0000') === next.headers.join('\u0000')
      if (!sameShape) {
        setPickedLabel(null)
        setValueColumns([defaultColumns(next).value])
        // The sample's title would describe someone else's numbers wrongly.
        setTitle((now) => (now === SAMPLE_TITLE ? '' : now))
      }
      return next
    })
    setError(null)
  }

  useDraft('chart', { csv, title }, (kept) => {
    setCsv(kept.csv)
    try {
      adopt(tableFromCsv(kept.csv))
    } catch {
      setError('Could not parse that CSV.')
    }
    setTitle(kept.title)
  })

  useHandoff((payload) => {
    if (payload.files?.length) {
      void tableFromFile(payload.files[0])
        .then((next) => {
          adopt(next)
          setCsv(tableToCsv(next))
        })
        .catch(() => setError('Could not read that file.'))
    } else if (payload.text) {
      try {
        adopt(tableFromCsv(payload.text))
        setCsv(payload.text)
      } catch {
        setError('That text is not tabular.')
      }
    }
  })

  const defaults = useMemo(() => defaultColumns(table), [table])
  const labelColumn = pickedLabel ?? (isRound(kind) ? defaults.sliceNames : defaults.axisLabels)

  const spec: ChartSpec = useMemo(
    () => ({
      kind,
      labelColumn,
      valueColumns: valueColumns.length ? valueColumns : [0],
      title,
      width: WIDTH,
      height: HEIGHT,
      showGrid,
      showLegend,
      showValues,
      otherLabel: language === 'hi' ? 'अन्य' : 'Other',
    }),
    [kind, labelColumn, valueColumns, title, showGrid, showLegend, showValues, language],
  )

  const drawn = useMemo(() => {
    try {
      return {
        svg: chartSvg(table, fitChart(table, spec, WIDTH)),
        preview: chartSvg(table, fitChart(table, spec, room)),
        problem: null as string | null,
      }
    } catch (err) {
      return { svg: '', preview: '', problem: err instanceof Error ? err.message : 'Could not draw that chart.' }
    }
  }, [table, spec, room])
  const svg = drawn.svg

  const single = drawsOneSeries(kind)
  const round = isRound(kind)
  const shown = single ? valueColumns.slice(0, 1) : valueColumns

  const pie = useMemo(() => (isRound(spec.kind) ? pieData(chartData(table, spec)) : null), [table, spec])
  const notes: string[] = []
  if (pie && !pie.slices.length) {
    notes.push(
      L(
        'Nothing to draw yet: this column has no amounts above zero. Pick another value column.',
        'अभी बनाने को कुछ नहीं है: इस कॉलम में शून्य से बड़ी कोई संख्या नहीं है। दूसरा वैल्यू कॉलम चुनें।',
      ),
    )
  } else if (pie) {
    if (pie.merged) {
      notes.push(L('Rows with the same name are added together.', 'एक जैसे नाम वाली पंक्तियाँ जोड़ दी गई हैं।'))
    }
    if (pie.grouped) {
      notes.push(
        L(
          `The ${pie.grouped} smallest slices are added together as Other.`,
          `सबसे छोटे ${pie.grouped} हिस्से जोड़कर "अन्य" में दिखाए गए हैं।`,
        ),
      )
    }
    if (pie.skipped) {
      notes.push(
        L(
          `${pie.skipped} ${pie.skipped === 1 ? 'row is' : 'rows are'} left out. A pie can only show amounts above zero.`,
          `${pie.skipped} पंक्तियाँ छोड़ी गई हैं। पाई में केवल शून्य से बड़ी संख्याएँ दिख सकती हैं।`,
        ),
      )
    }
  }

  const toggleValue = (index: number) => {
    setValueColumns((current) => {
      if (single) return [index]
      if (!current.includes(index)) return [...current, index].sort((a, b) => a - b)
      const next = current.filter((i) => i !== index)
      // Never leave the chart with nothing to draw.
      return next.length ? next : current
    })
  }

  return (
    <ToolLayout title="Chart maker" lede="Turn a table or a CSV into a chart and save it as SVG or PNG.">
      <DropZone
        accept=".csv,.tsv,.json,.xlsx,text/csv"
        label="Drop a CSV, TSV, JSON, or .xlsx file — or edit the sample below."
        onFiles={(files) => {
          void tableFromFile(files[0])
            .then((next) => {
              adopt(next)
              setCsv(tableToCsv(next))
              setTitle(files[0].name.replace(/\.[^.]+$/, ''))
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not read that file.'))
        }}
      />
      {error || drawn.problem ? <ErrorText>{error || drawn.problem}</ErrorText> : null}

      <div className="split">
        <section className="panel chart-main" aria-label="Chart">
          <div>
            <div ref={previewRef} className="chart-preview" dangerouslySetInnerHTML={{ __html: drawn.preview }} />
            <div className="hint" role="status">
              {notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!svg}
              onClick={() => void downloadNamed(new Blob([svg], { type: 'image/svg+xml' }), 'chart.svg')}
            >
              Download SVG
            </button>
            <button
              type="button"
              className="btn"
              disabled={!svg}
              onClick={() => {
                void svgToPng(svg, 2)
                  .then((blob) => void downloadNamed(blob, 'chart.png'))
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : 'PNG export failed.'))
              }}
            >
              Download PNG{' '}
            </button>
            <CopyImageButton image={svg ? () => svgToPng(svg, 2) : null} />
            <button type="button" className="btn" disabled={!svg} onClick={() => void copy(svg, 'svg')}>
              {copied === 'svg' ? 'Copied' : 'Copy SVG'}
            </button>
          </div>
          <label className="field chart-data">
            <span>Data — CSV</span>
            <textarea
              className="code-area"
              rows={7}
              spellCheck={false}
              value={csv}
              onChange={(e) => {
                setCsv(e.target.value)
                try {
                  adopt(tableFromCsv(e.target.value))
                } catch {
                  setError('Could not parse that CSV.')
                }
              }}
            />
          </label>
        </section>

        <aside className="panel">
          <label className="field">
            <span>Chart type</span>
            <select className="text-input" value={kind} onChange={(e) => setKind(e.target.value as ChartKind)}>
              {KINDS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Title</span>
            <input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field">
            <span>
              {round ? L('Slice names from', 'हिस्सों के नाम इस कॉलम से') : L('Labels from', 'लेबल इस कॉलम से')}
            </span>
            <select className="text-input" value={labelColumn} onChange={(e) => setPickedLabel(Number(e.target.value))}>
              {table.headers.map((h, i) => (
                <option key={h} value={i}>
                  {h}
                </option>
              ))}
            </select>
          </label>

          <div className="field">
            <span>{single ? 'Value column' : 'Value columns'}</span>
            <div className="chip-row">
              {table.headers.map((h, i) => (
                <button
                  key={h}
                  type="button"
                  className={shown.includes(i) ? 'chip chip-on' : 'chip'}
                  aria-pressed={shown.includes(i)}
                  onClick={() => toggleValue(i)}
                >
                  {h}
                </button>
              ))}
            </div>
            {!single ? <span className="hint">Pick one or more columns to plot.</span> : null}
          </div>

          <div className="chart-toggles">
            {round ? null : (
              <label className="row">
                <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
                Grid
              </label>
            )}
            <label className="row">
              <input type="checkbox" checked={showLegend} onChange={(e) => setShowLegend(e.target.checked)} />
              Legend
            </label>
            <label className="row">
              <input type="checkbox" checked={showValues} onChange={(e) => setShowValues(e.target.checked)} />
              Value labels
            </label>
          </div>
        </aside>
      </div>

      <SendTo from="chart" text={svg} />
    </ToolLayout>
  )
}
