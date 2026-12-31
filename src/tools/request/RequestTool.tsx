import { useMemo, useState, useRef } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import {
  buildRequest,
  generate,
  parseCurl,
  TARGETS,
  type BuilderBodyKind,
  type RequestSpec,
  type Target,
} from '../../lib/request'
import { useQueryMode } from '../../lib/useQueryMode'
import { useShareLink, type ShareField } from '../../lib/shareLink'
import { useRemoval } from '../../lib/useRemoval'

const MODE_IDS = ['curl', 'build'] as const
type Mode = (typeof MODE_IDS)[number]
type Pair = { key: string; value: string }

const SAMPLE = `curl 'https://api.example.com/v1/orders?status=open' \\
  -H 'Authorization: Bearer YOUR_TOKEN' \\
  -H 'Content-Type: application/json' \\
  --data-raw '{"item":"Notebook","quantity":2,"gift":false}'`

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

function PairRows({
  label,
  rows,
  onChange,
  keyLabel,
  valueLabel,
}: {
  label: string
  rows: Pair[]
  onChange: (rows: Pair[]) => void
  keyLabel: string
  valueLabel: string
}) {
  const takeOut = useRemoval()
  const latest = useRef(rows)
  latest.current = rows
  const update = (index: number, patch: Partial<Pair>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  return (
    <fieldset className="rq-pairs">
      <legend>{label}</legend>
      {rows.map((row, index) => (
        <div className="rq-pair" key={index}>
          <input
            className="text-input"
            aria-label={`${keyLabel} ${index + 1}`}
            placeholder={keyLabel}
            value={row.key}
            spellCheck={false}
            onChange={(event) => update(index, { key: event.target.value })}
          />
          <input
            className="text-input"
            aria-label={`${valueLabel} ${index + 1}`}
            placeholder={valueLabel}
            value={row.value}
            spellCheck={false}
            onChange={(event) => update(index, { value: event.target.value })}
          />
          <button
            type="button"
            className="btn btn-sm"
            aria-label={`Remove ${keyLabel.toLowerCase()} ${index + 1}`}
            onClick={() =>
              takeOut(
                rows,
                (change) => onChange(change(latest.current)),
                rows.filter((_, i) => i !== index),
                { name: row.key },
              )
            }
          >
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => onChange([...rows, { key: '', value: '' }])}>
        Add {keyLabel.toLowerCase()}
      </button>
    </fieldset>
  )
}

/** Names and values as plain rows, which is what a link can carry. */
const pairsField = (pairs: Pair[], set: (pairs: Pair[]) => void): ShareField<string[][]> => [
  pairs.map(({ key, value }) => [key, value]),
  (rows) => set(rows.map(([key = '', value = '']) => ({ key, value }))),
  (rows) => rows.length <= 200,
]

export default function RequestTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'curl')
  const [target, setTarget] = useState<Target>('fetch')
  const [command, setCommand] = useState(SAMPLE)
  const [method, setMethod] = useState('POST')
  const [url, setUrl] = useState('https://api.example.com/v1/items')
  const [params, setParams] = useState<Pair[]>([{ key: 'page', value: '1' }])
  const [headers, setHeaders] = useState<Pair[]>([{ key: 'Accept', value: 'application/json' }])
  const [bodyKind, setBodyKind] = useState<BuilderBodyKind>('json')
  const [json, setJson] = useState('{\n  "name": "Asha",\n  "active": true\n}')
  const [form, setForm] = useState<Pair[]>([{ key: 'name', value: 'Asha' }])
  const [raw, setRaw] = useState('')
  useShareLink({
    target: [target, setTarget, TARGETS.map((entry) => entry.id)],
    command: [command, setCommand],
    method: [method, setMethod, METHODS],
    url: [url, setUrl],
    params: pairsField(params, setParams),
    headers: pairsField(headers, setHeaders),
    bodyKind: [bodyKind, setBodyKind, ['none', 'json', 'form', 'raw']],
    json: [json, setJson],
    form: pairsField(form, setForm),
    raw: [raw, setRaw],
  })
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    if (payload.text) {
      setCommand(payload.text)
      setMode('curl')
    }
  })

  const parsed = useMemo((): { spec: RequestSpec | null; error: string | null } => {
    try {
      if (mode === 'curl') return { spec: parseCurl(command), error: null }
      return { spec: buildRequest({ method, url, params, headers, bodyKind, json, form, raw }), error: null }
    } catch (err) {
      return { spec: null, error: err instanceof Error ? err.message : 'Could not read that request.' }
    }
  }, [mode, command, method, url, params, headers, bodyKind, json, form, raw])

  const activeTarget: Target = mode === 'curl' && target === 'curl' ? 'fetch' : target
  const code = useMemo(() => (parsed.spec ? generate(parsed.spec, activeTarget) : ''), [parsed.spec, activeTarget])
  const curlLine = useMemo(
    () => (mode === 'build' && parsed.spec ? generate(parsed.spec, 'curl') : ''),
    [mode, parsed.spec],
  )

  const targets = mode === 'curl' ? TARGETS.filter((item) => item.id !== 'curl') : TARGETS

  return (
    <ToolLayout title="Convert curl to code" lede="Turn a curl command into fetch, Axios, HTTPie, or Python, and back.">
      <div className="rq-head">
        <Segmented
          label="Start from"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'curl', label: 'A curl command' },
            { value: 'build', label: 'Build a request' },
          ]}
        />
        <p className="hint">Nothing is sent. This page only reads your command and writes code.</p>
      </div>

      <div className="rq-grid">
        <div className="rq-col">
          <section className="panel rq-panel">
            {mode === 'curl' ? (
              <label className="field">
                <span>curl command</span>
                <textarea
                  className="code-area"
                  rows={8}
                  value={command}
                  spellCheck={false}
                  onChange={(event) => setCommand(event.target.value)}
                />
              </label>
            ) : (
              <>
                <div className="rq-url">
                  <label className="field">
                    <span>Method</span>
                    <select className="text-input" value={method} onChange={(event) => setMethod(event.target.value)}>
                      {METHODS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>URL</span>
                    <input
                      className="text-input"
                      value={url}
                      spellCheck={false}
                      inputMode="url"
                      onChange={(event) => setUrl(event.target.value)}
                    />
                  </label>
                </div>
                <PairRows
                  label="Query parameters"
                  rows={params}
                  onChange={setParams}
                  keyLabel="Name"
                  valueLabel="Value"
                />
                <PairRows label="Headers" rows={headers} onChange={setHeaders} keyLabel="Header" valueLabel="Value" />
                <div className="dev-seg">
                  <Segmented
                    label="Body"
                    value={bodyKind}
                    onChange={setBodyKind}
                    options={[
                      { value: 'none', label: 'None' },
                      { value: 'json', label: 'JSON' },
                      { value: 'form', label: 'Form' },
                      { value: 'raw', label: 'Raw' },
                    ]}
                  />
                </div>
                {bodyKind === 'json' ? (
                  <label className="field">
                    <span>JSON body</span>
                    <textarea
                      className="code-area"
                      rows={6}
                      value={json}
                      spellCheck={false}
                      onChange={(event) => setJson(event.target.value)}
                    />
                  </label>
                ) : null}
                {bodyKind === 'form' ? (
                  <PairRows label="Form fields" rows={form} onChange={setForm} keyLabel="Field" valueLabel="Value" />
                ) : null}
                {bodyKind === 'raw' ? (
                  <label className="field">
                    <span>Raw body</span>
                    <textarea
                      className="code-area"
                      rows={6}
                      value={raw}
                      spellCheck={false}
                      onChange={(event) => setRaw(event.target.value)}
                    />
                  </label>
                ) : null}
                {bodyKind === 'raw' ? (
                  <p className="hint">Sent as text/plain unless you add a Content-Type header.</p>
                ) : null}
              </>
            )}
            {parsed.error ? <ErrorText>{parsed.error}</ErrorText> : null}
            {parsed.spec?.warnings.length ? (
              <ul className="rq-warnings">
                {parsed.spec.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}
          </section>

          {curlLine ? (
            <section className="panel rq-panel">
              <div className="panel-title">
                <h2>curl</h2>
                <button type="button" className="btn btn-sm" onClick={() => void copy(curlLine, 'curl')}>
                  {copied === 'curl' ? 'Copied' : 'Copy curl'}
                </button>
              </div>
              <textarea className="code-area" rows={6} readOnly value={curlLine} aria-label="curl command" />
            </section>
          ) : null}
        </div>

        <section className="panel rq-panel">
          <h2>Code</h2>
          <div className="dev-seg">
            <Segmented
              label="Language"
              value={activeTarget}
              onChange={setTarget}
              options={targets.map((item) => ({ value: item.id, label: item.label }))}
            />
          </div>
          <textarea
            className="code-area"
            rows={16}
            readOnly
            value={code}
            aria-label={`${TARGETS.find((item) => item.id === activeTarget)?.label ?? ''} code`}
          />
          <div className="row rq-actions">
            <button type="button" className="btn btn-primary" disabled={!code} onClick={() => void copy(code, 'code')}>
              {copied === 'code' ? 'Copied' : 'Copy code'}
            </button>
          </div>
          <p className="hint">
            Files named with @ are left as paths. Basic auth becomes the header each client expects. The code is not run
            or checked against the server.
          </p>
        </section>
      </div>
    </ToolLayout>
  )
}
