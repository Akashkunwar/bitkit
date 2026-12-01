import { useEffect, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { triggerDownload } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import {
  emptyRegexResult,
  escapeRegex,
  extractMatches,
  splitByHits,
  valuesToCsv,
  type RegexResult,
} from '../../lib/regex'
import { REGEX_LIBRARY } from '../../lib/regexLibrary'
import { disposeRegexWorker, runRegexSafely } from '../../lib/regexClient'

const SAMPLE = `BitKit keeps files on this device.
Contact: asha@example.com and rohan@kit.local
UTC unix 1710000000`

export default function RegexTool() {
  const [pattern, setPattern] = useState('[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}')
  const [flags, setFlags] = useState('gi')
  const [text, setText] = useState(SAMPLE)
  const [replace, setReplace] = useState('[$1]')
  const [libraryId, setLibraryId] = useState('')
  const [literal, setLiteral] = useState('price: $9.99 (approx.)')
  const [view, setView] = useState<'extract' | 'split'>('extract')
  const [group, setGroup] = useState(0)
  const [skipEmpty, setSkipEmpty] = useState(true)
  const { copied, copy } = useCopied()
  const chosen = REGEX_LIBRARY.find((item) => item.id === libraryId) ?? null
  const escapedLiteral = escapeRegex(literal)

  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
    else if (payload.files?.[0]) void payload.files[0].text().then(setText)
  })

  const [result, setResult] = useState<RegexResult>(() => emptyRegexResult(flags, text))
  const [running, setRunning] = useState(false)

  useEffect(() => {
    let live = true
    setRunning(true)
    void runRegexSafely(pattern, flags, text, replace).then((next) => {
      if (!live) return
      setResult(next)
      setRunning(false)
    })
    return () => {
      live = false
    }
  }, [pattern, flags, text, replace])

  useEffect(() => disposeRegexWorker, [])

  const groupCount = useMemo(() => result.hits.reduce((max, hit) => Math.max(max, hit.groups.length), 0), [result])
  const activeGroup = Math.min(group, groupCount)
  const extracted = useMemo(
    () => (result.error ? [] : extractMatches(result.hits, activeGroup, skipEmpty)),
    [result, activeGroup, skipEmpty],
  )
  const parts = useMemo(() => (result.error ? [] : splitByHits(text, result.hits)), [result, text])
  const capped = result.hits.length > 2000

  const highlighted = useMemo(() => {
    if (!text || result.error || !result.hits.length) return null
    const parts: { text: string; hit: boolean }[] = []
    let cursor = 0
    for (const hit of result.hits) {
      if (hit.index < cursor) continue
      if (hit.index > cursor) parts.push({ text: text.slice(cursor, hit.index), hit: false })
      parts.push({ text: hit.text, hit: true })
      cursor = hit.index + hit.text.length
    }
    if (cursor < text.length) parts.push({ text: text.slice(cursor), hit: false })
    return parts
  }, [text, result])

  return (
    <ToolLayout
      title="Regex tester"
      lede="Match, capture groups, and replace. The engine is this browser’s RegExp — no server, 2,000-match cap."
    >
      <div className="split">
        <section className="panel">
          <label className="field">
            <span>Common patterns</span>
            <select
              className="text-input"
              value={libraryId}
              onChange={(e) => {
                const item = REGEX_LIBRARY.find((entry) => entry.id === e.target.value)
                setLibraryId(e.target.value)
                if (item) {
                  setPattern(item.pattern)
                  setFlags(item.flags)
                }
              }}
            >
              <option value="">Choose one to insert…</option>
              {REGEX_LIBRARY.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {chosen ? (
            <div className="rx-library-note">
              <p className="hint">
                Example: <code>{chosen.example}</code>
                {chosen.note ? ` · ${chosen.note}` : ''}
              </p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setText((prev) => (prev ? `${prev}\n${chosen.example}` : chosen.example))}
              >
                Add the example to the text
              </button>
            </div>
          ) : null}
          <div className="row">
            <label className="field" style={{ flex: 1 }}>
              <span>Pattern</span>
              <input
                className="text-input"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                spellCheck={false}
              />
            </label>
            <label className="field" style={{ width: '6rem' }}>
              <span>Flags</span>
              <input
                className="text-input"
                value={flags}
                onChange={(e) => setFlags(e.target.value)}
                spellCheck={false}
              />
            </label>
          </div>
          <label className="field">
            <span>Haystack</span>
            <textarea
              className="code-area editor"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
            />
          </label>
          <label className="field">
            <span>Replace with</span>
            <input
              className="text-input"
              value={replace}
              onChange={(e) => setReplace(e.target.value)}
              spellCheck={false}
            />
          </label>
          {running ? (
            <p className="hint">Matching…</p>
          ) : result.error ? (
            <p className="status-bad">{result.error}</p>
          ) : (
            <p className="status-ok">
              {result.hits.length} match{result.hits.length === 1 ? '' : 'es'} · flags {result.flags}
            </p>
          )}
          {highlighted ? (
            <pre className="regex-preview" aria-label="Highlighted matches">
              {highlighted.map((part, i) => (
                <span key={i} className={part.hit ? 'regex-hit' : undefined}>
                  {part.text}
                </span>
              ))}
            </pre>
          ) : null}
        </section>
        <aside className="panel">
          <h3>Groups</h3>
          {result.hits.length ? (
            <table className="zone-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Index</th>
                  <th>Match</th>
                  <th>Groups</th>
                </tr>
              </thead>
              <tbody>
                {result.hits.slice(0, 80).map((hit, i) => (
                  <tr key={`${hit.index}-${i}`}>
                    <td>{i + 1}</td>
                    <td>{hit.index}</td>
                    <td>{hit.text}</td>
                    <td>{hit.groups.join(' · ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint">No matches yet.</p>
          )}
          <label className="field" style={{ marginTop: '1rem' }}>
            <span>Replaced text</span>
            <textarea className="code-area" rows={8} readOnly value={result.replaced} />
          </label>
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={!result.replaced}
              onClick={() => void copy(result.replaced, 'rep')}
            >
              {copied === 'rep' ? 'Copied ✓' : 'Copy replaced'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => triggerDownload(new Blob([result.replaced], { type: 'text/plain' }), 'replaced.txt')}
            >
              Download
            </button>
          </div>
          <div className="rx-escape">
            <h3>Escape literal text</h3>
            <label className="field">
              <span>Text to match exactly</span>
              <input
                className="text-input"
                value={literal}
                onChange={(e) => setLiteral(e.target.value)}
                spellCheck={false}
              />
            </label>
            <pre className="rx-escaped" aria-label="Escaped pattern">
              {escapedLiteral || ' '}
            </pre>
            <div className="row">
              <button
                type="button"
                className="btn btn-sm"
                disabled={!literal}
                onClick={() => {
                  setPattern(escapedLiteral)
                  setLibraryId('')
                }}
              >
                Use as pattern
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!literal}
                onClick={() => void copy(escapedLiteral, 'esc')}
              >
                {copied === 'esc' ? 'Copied ✓' : 'Copy'}
              </button>
            </div>
          </div>
          <SendTo from="regex" text={result.replaced || text} />
        </aside>
      </div>
      <section className="panel rx-results">
        <Segmented
          label="List"
          value={view}
          onChange={setView}
          options={[
            { value: 'extract', label: 'Extract matches' },
            { value: 'split', label: 'Split by pattern' },
          ]}
        />
        {view === 'extract' ? (
          <>
            <div className="row">
              <label className="field">
                <span>Take</span>
                <select className="text-input" value={activeGroup} onChange={(e) => setGroup(Number(e.target.value))}>
                  <option value={0}>Whole match</option>
                  {Array.from({ length: groupCount }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      Group {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <label className="row rx-check">
                <input type="checkbox" checked={skipEmpty} onChange={(e) => setSkipEmpty(e.target.checked)} />
                Skip empty values
              </label>
            </div>
            <label className="field">
              <span>
                {extracted.length.toLocaleString()} value{extracted.length === 1 ? '' : 's'}
                {capped ? ' (first 2,000 matches)' : ''}
              </span>
              <textarea className="code-area" rows={8} readOnly value={extracted.join('\n')} />
            </label>
            <div className="row">
              <button
                type="button"
                className="btn"
                disabled={!extracted.length}
                onClick={() => void copy(extracted.join('\n'), 'list')}
              >
                {copied === 'list' ? 'Copied ✓' : 'Copy list'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={!extracted.length}
                onClick={() =>
                  triggerDownload(
                    new Blob([valuesToCsv(extracted, activeGroup ? `group_${activeGroup}` : 'match')], {
                      type: 'text/csv',
                    }),
                    'matches.csv',
                  )
                }
              >
                Download CSV
              </button>
            </div>
          </>
        ) : (
          <>
            <label className="field">
              <span>
                {parts.length.toLocaleString()} part{parts.length === 1 ? '' : 's'}, one per line
                {capped ? ' (split at the first 2,000 matches)' : ''}
              </span>
              <textarea className="code-area" rows={8} readOnly value={parts.join('\n')} />
            </label>
            <div className="row">
              <button
                type="button"
                className="btn"
                disabled={!parts.length}
                onClick={() => void copy(parts.join('\n'), 'parts')}
              >
                {copied === 'parts' ? 'Copied ✓' : 'Copy lines'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={!parts.length}
                onClick={() => void copy(JSON.stringify(parts, null, 2), 'json')}
              >
                {copied === 'json' ? 'Copied ✓' : 'Copy as JSON array'}
              </button>
            </div>
            <p className="hint">
              Works like String.split, but captured groups are not mixed into the parts. A part that holds a line break
              shows as two lines here; the JSON copy keeps it whole.
            </p>
          </>
        )}
      </section>
    </ToolLayout>
  )
}
