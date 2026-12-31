import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { parseExactJson, stringifyExact } from '../../lib/exactJson'
import {
  diffJson,
  escapeJsonString,
  flattenJson,
  inferSchema,
  parseJsonSequence,
  previewValue,
  unescapeJsonString,
  unflattenJson,
  type ArrayStyle,
  type DiffSummary,
} from '../../lib/jsonkit'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'

const TABS = ['schema', 'flatten', 'escape', 'diff'] as const
type Tab = (typeof TABS)[number]

const SCHEMA_SAMPLE = `{"id": 1, "email": "asha@example.com", "joined": "2025-04-01", "tags": ["admin"], "manager": null}
{"id": 2, "email": "rohan@example.com", "joined": "2025-06-12", "tags": [], "manager": {"id": 1}}`

const FLAT_SAMPLE = `{
  "user": { "name": "Asha", "roles": ["admin", "editor"] },
  "orders": [{ "id": 7, "total": 499.5 }]
}`

const DIFF_LEFT = `{
  "name": "BitKit",
  "version": 1,
  "tags": ["local", "fast"],
  "owner": { "city": "Pune" }
}`

const DIFF_RIGHT = `{
  "owner": { "city": "Mumbai", "team": 4 },
  "tags": ["local"],
  "name": "BitKit",
  "version": 2
}`

type Result = { text: string; error: string | null }

function attempt(run: () => string): Result {
  try {
    return { text: run(), error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'That did not work.'
    return {
      text: '',
      error: message.startsWith('Unexpected') || message.includes('JSON at') ? `Not valid JSON. ${message}` : message,
    }
  }
}

function OutputBox({ label, text, file, mime }: { label: string; text: string; file: string; mime: string }) {
  const { copied, copy } = useCopied()
  return (
    <>
      <label className="field">
        <span>{label}</span>
        <textarea className="code-area" rows={14} readOnly value={text} spellCheck={false} />
      </label>
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={!text} onClick={() => void copy(text)}>
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!text}
          onClick={() => void downloadNamed(new Blob([text], { type: mime }), file)}
        >
          Download
        </button>
      </div>
    </>
  )
}

function SchemaTab({ input, setInput }: { input: string; setInput: (value: string) => void }) {
  const [arrayAsSamples, setArrayAsSamples] = useState(false)
  const [title, setTitle] = useState('')
  useShareLink({ title: [title, setTitle], samples: [arrayAsSamples, setArrayAsSamples] })
  const result = useMemo(
    () =>
      attempt(() => {
        if (!input.trim()) return ''
        let samples = parseJsonSequence(input)
        if (arrayAsSamples && samples.length === 1 && Array.isArray(samples[0])) samples = samples[0] as unknown[]
        return JSON.stringify(inferSchema(samples, title.trim() || undefined), null, 2)
      }),
    [input, arrayAsSamples, title],
  )
  return (
    <div className="split dev-split">
      <section className="panel">
        <label className="field">
          <span>JSON samples</span>
          <textarea
            className="code-area"
            rows={12}
            value={input}
            spellCheck={false}
            onChange={(event) => setInput(event.target.value)}
          />
        </label>
        <p className="hint">One or more JSON documents, one per line or separated by blank lines.</p>
        {result.error ? <ErrorText>{result.error}</ErrorText> : null}
      </section>
      <aside className="panel">
        <label className="field">
          <span>Title (optional)</span>
          <input className="text-input" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="row dev-check jk-check">
          <input
            type="checkbox"
            checked={arrayAsSamples}
            onChange={(event) => setArrayAsSamples(event.target.checked)}
          />
          Treat a top-level array as a list of samples
        </label>
        <OutputBox label="JSON Schema (2020-12)" text={result.text} file="schema.json" mime="application/schema+json" />
        <p className="hint">
          A key is required when every sample has it. Formats are added only when every string agrees: email, date,
          date-time, uri, or uuid. Check the result before you rely on it.
        </p>
      </aside>
    </div>
  )
}

function FlattenTab() {
  const [input, setInput] = useState(FLAT_SAMPLE)
  useDraft('jsonkit:flatten', input, setInput)
  const [direction, setDirection] = useState<'flatten' | 'unflatten'>('flatten')
  const [style, setStyle] = useState<ArrayStyle>('dot')
  useShareLink({
    input: [input, setInput],
    direction: [direction, setDirection, ['flatten', 'unflatten']],
    style: [style, setStyle, ['dot', 'bracket']],
  })
  const result = useMemo(
    () =>
      attempt(() => {
        if (!input.trim()) return ''
        const value = parseExactJson(input)
        const out = direction === 'flatten' ? flattenJson(value, style) : unflattenJson(value, style)
        return stringifyExact(out, 2)
      }),
    [input, direction, style],
  )
  return (
    <div className="split dev-split">
      <section className="panel">
        <label className="field">
          <span>{direction === 'flatten' ? 'Nested JSON' : 'Flat JSON object'}</span>
          <textarea
            className="code-area"
            rows={12}
            value={input}
            spellCheck={false}
            onChange={(event) => setInput(event.target.value)}
          />
        </label>
        {result.error ? <ErrorText>{result.error}</ErrorText> : null}
      </section>
      <aside className="panel">
        <Segmented
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'flatten', label: 'Flatten' },
            { value: 'unflatten', label: 'Unflatten' },
          ]}
        />
        <Segmented
          label="Array paths"
          value={style}
          onChange={setStyle}
          options={[
            { value: 'dot', label: 'a.0.b' },
            { value: 'bracket', label: 'a[0].b' },
          ]}
        />
        <div className="row jk-check">
          <button
            type="button"
            className="btn btn-sm"
            disabled={!result.text}
            onClick={() => {
              setInput(result.text)
              setDirection(direction === 'flatten' ? 'unflatten' : 'flatten')
            }}
          >
            Swap and reverse
          </button>
        </div>
        <OutputBox
          label={direction === 'flatten' ? 'Flat object' : 'Nested JSON'}
          text={result.text}
          file={direction === 'flatten' ? 'flat.json' : 'nested.json'}
          mime="application/json"
        />
        <p className="hint">
          Keys that contain dots or brackets cannot be told apart from paths when you unflatten. Empty objects and
          arrays are kept as values.
        </p>
      </aside>
    </div>
  )
}

function EscapeTab() {
  const [input, setInput] = useState('Line one\nShe said "hi"\tthen left.')
  useDraft('jsonkit:escape', input, setInput)
  const [direction, setDirection] = useState<'escape' | 'unescape'>('escape')
  const [quotes, setQuotes] = useState(true)
  useShareLink({
    input: [input, setInput],
    direction: [direction, setDirection, ['escape', 'unescape']],
    quotes: [quotes, setQuotes],
  })
  const result = useMemo(
    () =>
      attempt(() => {
        if (!input) return ''
        return direction === 'escape' ? escapeJsonString(input, quotes) : unescapeJsonString(input)
      }),
    [input, direction, quotes],
  )
  return (
    <div className="split dev-split">
      <section className="panel">
        <label className="field">
          <span>{direction === 'escape' ? 'Text' : 'JSON string literal'}</span>
          <textarea
            className="code-area"
            rows={10}
            value={input}
            spellCheck={false}
            onChange={(event) => setInput(event.target.value)}
          />
        </label>
        {result.error ? <ErrorText>{result.error}</ErrorText> : null}
      </section>
      <aside className="panel">
        <Segmented
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'escape', label: 'Text to literal' },
            { value: 'unescape', label: 'Literal to text' },
          ]}
        />
        {direction === 'escape' ? (
          <label className="row dev-check jk-check">
            <input type="checkbox" checked={quotes} onChange={(event) => setQuotes(event.target.checked)} />
            Wrap in double quotes
          </label>
        ) : (
          <p className="hint">The outer quotes are optional. Raw line breaks are read as \n.</p>
        )}
        <OutputBox
          label={direction === 'escape' ? 'JSON string literal' : 'Text'}
          text={result.text}
          file={direction === 'escape' ? 'escaped.txt' : 'text.txt'}
          mime="text/plain"
        />
      </aside>
    </div>
  )
}

function DiffTab() {
  const [left, setLeft] = useState(DIFF_LEFT)
  const [right, setRight] = useState(DIFF_RIGHT)
  useShareLink({ left: [left, setLeft], right: [right, setRight] })
  useDraft('jsonkit:diff', { left, right }, (saved) => {
    setLeft(saved.left)
    setRight(saved.right)
  })
  const { copied, copy } = useCopied()
  const result = useMemo((): { diff: DiffSummary | null; error: string | null } => {
    let a: unknown
    let b: unknown
    try {
      a = parseExactJson(left)
    } catch {
      return { diff: null, error: 'The first JSON does not parse.' }
    }
    try {
      b = parseExactJson(right)
    } catch {
      return { diff: null, error: 'The second JSON does not parse.' }
    }
    return { diff: diffJson(a, b), error: null }
  }, [left, right])

  const report = useMemo(() => {
    if (!result.diff) return ''
    return result.diff.entries
      .map((entry) => {
        if (entry.kind === 'added') return `+ ${entry.path}: ${previewValue(entry.after, 400)}`
        if (entry.kind === 'removed') return `- ${entry.path}: ${previewValue(entry.before, 400)}`
        return `~ ${entry.path}: ${previewValue(entry.before, 400)} → ${previewValue(entry.after, 400)}`
      })
      .join('\n')
  }, [result.diff])

  return (
    <>
      <div className="grid-2">
        <label className="field">
          <span>Before</span>
          <textarea
            className="code-area"
            rows={10}
            value={left}
            spellCheck={false}
            onChange={(event) => setLeft(event.target.value)}
          />
        </label>
        <label className="field">
          <span>After</span>
          <textarea
            className="code-area"
            rows={10}
            value={right}
            spellCheck={false}
            onChange={(event) => setRight(event.target.value)}
          />
        </label>
      </div>
      {result.error ? <ErrorText>{result.error}</ErrorText> : null}
      {result.diff ? (
        <section className="panel">
          <div className="panel-title">
            <h2>Differences</h2>
            <button type="button" className="btn btn-sm" disabled={!report} onClick={() => void copy(report)}>
              {copied ? 'Copied' : 'Copy as text'}
            </button>
          </div>
          <div className="pill-row" aria-live="polite">
            <span className="pill">
              <strong>{result.diff.added}</strong> added
            </span>
            <span className="pill">
              <strong>{result.diff.removed}</strong> removed
            </span>
            <span className="pill">
              <strong>{result.diff.changed}</strong> changed
            </span>
          </div>
          {result.diff.entries.length ? (
            <div className="table-wrap">
              <table className="simple-table jk-diff">
                <thead>
                  <tr>
                    <th scope="col">Change</th>
                    <th scope="col">Path</th>
                    <th scope="col">Before</th>
                    <th scope="col">After</th>
                  </tr>
                </thead>
                <tbody>
                  {result.diff.entries.map((entry, index) => (
                    <tr key={`${entry.path}-${index}`} data-kind={entry.kind}>
                      <td>{entry.kind === 'added' ? 'Added' : entry.kind === 'removed' ? 'Removed' : 'Changed'}</td>
                      <td>
                        <code>{entry.path}</code>
                      </td>
                      <td>
                        <code>{previewValue(entry.before)}</code>
                      </td>
                      <td>
                        <code>{previewValue(entry.after)}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="status-ok">The two documents are the same once key order is ignored.</p>
          )}
          <p className="hint">Key order is ignored. Array items are compared by position.</p>
        </section>
      ) : null}
    </>
  )
}

export default function JsonKitTool() {
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'schema')
  const [schemaInput, setSchemaInput] = useState(SCHEMA_SAMPLE)
  useDraft('jsonkit', schemaInput, setSchemaInput)
  useShareLink({ schema: [schemaInput, setSchemaInput] })
  useHandoff((payload) => {
    if (payload.text) {
      setSchemaInput(payload.text)
      setTab('schema')
    }
  })
  return (
    <ToolLayout title="JSON utilities" lede="Schema from a sample, flatten, escape, and a diff that ignores key order.">
      <div className="dev-seg">
        <Segmented
          label="Tool"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'schema', label: 'Schema' },
            { value: 'flatten', label: 'Flatten' },
            { value: 'escape', label: 'Escape' },
            { value: 'diff', label: 'Semantic diff' },
          ]}
        />
      </div>
      {tab === 'schema' ? <SchemaTab input={schemaInput} setInput={setSchemaInput} /> : null}
      {tab === 'flatten' ? <FlattenTab /> : null}
      {tab === 'escape' ? <EscapeTab /> : null}
      {tab === 'diff' ? <DiffTab /> : null}
    </ToolLayout>
  )
}
