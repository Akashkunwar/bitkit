import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { useCopied } from '../../lib/useCopied'
import { certificateText, CODE_SNIPPET, CODE_WORDS, codeScore, nextWord } from '../../lib/codetype'
import { useQueryMode } from '../../lib/useQueryMode'

const MODE_IDS = ['code', 'game', 'certificate'] as const
type Mode = (typeof MODE_IDS)[number]

const SNIPPETS = [
  CODE_SNIPPET,
  'function add(a, b) {\n  return a + b\n}',
  'const names = users\n  .filter((u) => u.active)\n  .map((u) => u.name)',
  'for (const item of list) {\n  if (!item) continue\n  total += item.price\n}',
]

export default function CodeTypeTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'code')
  const [snippetIndex, setSnippetIndex] = useState(0)
  const [typed, setTyped] = useState('')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [finishedAt, setFinishedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [index, setIndex] = useState(0)
  const [guess, setGuess] = useState('')
  const [hits, setHits] = useState(0)
  const [name, setName] = useState('Asha')
  const [wpm, setWpm] = useState(40)
  const [accuracy, setAccuracy] = useState(98)
  const { copied, copy } = useCopied()
  const word = useMemo(() => nextWord(CODE_WORDS, index).word, [index])
  const certificate = certificateText({ name, wpm, accuracy })

  const snippet = SNIPPETS[snippetIndex]
  const matched = codeScore(snippet, typed)
  const done = typed === snippet
  const running = startedAt !== null && finishedAt === null

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [running])

  const elapsed = startedAt === null ? 0 : ((finishedAt ?? now) - startedAt) / 1000
  const speed = elapsed > 1 ? Math.round(matched / 5 / (elapsed / 60)) : 0
  const accuracyNow = typed.length ? Math.round((matched / typed.length) * 100) : 100

  const restart = (next = snippetIndex) => {
    setSnippetIndex(next)
    setTyped('')
    setStartedAt(null)
    setFinishedAt(null)
  }

  const onType = (value: string) => {
    const stamp = Date.now()
    if (startedAt === null && value) setStartedAt(stamp)
    setNow(stamp)
    setTyped(value)
    setFinishedAt(value === snippet ? stamp : null)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Tab' || event.shiftKey) return
    event.preventDefault()
    const area = event.currentTarget
    const { selectionStart, selectionEnd } = area
    const value = typed.slice(0, selectionStart) + '  ' + typed.slice(selectionEnd)
    onType(value)
    requestAnimationFrame(() => area.setSelectionRange(selectionStart + 2, selectionStart + 2))
  }

  return (
    <ToolLayout title="Code typing" lede="Type a snippet, a word at a time, or fill in a certificate.">
      <Segmented
        label="Mode"
        value={mode}
        options={[
          { value: 'code', label: 'Code' },
          { value: 'game', label: 'Words' },
          { value: 'certificate', label: 'Certificate' },
        ]}
        onChange={setMode}
      />
      {mode === 'code' ? (
        <div className="split">
          <section className="panel">
            <span className="field-label">Snippet</span>
            <pre className="code-area codetype-target" aria-label="Snippet to type">
              {Array.from(snippet).map((char, i) => {
                const state =
                  i >= typed.length ? (i === typed.length ? 'cursor' : 'todo') : typed[i] === char ? 'ok' : 'bad'
                return (
                  <span key={i} className="codetype-char" data-state={state}>
                    {char === '\n' ? (state === 'bad' || state === 'cursor' ? '↵\n' : '\n') : char}
                  </span>
                )
              })}
            </pre>
            <label className="field">
              <span>Type it here</span>
              <textarea
                className="code-area codetype-wrap"
                rows={Math.max(4, snippet.split('\n').length + 1)}
                value={typed}
                placeholder="Start typing. Tab inserts two spaces."
                onChange={(e) => onType(e.target.value)}
                onKeyDown={onKeyDown}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
              />
            </label>
            <div className="row">
              <button type="button" className="btn" onClick={() => restart()} disabled={!typed}>
                Restart
              </button>
              <button type="button" className="btn" onClick={() => restart((snippetIndex + 1) % SNIPPETS.length)}>
                Next snippet
              </button>
            </div>
          </section>
          <aside className="panel">
            <div className="stat-grid codetype-stats">
              <div className="stat" data-tone={done ? 'accent' : undefined}>
                <span className="stat-label">Matched</span>
                <span className="stat-value">
                  {matched} / {snippet.length}
                </span>
              </div>
              <div className="stat">
                <span className="stat-label">Accuracy</span>
                <span className="stat-value">{accuracyNow}%</span>
              </div>
              <div className="stat">
                <span className="stat-label">Speed</span>
                <span className="stat-value">{speed} wpm</span>
              </div>
              <div className="stat">
                <span className="stat-label">Time</span>
                <span className="stat-value">{elapsed.toFixed(0)} s</span>
              </div>
            </div>
            <div className="codetype-progress" aria-hidden="true">
              <span style={{ width: `${(matched / snippet.length) * 100}%` }} />
            </div>
            <p className={done ? 'status-ok' : 'hint'} role="status">
              {done
                ? 'Done. Every character matches.'
                : 'Red marks a character that does not match. The timer starts on your first key.'}
            </p>
          </aside>
        </div>
      ) : null}
      {mode === 'game' ? (
        <div className="panel codetype-game">
          <span className="field-label">Type this word</span>
          <p className="codetype-word">{word}</p>
          <input
            className="text-input"
            value={guess}
            aria-label="Type the word"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => {
              const value = e.target.value
              if (value.trim() === word) {
                setHits((n) => n + 1)
                setIndex((n) => n + 1)
                setGuess('')
                return
              }
              setGuess(value)
            }}
          />
          <div className="row codetype-game-foot">
            <span className="pill">
              <strong>{hits}</strong> {hits === 1 ? 'word' : 'words'}
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setIndex((n) => n + 1)
                setGuess('')
              }}
            >
              Skip
            </button>
          </div>
        </div>
      ) : null}
      {mode === 'certificate' ? (
        <div className="split">
          <section className="panel">
            <label className="field">
              <span>Name</span>
              <input className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="grid-2 grid-fields">
              <label className="field">
                <span>Words per minute</span>
                <input
                  className="text-input"
                  type="number"
                  min={0}
                  value={wpm}
                  onChange={(e) => setWpm(Number(e.target.value))}
                />
              </label>
              <label className="field">
                <span>Accuracy (%)</span>
                <input
                  className="text-input"
                  type="number"
                  min={0}
                  max={100}
                  value={accuracy}
                  onChange={(e) => setAccuracy(Number(e.target.value))}
                />
              </label>
            </div>
          </section>
          <aside className="panel">
            <label className="field">
              <span>Certificate</span>
              <textarea className="code-area codetype-wrap" rows={6} readOnly value={certificate} />
            </label>
            <button type="button" className="btn btn-primary" onClick={() => void copy(certificate, 'cert')}>
              {copied === 'cert' ? 'Copied' : 'Copy certificate'}
            </button>
          </aside>
        </div>
      ) : null}
    </ToolLayout>
  )
}
