import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import {
  asciiTable,
  extensionsForMime,
  gitCommands,
  httpHeaders,
  matches,
  mimeForExtension,
  mimeRows,
} from '../../lib/devRef'
import { parseUserAgent } from '../../lib/userAgent'

const TABS = ['git', 'headers', 'mime', 'ascii', 'ua'] as const
type Tab = (typeof TABS)[number]

function Search({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        type="search"
        value={value}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

function Count({ shown, total }: { shown: number; total: number }) {
  return <p className="hint">{shown === total ? `${total} entries.` : `${shown} of ${total} entries.`}</p>
}

function GitTab() {
  const [q, setQ] = useState('')
  const all = gitCommands()
  const rows = all.filter((r) => matches(q, r.command, r.does, r.example, r.group))
  const { copied, copy } = useCopied()
  return (
    <section className="panel stack dev-panel">
      <Search label="Search commands" value={q} onChange={setQ} />
      <Count shown={rows.length} total={all.length} />
      <div className="table-wrap dv2-tall">
        <table className="data-table dv2-ref dv2-cards">
          <thead>
            <tr>
              <th scope="col">Command</th>
              <th scope="col">What it does</th>
              <th scope="col">Example</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.command}>
                <td className="dv2-mono">{r.command}</td>
                <td>
                  {r.does} <span className="dv2-tag">{r.group}</span>
                </td>
                <td>
                  <button
                    type="button"
                    className="dv2-codebtn"
                    title="Copy example"
                    aria-label={`Copy example: ${r.example}`}
                    onClick={() => void copy(r.example, r.command)}
                  >
                    <code>{r.example}</code>
                    {copied === r.command ? <span className="dv2-tag">Copied</span> : null}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Press an example to copy it.</p>
    </section>
  )
}

function HeadersTab() {
  const [q, setQ] = useState('')
  const [side, setSide] = useState<'all' | 'Request' | 'Response'>('all')
  const all = httpHeaders()
  const rows = all.filter(
    (r) => (side === 'all' || r.side === side || r.side === 'Both') && matches(q, r.name, r.purpose, r.example),
  )
  return (
    <section className="panel stack dev-panel">
      <Search label="Search headers" value={q} onChange={setQ} />
      <Segmented
        label="Sent in"
        value={side}
        onChange={setSide}
        options={[
          { value: 'all', label: 'All' },
          { value: 'Request', label: 'Request' },
          { value: 'Response', label: 'Response' },
        ]}
      />
      <Count shown={rows.length} total={all.length} />
      <div className="table-wrap dv2-tall">
        <table className="data-table dv2-ref dv2-cards">
          <thead>
            <tr>
              <th scope="col">Header</th>
              <th scope="col">Sent in</th>
              <th scope="col">Purpose and example</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td className="dv2-mono">{r.name}</td>
                <td>{r.side}</td>
                <td>
                  {r.purpose}
                  <code className="dv2-example">{r.example}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        For status codes like 404 or 503, use the HTTP status mode in <Link to="/codes">Codes</Link>.
      </p>
    </section>
  )
}

function MimeTab() {
  const [ext, setExt] = useState('webp')
  const [type, setType] = useState('image/jpeg')
  const [q, setQ] = useState('')
  const all = mimeRows()
  const rows = all.filter((r) => matches(q, r.ext, r.type))
  const types = ext.trim() ? mimeForExtension(ext) : []
  const exts = type.trim() ? extensionsForMime(type) : []
  return (
    <section className="panel stack dev-panel">
      <div className="grid-2">
        <div className="stack">
          <label className="field">
            <span>Extension to type</span>
            <input
              className="text-input dv2-mono"
              value={ext}
              spellCheck={false}
              onChange={(e) => setExt(e.target.value)}
            />
          </label>
          <p className="dv2-answer">
            {ext.trim() ? types.length ? <code>{types.join(', ')}</code> : 'Not in this list.' : ' '}
          </p>
        </div>
        <div className="stack">
          <label className="field">
            <span>Type to extensions</span>
            <input
              className="text-input dv2-mono"
              value={type}
              spellCheck={false}
              onChange={(e) => setType(e.target.value)}
            />
          </label>
          <p className="dv2-answer">
            {type.trim() ? exts.length ? <code>{exts.map((e) => `.${e}`).join(' ')}</code> : 'Not in this list.' : ' '}
          </p>
        </div>
      </div>
      <Search label="Search all types" value={q} onChange={setQ} />
      <Count shown={rows.length} total={all.length} />
      <div className="table-wrap">
        <table className="data-table dv2-ref">
          <thead>
            <tr>
              <th scope="col">Extension</th>
              <th scope="col">Media type</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.ext}-${r.type}`}>
                <td className="dv2-mono">.{r.ext}</td>
                <td className="dv2-mono">{r.type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        Servers and browsers sometimes use other names for the same type. Where an extension has two, the first is the
        usual one.
      </p>
    </section>
  )
}

function AsciiTab() {
  const [q, setQ] = useState('')
  const all = asciiTable()
  const rows = all.filter((r) => {
    const t = q.trim()
    if (!t) return true
    if (/^\d+$/.test(t) && r.code === Number(t)) return true
    if (t.length === 1) return r.char === t
    return matches(t, r.char, r.name, r.hex, `0x${r.hex}`, r.html)
  })
  return (
    <section className="panel stack dev-panel">
      <Search label="Search by character, code, or name" value={q} onChange={setQ} />
      <Count shown={rows.length} total={all.length} />
      <div className="table-wrap dv2-tall">
        <table className="data-table dv2-ref dv2-ascii">
          <thead>
            <tr>
              <th scope="col">Dec</th>
              <th scope="col">Hex</th>
              <th scope="col">Oct</th>
              <th scope="col">Binary</th>
              <th scope="col">Char</th>
              <th scope="col">HTML</th>
              <th scope="col">Name</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code}>
                <td>{r.code}</td>
                <td className="dv2-mono">{r.hex}</td>
                <td className="dv2-mono">{r.oct}</td>
                <td className="dv2-mono">{r.bin}</td>
                <td className="dv2-mono dv2-char">{r.char}</td>
                <td className="dv2-mono">{r.html}</td>
                <td>{r.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

type UaData = { brands?: { brand: string; version: string }[]; mobile?: boolean; platform?: string }
type NavExtra = Navigator & { userAgentData?: UaData; deviceMemory?: number }

function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight, online: navigator.onLine })
  const [state, setState] = useState(read)
  useEffect(() => {
    const update = () => setState(read())
    window.addEventListener('resize', update)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return state
}

function features(): [string, boolean][] {
  const w = window as unknown as Record<string, unknown>
  const nav = navigator as unknown as Record<string, unknown>
  return [
    ['WebGL', typeof w.WebGLRenderingContext !== 'undefined'],
    ['WebGL2', typeof w.WebGL2RenderingContext !== 'undefined'],
    ['WebGPU', 'gpu' in navigator],
    ['WebCodecs', typeof w.VideoEncoder !== 'undefined'],
    ['WebAssembly', typeof WebAssembly === 'object'],
    ['Service Worker', 'serviceWorker' in navigator],
    ['Clipboard', typeof navigator.clipboard?.writeText === 'function'],
    ['Web Share', typeof nav.share === 'function'],
    ['File System Access', typeof w.showOpenFilePicker === 'function'],
    ['Secure context', window.isSecureContext],
  ]
}

function UaTab() {
  const nav = navigator as NavExtra
  const [ua, setUa] = useState(nav.userAgent)
  const info = useMemo(() => parseUserAgent(ua), [ua])
  const view = useViewport()
  const feats = useMemo(features, [])
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const brands = nav.userAgentData?.brands
    ?.filter((b) => !/not.?a.?brand/i.test(b.brand))
    .map((b) => `${b.brand} ${b.version}`)
    .join(', ')
  const details: [string, string][] = [
    ['Screen', `${screen.width} × ${screen.height}`],
    ['Device pixel ratio', String(window.devicePixelRatio)],
    ['Viewport', `${view.w} × ${view.h}`],
    ['Languages', (navigator.languages ?? [navigator.language]).join(', ')],
    ['Time zone', tz],
    ['Cookies', navigator.cookieEnabled ? 'Enabled' : 'Disabled'],
    ['Online', view.online ? 'Yes' : 'No'],
    ['CPU threads', navigator.hardwareConcurrency ? String(navigator.hardwareConcurrency) : 'Not exposed'],
    ['Device memory', nav.deviceMemory ? `About ${nav.deviceMemory} GB` : 'Not exposed'],
    ['Touch points', String(navigator.maxTouchPoints ?? 0)],
    ['Colour scheme', window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'Dark' : 'Light'],
    ['Reduced motion', window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'Requested' : 'No preference'],
  ]
  if (brands) details.push(['Client hints brands', brands])
  if (nav.userAgentData?.platform) details.push(['Client hints platform', nav.userAgentData.platform])

  return (
    <section className="panel stack dev-panel">
      <label className="field">
        <span>User agent string</span>
        <textarea
          className="code-area dv2-wrap"
          rows={3}
          value={ua}
          spellCheck={false}
          onChange={(e) => setUa(e.target.value)}
        />
      </label>
      <div className="row">
        <button type="button" className="btn btn-sm" onClick={() => setUa(nav.userAgent)}>
          Use this browser
        </button>
      </div>
      <dl className="dv2-facts">
        {(
          [
            ['Browser', `${info.browser}${info.browserVersion ? ` ${info.browserVersion}` : ''}`],
            ['Engine', `${info.engine}${info.engineVersion ? ` ${info.engineVersion}` : ''}`],
            ['Operating system', `${info.os}${info.osVersion ? ` ${info.osVersion}` : ''}`],
            ['Device type', info.device],
          ] as [string, string][]
        ).map(([label, value]) => (
          <div key={label} className="dv2-fact">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="hint">
        Browsers now freeze parts of this string (Windows 11 still says 10, and iPads can say Mac), so treat it as a
        hint.
      </p>
      <h2 className="dv2-h">This browser</h2>
      <dl className="dv2-facts">
        {details.map(([label, value]) => (
          <div key={label} className="dv2-fact">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="dv2-h3">Features</h3>
      <ul className="dv2-feats">
        {feats.map(([name, ok]) => (
          <li key={name} data-ok={ok}>
            <span className="status-dot" aria-hidden="true" />
            {name}: {ok ? 'available' : 'not available'}
          </li>
        ))}
      </ul>
      <p className="hint">These checks look for the API only. Nothing here is sent anywhere.</p>
    </section>
  )
}

export default function ReferenceTool() {
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'git')
  return (
    <ToolLayout title="Dev reference" lede="Git commands, HTTP headers, MIME types, ASCII, and this browser’s details.">
      <div className="dev-seg">
        <Segmented
          label="Reference"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'git', label: 'Git commands' },
            { value: 'headers', label: 'HTTP headers' },
            { value: 'mime', label: 'MIME types' },
            { value: 'ascii', label: 'ASCII' },
            { value: 'ua', label: 'User agent' },
          ]}
        />
      </div>
      {tab === 'git' ? <GitTab /> : null}
      {tab === 'headers' ? <HeadersTab /> : null}
      {tab === 'mime' ? <MimeTab /> : null}
      {tab === 'ascii' ? <AsciiTab /> : null}
      {tab === 'ua' ? <UaTab /> : null}
    </ToolLayout>
  )
}
