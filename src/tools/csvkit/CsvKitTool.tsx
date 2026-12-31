import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { detectDelimiter, type Table } from '../../lib/table'
import {
  DELIMITER_LABELS,
  fromTable,
  mergeColumns,
  parseDelimited,
  serializeDelimited,
  splitColumn,
  tidyRows,
  toTable,
  validateDelimited,
  type Delimiter,
  type IssueKind,
  type LineEnding,
  type QuoteStyle,
} from '../../lib/csvKit'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { useShareLink, within } from '../../lib/shareLink'
import { useRemoval } from '../../lib/useRemoval'
import { showNumber } from '../../lib/numberStyle'

const MODE_IDS = ['convert', 'split', 'merge', 'validate', 'tidy'] as const
type Mode = (typeof MODE_IDS)[number]

const SAMPLE = `id;full name;city;phone
1;"Asha  Shah";Mumbai ; +91 98765 43210
2;Rohan Iyer;Pune;+91 91234 56789
3;"Khan; Maya";Delhi;
2;Rohan Iyer;Pune;+91 91234 56789
;;;
4;Kabir Patel;Mumbai`

const DELIMS: Delimiter[] = [',', ';', '\t', '|']
const EDIT_LIMIT = 1_000_000
const SHOW_LIMIT = 200_000
const PREVIEW_ROWS = 50

const ISSUE_LABELS: Record<IssueKind, string> = {
  ragged: 'Ragged rows',
  'empty-header': 'Empty headers',
  'duplicate-header': 'Duplicate headers',
  'unclosed-quote': 'Unclosed quotes',
  'stray-quote': 'Stray quotes',
  'text-after-quote': 'Text after quote',
  bom: 'BOM',
  'stray-bom': 'Stray BOM',
  'mixed-eol': 'Mixed line endings',
  type: 'Type warnings',
}

const isColumn = (n: number) => Number.isInteger(n) && n >= 0

export default function CsvKitTool() {
  const takeOut = useRemoval()
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'convert')
  const [text, setText] = useState(SAMPLE)
  useDraft('csvkit', text, setText)
  const [name, setName] = useState('data.csv')
  const [inDelim, setInDelim] = useState<'auto' | Delimiter>('auto')
  const [outDelim, setOutDelim] = useState<Delimiter>(',')
  const [quote, setQuote] = useState<QuoteStyle>('minimal')
  const [eol, setEol] = useState<LineEnding>('lf')
  const [bom, setBom] = useState(false)
  const [splitCol, setSplitCol] = useState(1)
  const [splitSep, setSplitSep] = useState(' ')
  const [splitRegex, setSplitRegex] = useState(false)
  const [splitParts, setSplitParts] = useState(2)
  const [splitNames, setSplitNames] = useState('first_name, last_name')
  const [splitKeep, setSplitKeep] = useState(false)
  const [splitTrim, setSplitTrim] = useState(true)

  const [mergeCols, setMergeCols] = useState<number[]>([1, 2])
  const [mergeSep, setMergeSep] = useState(', ')
  const [mergeName, setMergeName] = useState('merged')
  const [mergeKeep, setMergeKeep] = useState(true)
  const [mergeSkip, setMergeSkip] = useState(true)

  const [tidy, setTidy] = useState({ trim: true, collapseSpaces: true, dropEmptyRows: true, dedupe: false })
  useShareLink({
    text: [text, setText],
    inDelim: [inDelim, setInDelim, ['auto', ',', ';', '\t', '|']],
    outDelim: [outDelim, setOutDelim, [',', ';', '\t', '|']],
    quote: [quote, setQuote, ['minimal', 'all']],
    eol: [eol, setEol, ['lf', 'crlf']],
    bom: [bom, setBom],
    splitCol: [splitCol, setSplitCol, isColumn],
    splitSep: [splitSep, setSplitSep],
    splitRegex: [splitRegex, setSplitRegex],
    splitParts: [splitParts, setSplitParts, within(2, 50)],
    splitNames: [splitNames, setSplitNames],
    splitKeep: [splitKeep, setSplitKeep],
    splitTrim: [splitTrim, setSplitTrim],
    mergeCols: [mergeCols, setMergeCols, (columns) => columns.every(isColumn)],
    mergeSep: [mergeSep, setMergeSep],
    mergeName: [mergeName, setMergeName],
    mergeKeep: [mergeKeep, setMergeKeep],
    mergeSkip: [mergeSkip, setMergeSkip],
    tidy: [tidy, setTidy],
  })
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
    else if (payload.files?.[0]) void load(payload.files)
  })

  const delimiter: Delimiter = useMemo(() => {
    if (inDelim !== 'auto') return inDelim
    const found = detectDelimiter(text.replace(/^\uFEFF/, ''))
    return (DELIMS as string[]).includes(found) ? (found as Delimiter) : ','
  }, [text, inDelim])

  const parsed = useMemo(() => parseDelimited(text, delimiter), [text, delimiter])
  const table: Table = useMemo(() => toTable(parsed.rows), [parsed])

  const load = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    setText(await file.text())
    setName(file.name)
    setInDelim('auto')
  }

  const result = useMemo((): { rows: string[][]; note: string } | { error: string } | null => {
    try {
      if (mode === 'convert')
        return {
          rows: parsed.rows,
          note: `${showNumber(Math.max(0, parsed.rows.length - 1))} rows + header`,
        }
      if (mode === 'split') {
        const names = splitNames
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean)
        const next = splitColumn(table, {
          column: splitCol,
          separator: splitSep,
          regex: splitRegex,
          parts: splitParts,
          names,
          keepOriginal: splitKeep,
          trim: splitTrim,
        })
        return { rows: fromTable(next), note: `${next.headers.length} columns` }
      }
      if (mode === 'merge') {
        const next = mergeColumns(table, {
          columns: [...mergeCols].sort((a, b) => a - b),
          separator: mergeSep,
          name: mergeName,
          keepOriginals: mergeKeep,
          skipEmpty: mergeSkip,
        })
        return { rows: fromTable(next), note: `${next.headers.length} columns` }
      }
      if (mode === 'tidy') {
        const out = tidyRows(parsed.rows, tidy)
        const parts = [
          `${showNumber(out.trimmed)} cells cleaned`,
          `${showNumber(out.emptyRemoved)} empty rows removed`,
          ...(tidy.dedupe ? [`${showNumber(out.duplicatesRemoved)} duplicates removed`] : []),
        ]
        return { rows: out.rows, note: parts.join(', ') }
      }
      return null
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Could not do that.' }
    }
  }, [
    mode,
    parsed,
    table,
    splitCol,
    splitSep,
    splitRegex,
    splitParts,
    splitNames,
    splitKeep,
    splitTrim,
    mergeCols,
    mergeSep,
    mergeName,
    mergeKeep,
    mergeSkip,
    tidy,
  ])

  const output = useMemo(
    () => (result && 'rows' in result ? serializeDelimited(result.rows, { delimiter: outDelim, quote, eol, bom }) : ''),
    [result, outDelim, quote, eol, bom],
  )

  const validation = useMemo(
    () => (mode === 'validate' ? validateDelimited(text, delimiter) : null),
    [mode, text, delimiter],
  )

  const download = () => {
    const ext = outDelim === '\t' ? 'tsv' : 'csv'
    const base = name.replace(/\.[^.]+$/, '') || 'data'
    void downloadNamed(
      new Blob([output], { type: ext === 'tsv' ? 'text/tab-separated-values' : 'text/csv' }),
      `${base}-${mode === 'convert' ? 'converted' : mode}.${ext}`,
    )
  }

  const columnOptions = table.headers.map((h, i) => (
    <option key={i} value={i}>
      {h || `Column ${i + 1}`}
    </option>
  ))

  return (
    <ToolLayout title="CSV utilities" lede="Split or merge columns, change the delimiter, validate, and tidy.">
      <DropZone
        accept=".csv,.tsv,.txt,.psv,text/csv,text/tab-separated-values,text/plain"
        label="Drop a CSV or TSV file, or edit the text below."
        onFiles={(files) => void load(files)}
      />
      {text.length > EDIT_LIMIT ? (
        <p className="banner">
          {name} is {(text.length / 1_000_000).toFixed(1)} MB of text, too large to edit here. Every tab still works on
          the whole file.{' '}
          <button type="button" className="btn btn-sm" onClick={() => takeOut(text, setText, '')}>
            Clear
          </button>
        </p>
      ) : (
        <label className="field">
          <span>Input</span>
          <textarea
            className="code-area"
            rows={8}
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      )}
      <div className="row csk-row">
        <label className="field">
          <span>Input delimiter</span>
          <select
            className="text-input"
            value={inDelim}
            onChange={(e) => setInDelim(e.target.value as 'auto' | Delimiter)}
          >
            <option value="auto">Auto ({DELIMITER_LABELS[delimiter].toLowerCase()})</option>
            {DELIMS.map((d) => (
              <option key={d} value={d}>
                {DELIMITER_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
        <div className="pill-row">
          <span className="pill">
            <strong>{showNumber(table.rows.length)}</strong> rows
          </span>
          <span className="pill">
            <strong>{table.headers.length}</strong> columns
          </span>
          <span className="pill">
            {parsed.eol === 'none' ? 'One line' : `${parsed.eol.toUpperCase()} line endings`}
          </span>
          {parsed.bom ? <span className="pill">BOM</span> : null}
        </div>
      </div>

      <div className="doc-seg doc-seg-sm">
        <Segmented
          label="Task"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'convert', label: 'Delimiter' },
            { value: 'split', label: 'Split column' },
            { value: 'merge', label: 'Merge columns' },
            { value: 'validate', label: 'Validate' },
            { value: 'tidy', label: 'Tidy' },
          ]}
        />
      </div>

      {mode === 'convert' ? (
        <p className="hint">
          Rewrites the file with the output settings below. Quotes, delimiters inside cells, and line breaks inside
          cells are kept.
        </p>
      ) : null}

      {mode === 'split' ? (
        <div className="csk-panel">
          <div className="split">
            <label className="field">
              <span>Column</span>
              <select className="text-input" value={splitCol} onChange={(e) => setSplitCol(Number(e.target.value))}>
                {columnOptions}
              </select>
            </label>
            <label className="field">
              <span>{splitRegex ? 'Pattern' : 'Separator'}</span>
              <input
                className="text-input"
                value={splitSep}
                placeholder={splitRegex ? '\\s*[,/]\\s*' : 'space, comma, dash…'}
                onChange={(e) => setSplitSep(e.target.value)}
              />
            </label>
            <label className="field">
              <span>New columns</span>
              <input
                className="text-input"
                type="number"
                min={2}
                max={50}
                value={splitParts}
                onChange={(e) => setSplitParts(Math.max(2, Math.min(50, Number(e.target.value) || 2)))}
              />
            </label>
            <label className="field">
              <span>Names (comma-separated)</span>
              <input className="text-input" value={splitNames} onChange={(e) => setSplitNames(e.target.value)} />
            </label>
          </div>
          <div className="row csk-switches">
            <Switch label="Regular expression" checked={splitRegex} onChange={setSplitRegex} />
            <Switch label="Keep original column" checked={splitKeep} onChange={setSplitKeep} />
            <Switch label="Trim pieces" checked={splitTrim} onChange={setSplitTrim} />
          </div>
          <p className="hint">The last new column keeps whatever is left after the earlier splits.</p>
        </div>
      ) : null}

      {mode === 'merge' ? (
        <div className="csk-panel">
          <fieldset className="csk-cols">
            <legend>Columns to merge, left to right</legend>
            {table.headers.map((h, i) => (
              <label className="switch" key={i}>
                <input
                  type="checkbox"
                  checked={mergeCols.includes(i)}
                  onChange={(e) =>
                    setMergeCols((prev) => (e.target.checked ? [...prev, i] : prev.filter((c) => c !== i)))
                  }
                />
                {h || `Column ${i + 1}`}
              </label>
            ))}
          </fieldset>
          <div className="split">
            <label className="field">
              <span>Separator</span>
              <input className="text-input" value={mergeSep} onChange={(e) => setMergeSep(e.target.value)} />
            </label>
            <label className="field">
              <span>New column name</span>
              <input className="text-input" value={mergeName} onChange={(e) => setMergeName(e.target.value)} />
            </label>
          </div>
          <div className="row csk-switches">
            <Switch label="Keep original columns" checked={mergeKeep} onChange={setMergeKeep} />
            <Switch label="Skip empty cells" checked={mergeSkip} onChange={setMergeSkip} />
          </div>
        </div>
      ) : null}

      {mode === 'tidy' ? (
        <div className="row csk-switches csk-panel">
          <Switch label="Trim cells" checked={tidy.trim} onChange={(v) => setTidy((t) => ({ ...t, trim: v }))} />
          <Switch
            label="Collapse inner spaces"
            checked={tidy.collapseSpaces}
            onChange={(v) => setTidy((t) => ({ ...t, collapseSpaces: v }))}
          />
          <Switch
            label="Remove empty rows"
            checked={tidy.dropEmptyRows}
            onChange={(v) => setTidy((t) => ({ ...t, dropEmptyRows: v }))}
          />
          <Switch
            label="Remove duplicate rows"
            checked={tidy.dedupe}
            onChange={(v) => setTidy((t) => ({ ...t, dedupe: v }))}
          />
        </div>
      ) : null}

      {mode === 'validate' && validation ? (
        <section className="csk-panel" aria-label="Validation results">
          <h2 className="csk-heading">
            {validation.total
              ? `${showNumber(validation.total)} issue${validation.total === 1 ? '' : 's'}`
              : 'No issues found'}
          </h2>
          <p className="hint">
            {showNumber(validation.records)} records after the header, {validation.columns} columns.
          </p>
          {validation.total ? (
            <>
              <div className="pill-row">
                {(Object.entries(validation.counts) as [IssueKind, number][]).map(([kind, count]) => (
                  <span className="pill" data-tone="warn" key={kind}>
                    {ISSUE_LABELS[kind]} <strong>{showNumber(count)}</strong>
                  </span>
                ))}
              </div>
              <ol className="csk-issues">
                {validation.issues.map((issue, i) => (
                  <li key={i}>{issue.message}</li>
                ))}
              </ol>
              {validation.total > validation.issues.length ? (
                <p className="hint">Showing the first {validation.issues.length} issues.</p>
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}

      {mode !== 'validate' ? (
        <>
          <fieldset className="csk-out">
            <legend>Output</legend>
            <div className="split">
              <label className="field">
                <span>Delimiter</span>
                <select
                  className="text-input"
                  value={outDelim}
                  onChange={(e) => setOutDelim(e.target.value as Delimiter)}
                >
                  {DELIMS.map((d) => (
                    <option key={d} value={d}>
                      {DELIMITER_LABELS[d]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Quotes</span>
                <select className="text-input" value={quote} onChange={(e) => setQuote(e.target.value as QuoteStyle)}>
                  <option value="minimal">Only when needed</option>
                  <option value="all">Every cell</option>
                </select>
              </label>
              <label className="field">
                <span>Line endings</span>
                <select className="text-input" value={eol} onChange={(e) => setEol(e.target.value as LineEnding)}>
                  <option value="lf">LF (macOS, Linux)</option>
                  <option value="crlf">CRLF (Windows)</option>
                </select>
              </label>
            </div>
            <Switch label="Add a UTF-8 BOM so Excel reads accents correctly" checked={bom} onChange={setBom} />
          </fieldset>

          {result && 'error' in result ? (
            <ErrorText>{result.error}</ErrorText>
          ) : result ? (
            <>
              <p className="hint">
                <strong>Preview</strong> · {result.note}
              </p>
              <Preview rows={result.rows} />
              <label className="field">
                <span>Result</span>
                <textarea
                  className="code-area"
                  rows={8}
                  readOnly
                  spellCheck={false}
                  value={output.length > SHOW_LIMIT ? output.slice(0, SHOW_LIMIT) : output}
                />
              </label>
              {output.length > SHOW_LIMIT ? (
                <p className="hint">Showing the first 200,000 characters. The download has everything.</p>
              ) : null}
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={download} disabled={!output}>
                  Download .{outDelim === '\t' ? 'tsv' : 'csv'}
                </button>
                <button type="button" className="btn" onClick={() => void copy(output)} disabled={!output}>
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </ToolLayout>
  )
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function Preview({ rows }: { rows: string[][] }) {
  if (!rows.length) return null
  const [head, ...body] = rows
  return (
    <div className="table-wrap csk-preview">
      <table className="data-table">
        <caption className="visually-hidden">Result preview</caption>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.slice(0, PREVIEW_ROWS).map((row, r) => (
            <tr key={r}>
              {head.map((_, c) => (
                <td key={c}>{row[c] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
