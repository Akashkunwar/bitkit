import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { STARTERS, buildDocument, isConsoleMessage, type ConsoleLevel, type PlaygroundCode } from '../../lib/playground'

type Lang = keyof PlaygroundCode
type Layout = 'side' | 'stacked'
type Entry = { id: number; level: Exclude<ConsoleLevel, 'clear'>; text: string }
type Saved = PlaygroundCode & { autoRun?: boolean; layout?: Layout }

const STORAGE_KEY = 'bitkit.playground.v1'
const MAX_ENTRIES = 500
const LANGS: { value: Lang; label: string }[] = [
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'js', label: 'JavaScript' },
]

function loadSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<Saved>
    if (typeof data.html !== 'string' || typeof data.css !== 'string' || typeof data.js !== 'string') return null
    return data as Saved
  } catch {
    return null
  }
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function parentOrigin(): string {
  const origin = window.location.origin
  return origin && origin !== 'null' ? origin : '*'
}

export default function PlaygroundTool() {
  const [saved] = useState(loadSaved)
  const [code, setCode] = useState<PlaygroundCode>(() =>
    saved ? { html: saved.html, css: saved.css, js: saved.js } : STARTERS[0].code,
  )
  const [lang, setLang] = useState<Lang>('html')
  const [layout, setLayout] = useState<Layout>(saved?.layout ?? 'side')
  const [autoRun, setAutoRun] = useState(saved?.autoRun ?? true)
  const [srcDoc, setSrcDoc] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const frameRef = useRef<HTMLIFrameElement>(null)
  const tokenRef = useRef('')
  const nextId = useRef(0)
  const escaped = useRef(false)
  const autoId = useId()
  const editorId = useId()

  const run = useCallback(() => {
    const token = newToken()
    tokenRef.current = token
    setEntries([])
    setSrcDoc(buildDocument(code, { token, origin: parentOrigin() }))
  }, [code])

  // First run, and debounced auto-run after edits.
  const ranOnce = useRef(false)
  useEffect(() => {
    if (!ranOnce.current) {
      ranOnce.current = true
      run()
      return undefined
    }
    if (!autoRun) return undefined
    const timer = window.setTimeout(run, 700)
    return () => window.clearTimeout(timer)
  }, [run, autoRun])

  // Keep the draft.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...code, autoRun, layout }))
      } catch {
        // Storage can be full or blocked; the draft just is not kept.
      }
    }, 400)
    return () => window.clearTimeout(timer)
  }, [code, autoRun, layout])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!frameRef.current || event.source !== frameRef.current.contentWindow) return
      if (!isConsoleMessage(event.data, tokenRef.current)) return
      const { level, text } = event.data
      if (level === 'clear') {
        setEntries([])
        return
      }
      const safeLevel = level === 'info' || level === 'warn' || level === 'error' || level === 'debug' ? level : 'log'
      nextId.current += 1
      const entry: Entry = { id: nextId.current, level: safeLevel, text }
      setEntries((prev) => (prev.length >= MAX_ENTRIES ? [...prev.slice(1), entry] : [...prev, entry]))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useHandoff((payload) => {
    const text = payload.text
    if (!text) return
    const looksHtml = /^\s*</.test(text)
    setCode((prev) => (looksHtml ? { ...prev, html: text } : { ...prev, js: text }))
    setLang(looksHtml ? 'html' : 'js')
  })

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      escaped.current = true
      return
    }
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) {
      escaped.current = false
      return
    }
    if (escaped.current) {
      // Esc then Tab leaves the editor, so the keyboard is never trapped.
      escaped.current = false
      return
    }
    event.preventDefault()
    const el = event.currentTarget
    const { selectionStart: start, selectionEnd: end, value } = el
    if (event.shiftKey) {
      const lineStart = value.lastIndexOf('\n', start - 1) + 1
      const remove = value.startsWith('  ', lineStart) ? 2 : value.startsWith(' ', lineStart) ? 1 : 0
      if (!remove) return
      el.setRangeText('', lineStart, lineStart + remove, 'preserve')
      el.setSelectionRange(Math.max(lineStart, start - remove), Math.max(lineStart, end - remove))
    } else {
      el.setRangeText('  ', start, end, 'end')
    }
    const next = el.value
    setCode((prev) => ({ ...prev, [lang]: next }))
  }

  const loadStarter = (id: string) => {
    const starter = STARTERS.find((s) => s.id === id)
    if (!starter) return
    setCode(starter.code)
    setLang('html')
  }

  const reset = () => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Nothing to clear.
    }
    setCode(STARTERS[0].code)
    setLang('html')
  }

  const download = () => {
    const html = buildDocument(code)
    void downloadNamed(new Blob([html], { type: 'text/html' }), 'playground.html')
  }

  const errors = entries.filter((e) => e.level === 'error').length

  return (
    <ToolLayout title="Code playground" lede="HTML, CSS, and JavaScript in a sandboxed frame, with a console.">
      <div className="toolbar dv2-pgbar">
        <div className="toolbar-group">
          <button type="button" className="btn btn-primary" onClick={run}>
            Run
          </button>
          <label className="dv2-check" htmlFor={autoId}>
            <input id={autoId} type="checkbox" checked={autoRun} onChange={(e) => setAutoRun(e.target.checked)} />
            Auto-run
          </label>
        </div>
        <div className="toolbar-group">
          <label className="dv2-inline-field">
            <span>Example</span>
            <select className="text-input" value="" onChange={(e) => loadStarter(e.target.value)}>
              <option value="" disabled>
                Load…
              </option>
              {STARTERS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn" onClick={reset}>
            Reset
          </button>
          <button type="button" className="btn" onClick={download}>
            Download HTML
          </button>
        </div>
      </div>

      <div className="dv2-pg" data-layout={layout}>
        <div className="dv2-pgcol">
          <div className="row dv2-pghead">
            <Segmented label="Editor" hideLabel value={lang} onChange={setLang} options={LANGS} />
            <span className="dv2-grow" />
            <Segmented
              label="Layout"
              hideLabel
              value={layout}
              onChange={setLayout}
              options={[
                { value: 'side', label: 'Side by side', title: 'Editor beside the preview' },
                { value: 'stacked', label: 'Stacked', title: 'Editor above the preview' },
              ]}
            />
          </div>
          <label className="visually-hidden" htmlFor={editorId}>
            {LANGS.find((l) => l.value === lang)?.label} code
          </label>
          <textarea
            id={editorId}
            className="code-area dv2-editor"
            value={code[lang]}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            onKeyDown={onKeyDown}
            onChange={(e) => {
              const value = e.target.value
              setCode((prev) => ({ ...prev, [lang]: value }))
            }}
          />
          <p className="hint">Tab indents and Shift+Tab outdents. Press Esc, then Tab, to move on.</p>
        </div>

        <div className="dv2-pgcol">
          <iframe
            ref={frameRef}
            className="dv2-frame"
            title="Preview"
            sandbox="allow-scripts allow-modals"
            srcDoc={srcDoc}
          />
          <div className="dv2-console">
            <div className="row dv2-consolehead">
              <h2 className="dv2-h dv2-grow">
                Console
                {entries.length ? (
                  <span className="dv2-count">
                    {entries.length}
                    {errors ? `, ${errors} ${errors === 1 ? 'error' : 'errors'}` : ''}
                  </span>
                ) : null}
              </h2>
              <button type="button" className="btn btn-sm" onClick={() => setEntries([])}>
                Clear console
              </button>
            </div>
            <ol className="dv2-log" role="log" aria-live="polite">
              {entries.length ? (
                entries.map((e) => (
                  <li key={e.id} data-level={e.level}>
                    <span className="dv2-level">{e.level}</span>
                    <pre>{e.text}</pre>
                  </li>
                ))
              ) : (
                <li className="dv2-empty">Nothing logged yet.</li>
              )}
            </ol>
          </div>
        </div>
      </div>

      <p className="hint">
        Code runs in an isolated frame that cannot see this page, its cookies, or its storage. Scripts you write can
        still reach the network like any web page. The draft is kept in this browser only.
      </p>
    </ToolLayout>
  )
}
