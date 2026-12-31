import { useCallback, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { triggerDownload } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { parseCsv } from '../../lib/textbench'
import { buildXlsx, readXlsx } from '../../lib/xlsx'
import { zipStore } from '../../lib/zip'
import { rowsToCsv, splitRows } from '../../lib/sheetSplit'
import { useI18n } from '../../lib/i18n'

const CSV = 'text/csv'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const partName = (index: number, kind: 'csv' | 'xlsx') => `part-${String(index + 1).padStart(2, '0')}.${kind}`

export default function SheetSplitTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [file, setFile] = useState<File | null>(null)
  const [rows, setRows] = useState<string[][]>([])
  const [perFile, setPerFile] = useState(100)
  const [header, setHeader] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const take = async (next: File) => {
    setError(null)
    setFile(next)
    try {
      if (next.name.toLowerCase().endsWith('.xlsx')) {
        setRows(await readXlsx(new Uint8Array(await next.arrayBuffer())))
      } else {
        setRows(parseCsv(await next.text()))
      }
    } catch (err) {
      setRows([])
      setError(err instanceof Error ? err.message : 'Could not read that sheet.')
    }
  }

  useHandoff((payload) => {
    const next = payload.files?.[0] ?? (payload.text ? new File([payload.text], 'sheet.csv', { type: CSV }) : null)
    if (next) void take(next)
  })

  const chunks = useMemo(() => (rows.length ? splitRows(rows, perFile, header) : []), [rows, perFile, header])

  // Building hundreds of Excel files takes a moment, so they are made when a tool is picked.
  const sample = useMemo(() => chunks.map((_, i) => new File([], partName(i, 'xlsx'), { type: XLSX })), [chunks])
  const makeParts = useCallback(
    async () => chunks.map((chunk, i) => new File([buildXlsx(chunk) as BlobPart], partName(i, 'xlsx'), { type: XLSX })),
    [chunks],
  )

  const save = (kind: 'csv' | 'xlsx') => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const files = chunks.map((chunk, index) => {
        const name = partName(index, kind)
        const data = kind === 'csv' ? new TextEncoder().encode(rowsToCsv(chunk)) : buildXlsx(chunk)
        return { name, data }
      })
      setDone(
        L(
          `Split into ${files.length} ${files.length === 1 ? 'file' : 'files'}.`,
          `${files.length} फ़ाइलों में बाँटा गया।`,
        ),
      )
      if (files.length === 1) {
        const type = kind === 'csv' ? CSV : XLSX
        triggerDownload(new Blob([files[0].data.slice().buffer as ArrayBuffer], { type }), files[0].name)
      } else {
        const zip = zipStore(files)
        triggerDownload(new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }), `split-${kind}.zip`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not split that sheet.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ToolLayout
      title="Sheet split"
      lede="Split a CSV or Excel sheet into smaller files. The header can repeat on each part."
    >
      <DropZone
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        label="Drop a CSV or .xlsx."
        hint="Excel reading uses the first sheet."
        onFiles={(files) => files[0] && void take(files[0])}
      />
      <section className="panel ssp-panel" aria-label="Split settings">
        <p className="hint ssp-meta">
          {file ? (
            <>
              <strong>{file.name}</strong> · {rows.length} row{rows.length === 1 ? '' : 's'}
            </>
          ) : (
            'No sheet loaded yet.'
          )}
        </p>
        <div className="ssp-controls">
          <label className="field">
            <span>Data rows per file</span>
            <input
              className="text-input"
              type="number"
              min={1}
              value={perFile}
              onChange={(e) => setPerFile(Math.max(1, Number(e.target.value) || 1))}
            />
          </label>
          <label className="row ssp-check">
            <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />
            Repeat the first row as a header
          </label>
        </div>
        {chunks.length ? (
          <p className="ssp-result">
            {chunks.length} file{chunks.length === 1 ? '' : 's'}
            {chunks.length > 1 ? ', downloaded together as a ZIP' : ''}
          </p>
        ) : null}
        <StatusText>{done}</StatusText>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <div className="row">
          {chunks.length ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save('csv')}>
              Download CSV
            </button>
          ) : null}
          {chunks.length ? (
            <button type="button" className="btn" disabled={busy} onClick={() => save('xlsx')}>
              Download Excel
            </button>
          ) : null}
        </div>
        <SendTo from="sheetsplit" files={sample} prepare={makeParts} />
      </section>
    </ToolLayout>
  )
}
