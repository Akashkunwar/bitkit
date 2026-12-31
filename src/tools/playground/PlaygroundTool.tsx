import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { STARTERS, buildDocument, isConsoleMessage, type ConsoleLevel, type PlaygroundCode } from '../../lib/playground'
import { useI18n } from '../../lib/i18n'
import { useShareLink, type ShareValue } from '../../lib/shareLink'
import { useDraft } from '../../lib/drafts'
import { useQueryMode } from '../../lib/useQueryMode'
import { useUndo } from '../../lib/undo'
import { useRemoval } from '../../lib/useRemoval'
import { SafePreview, type LookedAt } from './SafePreview'

type Lang = keyof PlaygroundCode
/** Code of your own to run, or somebody else's page to look at without running it. */
const USES = ['run', 'look'] as const
type Use = (typeof USES)[number]
type Layout = 'side' | 'stacked'
type Entry = { id: number; level: Exclude<ConsoleLevel, 'clear'>; text: string }
type Saved = PlaygroundCode & { autoRun?: boolean; layout?: Layout }

const STORAGE_KEY = 'bitkit.playground.v1'
const MAX_ENTRIES = 500
const STARTER_NAMES: Record<string, string> = {
  hello: 'नमस्ते',
  counter: 'गिनती',
  canvas: 'कैनवस',
  errors: 'कंसोल और गड़बड़ियाँ',
}
const NO_PAGE: LookedAt = { html: '', allowed: [] }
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
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [use, setUse] = useQueryMode<Use>(USES, 'run')
  const [page, setPage] = useState(NO_PAGE)
  const lookAt = (html: string) => setPage({ html, allowed: [] })
  useDraft('playground:page', page.html, lookAt)
  const [saved] = useState(loadSaved)
  const [code, setCode] = useState<PlaygroundCode>(() =>
    saved ? { html: saved.html, css: saved.css, js: saved.js } : STARTERS[0].code,
  )
  const [lang, setLang] = useState<Lang>('html')
  const [layout, setLayout] = useState<Layout>(saved?.layout ?? 'side')
  const [autoRun, setAutoRun] = useState(saved?.autoRun ?? true)
  /** `run` gives each run a new frame. A new page in the same one would add a step to the Back button. */
  const [frame, setFrame] = useState({ run: 0, doc: '' })
  const [entries, setEntries] = useState<Entry[]>([])
  const frameRef = useRef<HTMLIFrameElement>(null)
  const tokenRef = useRef('')
  const nextId = useRef(0)
  const escaped = useRef(false)
  const undo = useUndo()
  const takeOut = useRemoval()
  // Somebody else's code waits for Run, and the visitor's own kept code can come back.
  const adopt = (shared: PlaygroundCode) => {
    setCode(shared)
    setAutoRun(false)
    undo.push({
      label: L('Opened the code from the link', 'लिंक वाला कोड खुल गया'),
      undo: () => {
        setCode(code)
        setAutoRun(autoRun)
      },
    })
  }
  useShareLink<Record<string, ShareValue>>(
    // Only what is on show: a link to a page must not carry the visitor's own code along.
    use === 'look'
      ? { html: [page.html, (html) => lookAt(html as string)] }
      : { code: [code, (shared) => adopt(shared as PlaygroundCode)] },
  )
  const autoId = useId()
  const editorId = useId()

  const run = useCallback(() => {
    const token = newToken()
    tokenRef.current = token
    setEntries([])
    const doc = buildDocument(code, { token, origin: parentOrigin() })
    setFrame((last) => ({ run: last.run + 1, doc }))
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
    // It may be an email or a saved page. Running it would load whatever is in it before anybody said yes.
    if (/^\s*</.test(text)) {
      lookAt(text)
      setUse('look')
      return
    }
    setCode((prev) => ({ ...prev, js: text }))
    setLang('js')
    setUse('run')
  })

  const runPage = () => {
    setCode({ html: page.html, css: '', js: '' })
    setFrame({ run: 0, doc: '' })
    setEntries([])
    setLang('html')
    setUse('run')
    undo.push({
      label: L('Replaced the code in the playground', 'प्लेग्राउंड का कोड बदल गया'),
      undo: () => setCode(code),
    })
  }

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
    takeOut(code, setCode, starter.code, { label: L('Replaced the code', 'कोड बदल गया') })
    setLang('html')
  }

  const reset = () => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Nothing to clear.
    }
    takeOut(code, setCode, STARTERS[0].code, { label: L('Back to the first example', 'पहला उदाहरण लौट आया') })
    setLang('html')
  }

  const download = () => {
    const html = buildDocument(code)
    void downloadNamed(new Blob([html], { type: 'text/html' }), 'playground.html')
  }

  const errors = entries.filter((e) => e.level === 'error').length

  return (
    <ToolLayout
      title={L('Code playground', 'कोड प्लेग्राउंड')}
      lede={L(
        'Write HTML, CSS and JavaScript and see it run, or look at an email or a page without running it.',
        'HTML, CSS और JavaScript लिखें और चलते देखें, या किसी ईमेल या पेज को बिना चलाए देखें।',
      )}
    >
      <Segmented
        label={L('What to do', 'क्या करना है')}
        value={use}
        onChange={setUse}
        options={[
          { value: 'run', label: L('Write and run code', 'कोड लिखें और चलाएँ') },
          { value: 'look', label: L('Look at HTML safely', 'HTML सुरक्षित देखें') },
        ]}
      />
      {use === 'look' ? (
        <SafePreview page={page} onChange={setPage} onRun={runPage} onClear={() => takeOut(page, setPage, NO_PAGE)} />
      ) : (
        <>
          <div className="toolbar dv2-pgbar">
            <div className="toolbar-group">
              <button type="button" className="btn btn-primary" onClick={run}>
                {L('Run', 'चलाएँ')}
              </button>
              <label className="dv2-check" htmlFor={autoId}>
                <input id={autoId} type="checkbox" checked={autoRun} onChange={(e) => setAutoRun(e.target.checked)} />
                {L('Auto-run', 'अपने-आप चलाएँ')}
              </label>
            </div>
            <div className="toolbar-group">
              <label className="dv2-inline-field">
                <span>{L('Example', 'उदाहरण')}</span>
                <select className="text-input" value="" onChange={(e) => loadStarter(e.target.value)}>
                  <option value="" disabled>
                    {L('Load…', 'चुनें…')}
                  </option>
                  {STARTERS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {L(s.label, STARTER_NAMES[s.id] ?? s.label)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn" onClick={reset}>
                {L('Reset', 'रीसेट')}
              </button>
              <button type="button" className="btn" onClick={download}>
                {L('Download HTML', 'HTML डाउनलोड करें')}
              </button>
            </div>
          </div>

          <div className="dv2-pg" data-layout={layout}>
            <div className="dv2-pgcol">
              <div className="row dv2-pghead">
                <Segmented label={L('Editor', 'एडिटर')} hideLabel value={lang} onChange={setLang} options={LANGS} />
                <span className="dv2-grow" />
                <div className="dv2-layoutpick">
                  <Segmented
                    label={L('Layout', 'लेआउट')}
                    hideLabel
                    value={layout}
                    onChange={setLayout}
                    options={[
                      {
                        value: 'side',
                        label: L('Side by side', 'साथ-साथ'),
                        title: L('Editor beside the preview', 'एडिटर प्रीव्यू के बगल में'),
                      },
                      {
                        value: 'stacked',
                        label: L('Stacked', 'ऊपर-नीचे'),
                        title: L('Editor above the preview', 'एडिटर प्रीव्यू के ऊपर'),
                      },
                    ]}
                  />
                </div>
              </div>
              <label className="visually-hidden" htmlFor={editorId}>
                {L(
                  `${LANGS.find((l) => l.value === lang)?.label} code`,
                  `${LANGS.find((l) => l.value === lang)?.label} कोड`,
                )}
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
              <p className="hint for-keys">
                {L(
                  'Tab indents and Shift+Tab outdents. Press Esc, then Tab, to move on.',
                  'Tab से पंक्ति अंदर और Shift+Tab से बाहर खिसकती है। आगे बढ़ने के लिए Esc, फिर Tab दबाएँ।',
                )}
              </p>
            </div>

            <div className="dv2-pgcol">
              <iframe
                key={frame.run}
                ref={frameRef}
                className="dv2-frame"
                title={L('Preview', 'प्रीव्यू')}
                sandbox="allow-scripts allow-modals"
                srcDoc={frame.doc}
              />
              <div className="dv2-console">
                <div className="row dv2-consolehead">
                  <h2 className="dv2-h dv2-grow">
                    {L('Console', 'कंसोल')}
                    {entries.length ? (
                      <span className="dv2-count">
                        {entries.length}
                        {errors ? L(`, ${errors} ${errors === 1 ? 'error' : 'errors'}`, `, ${errors} गड़बड़ी`) : ''}
                      </span>
                    ) : null}
                  </h2>
                  <button type="button" className="btn btn-sm" onClick={() => setEntries([])}>
                    {L('Clear console', 'कंसोल साफ़ करें')}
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
                    <li className="dv2-empty">{L('Nothing logged yet.', 'अभी कोई संदेश नहीं।')}</li>
                  )}
                </ol>
              </div>
            </div>
          </div>

          <p className="hint">
            {L(
              'Code runs in an isolated frame that cannot see this page, its cookies, or its storage. Scripts you write can still reach the network like any web page. The draft is kept in this browser only.',
              'कोड एक अलग फ़्रेम में चलता है जो इस पेज, उसकी कुकी या स्टोरेज को नहीं देख सकता। आपकी स्क्रिप्ट फिर भी किसी भी वेब पेज की तरह इंटरनेट से जुड़ सकती है। ड्राफ़्ट सिर्फ़ इसी ब्राउज़र में रहता है।',
            )}
          </p>
        </>
      )}
    </ToolLayout>
  )
}
