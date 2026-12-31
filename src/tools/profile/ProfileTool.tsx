import { useCallback, useEffect, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { announce } from '../../lib/announce'
import { useI18n } from '../../lib/i18n'
import { downloadNamed } from '../../lib/download'
import { formatQuantity } from '../../lib/formula'
import { useHandoff } from '../../lib/useHandoff'
import { detectDelimiter, workbookFromFile, type Table } from '../../lib/table'
import { parseDelimited, toTable } from '../../lib/csvKit'
import {
  formatBytes,
  Profiler,
  profileToJson,
  profileToMarkdown,
  type Chart,
  type ColumnProfile,
  type Profile,
} from '../../lib/profile'
import { useDraft } from '../../lib/drafts'
import { showNumber } from '../../lib/numberStyle'

const SAMPLE = `order_id,customer,email,amount,paid,placed_on,city
1001,Asha Shah,asha@example.com,1250.00,yes,2024-03-04,Mumbai
1002,Rohan Iyer,rohan@example.com,420.50,yes,2024-03-05,Pune
1003,Maya Khan,,9800.00,no,2024-03-05,Delhi
1004,Kabir Patel,kabir@example.com,310.00,yes,2024-03-07,Mumbai
1005,Asha Shah,asha@example.com,1250.00,yes,2024-03-04,Mumbai
1006,Neha Rao,neha@example,560.75,yes,2024-03-09,
1007,Vikram Das,vikram@example.com,475.00,yes,2024-03-10,Chennai
1008,Isha Gupta,isha@example.com,515.25,no,2024-03-12,Pune`

const CHUNK = 5000

type Source = { name: string; table: Table; bytes: number | null }

const pct = (value: number) => `${value.toFixed(value < 10 && value > 0 ? 1 : 0)}%`

const SAMPLE_NAME = 'sample.csv'

export default function ProfileTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [text, setText] = useState(SAMPLE)
  useDraft('profile', text, setText)
  const [source, setSource] = useState<Source | null>(null)
  const [sheets, setSheets] = useState<{ name: string; table: Table }[] | null>(null)
  const [sheet, setSheet] = useState('')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useRef(0)

  const profileSource = useCallback(async (next: Source) => {
    const id = run.current + 1
    run.current = id
    setSource(next)
    setProfile(null)
    setError(null)
    setProgress(0)
    const { headers, rows } = next.table
    if (!headers.length) {
      setProfile(null)
      setProgress(null)
      setError('No columns found. The first row should hold the column names.')
      return
    }
    const profiler = new Profiler(headers)
    for (let i = 0; i < rows.length; i += CHUNK) {
      profiler.add(rows.slice(i, i + CHUNK))
      setProgress(Math.min(1, (i + CHUNK) / Math.max(1, rows.length)))
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (run.current !== id) return
    }
    if (run.current !== id) return
    setProfile(profiler.finish())
    setProgress(null)
  }, [])

  // After the progress bar has gone, or its last step would be heard instead.
  useEffect(() => {
    if (!profile || !source || source.name === SAMPLE_NAME) return
    const rows = source.table.rows.length
    announce(L(`Profiled ${rows} rows.`, `${rows} पंक्तियों की जाँच पूरी हुई।`))
    // Said once for each table, not again in another language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile])

  const fromText = useCallback(
    async (raw: string, name: string, bytes: number | null) => {
      setProgress(0)
      // Let the progress state paint before a large parse.
      await new Promise((resolve) => setTimeout(resolve, 0))
      const parsed = parseDelimited(raw, detectDelimiter(raw.replace(/^\uFEFF/, '')))
      await profileSource({ name, table: toTable(parsed.rows), bytes })
    },
    [profileSource],
  )

  useEffect(() => {
    void fromText(SAMPLE, SAMPLE_NAME, null)
    return () => {
      run.current += 1
    }
  }, [fromText])

  useHandoff((payload) => {
    if (payload.text) {
      setText(payload.text)
      setSheets(null)
      void fromText(payload.text, 'pasted.csv', null)
    } else if (payload.files?.length) {
      void load(payload.files)
    }
  })

  const load = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    setError(null)
    try {
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        setProgress(0)
        const book = await workbookFromFile(file)
        if (!book.length) throw new Error('That workbook has no sheets.')
        setSheets(book)
        setSheet(book[0].name)
        await profileSource({ name: `${file.name} · ${book[0].name}`, table: book[0].table, bytes: file.size })
      } else {
        setSheets(null)
        const raw = await file.text()
        await fromText(raw, file.name, file.size)
      }
    } catch (err) {
      setProgress(null)
      setError(err instanceof Error ? err.message : 'Could not read that file.')
    }
  }

  const exportAs = (kind: 'json' | 'md') => {
    if (!profile || !source) return
    const base = source.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-') || 'data'
    const body = kind === 'json' ? profileToJson(profile, source.name) : profileToMarkdown(profile, source.name)
    void downloadNamed(
      new Blob([body], { type: kind === 'json' ? 'application/json' : 'text/markdown' }),
      `${base}-profile.${kind}`,
    )
  }

  const size = source?.bytes ?? profile?.approxBytes ?? 0

  return (
    <ToolLayout title="CSV profiler" lede="Column types, statistics, gaps, and outliers for a CSV or sheet.">
      <DropZone
        accept=".csv,.tsv,.txt,.xlsx,text/csv,text/tab-separated-values"
        label="Drop a CSV, TSV, or .xlsx file."
        hint="The delimiter is detected. Large files are read in chunks."
        onFiles={(files) => void load(files)}
      />
      <details className="prf-paste">
        <summary>Paste data instead</summary>
        <label className="field">
          <span>CSV or TSV text</span>
          <textarea className="code-area" rows={7} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setSheets(null)
            void fromText(text, 'pasted.csv', null)
          }}
        >
          Profile pasted text
        </button>
      </details>

      {sheets && sheets.length > 1 ? (
        <label className="field">
          <span>Sheet</span>
          <select
            className="text-input"
            value={sheet}
            onChange={(e) => {
              const found = sheets.find((s) => s.name === e.target.value)
              if (!found) return
              setSheet(found.name)
              const file = source?.name.split(' · ')[0] ?? 'workbook.xlsx'
              void profileSource({ name: `${file} · ${found.name}`, table: found.table, bytes: source?.bytes ?? null })
            }}
          >
            {sheets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {error ? <ErrorText>{error}</ErrorText> : null}

      {progress != null && source && source.name !== SAMPLE_NAME ? (
        <JobProgress label={L('Profiling the table', 'टेबल की जाँच चल रही है')} value={progress} />
      ) : null}

      {profile && source ? (
        <>
          <h2 className="prf-heading">{source.name}</h2>
          <div className="stat-grid">
            <Stat label="Rows" value={showNumber(profile.rows)} />
            <Stat label="Columns" value={showNumber(profile.columns)} />
            <Stat label="Duplicate rows" value={showNumber(profile.duplicateRows)} />
            <Stat label="Empty rows" value={showNumber(profile.emptyRows)} />
            <Stat label={source.bytes == null ? 'Size (approx.)' : 'File size'} value={formatBytes(size)} />
          </div>
          <div className="row prf-actions">
            <button type="button" className="btn" onClick={() => exportAs('json')}>
              Download JSON
            </button>
            <button type="button" className="btn" onClick={() => exportAs('md')}>
              Download Markdown
            </button>
          </div>
          <p className="hint">
            Types need 90% of filled cells to agree, otherwise the column is mixed. Quartiles use the inclusive method
            (Excel QUARTILE.INC); outliers sit beyond 1.5 × IQR. Dates like 03/04/2024 are read day first.
          </p>
          <div className="prf-grid">
            {profile.profiles.map((col) => (
              <ColumnCard key={col.index} col={col} rows={profile.rows} />
            ))}
          </div>
        </>
      ) : null}
    </ToolLayout>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  )
}

function ColumnCard({ col, rows }: { col: ColumnProfile; rows: number }) {
  const n = col.numeric
  const lines: [string, string][] = [
    ['Filled', showNumber(col.nonEmpty)],
    ['Missing', `${showNumber(col.missing)} (${pct(col.missingPct)})`],
    ['Unique', `${showNumber(col.unique)}${col.uniqueCapped ? '+' : ''}`],
  ]
  if (n) {
    lines.push(
      ['Min', formatQuantity(n.min)],
      ['Max', formatQuantity(n.max)],
      ['Mean', formatQuantity(n.mean)],
      ['Median', formatQuantity(n.median)],
      ['Std dev', n.stdev == null ? '—' : formatQuantity(n.stdev)],
      ['Q1 / Q3', `${formatQuantity(n.q1)} / ${formatQuantity(n.q3)}`],
      ['Outliers', showNumber(n.outliers)],
    )
  }
  if (col.dates) lines.push(['From', col.dates.min], ['To', col.dates.max])
  if (!n && col.nonEmpty)
    lines.push(['Length', `${col.length.min}–${col.length.max}, avg ${col.length.mean.toFixed(1)}`])

  return (
    <section className="prf-card" aria-labelledby={`prf-col-${col.index}`}>
      <div className="prf-card-head">
        <h3 id={`prf-col-${col.index}`} title={col.name}>
          {col.name}
        </h3>
        <span className="pill" data-type={col.type}>
          {col.type}
          {col.type !== 'empty' ? <strong>{Math.round(col.confidence * 100)}%</strong> : null}
        </span>
      </div>
      {col.chart ? <MiniChart chart={col.chart} name={col.name} /> : null}
      <dl className="prf-stats">
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {n && n.outlierExamples.length ? (
        <p className="hint prf-note">
          Beyond {formatQuantity(n.lowFence)} to {formatQuantity(n.highFence)}:{' '}
          {n.outlierExamples.map((v) => formatQuantity(v)).join(', ')}
        </p>
      ) : null}
      {col.type === 'mixed' ? (
        <p className="hint prf-note">
          {Object.entries(col.kinds)
            .sort((a, b) => b[1] - a[1])
            .map(([kind, count]) => `${kind} ${showNumber(count)}`)
            .join(' · ')}
        </p>
      ) : null}
      {col.top.length ? (
        <>
          <h4 className="prf-sub">Top values</h4>
          <ol className="prf-top">
            {col.top.map((item) => (
              <li key={item.value}>
                <span className="prf-top-bar" style={{ width: `${(item.count / Math.max(1, rows)) * 100}%` }} />
                <span className="prf-top-value" title={item.value}>
                  {item.value}
                </span>
                <span className="prf-top-count">{showNumber(item.count)}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </section>
  )
}

function MiniChart({ chart, name }: { chart: Chart; name: string }) {
  const values = chart.kind === 'histogram' ? chart.bins : chart.items.map((item) => item.count)
  const max = Math.max(1, ...values)
  const w = 100
  const h = 32
  const gap = values.length > 10 ? 0.6 : 2
  const bar = (w - gap * (values.length - 1)) / values.length
  const label =
    chart.kind === 'histogram'
      ? `Histogram of ${name} in ${values.length} bins`
      : `Counts of the top ${values.length} values of ${name}`
  const edge = (v: number) =>
    chart.kind === 'histogram' && chart.date ? new Date(v).toISOString().slice(0, 10) : formatQuantity(v)
  return (
    <figure className="prf-chart">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
        {values.map((v, i) => {
          const height = v ? Math.max(1, (v / max) * h) : 0
          return <rect key={i} x={i * (bar + gap)} y={h - height} width={bar} height={height} rx={0.4} />
        })}
      </svg>
      {chart.kind === 'histogram' ? (
        <figcaption>
          <span>{edge(chart.min)}</span>
          <span>{edge(chart.max)}</span>
        </figcaption>
      ) : null}
    </figure>
  )
}
