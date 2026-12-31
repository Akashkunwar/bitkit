import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { triggerDownload } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { diffLines, diffStats, unifiedPatch } from '../../lib/diff'
import { formatJson, validateJson } from '../../lib/json'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'
import { useRemoval } from '../../lib/useRemoval'

export default function DiffTool() {
  const takeOut = useRemoval()
  const [left, setLeft] = useState('')
  const [right, setRight] = useState('')
  useDraft('diff', { left, right }, (saved) => {
    setLeft(saved.left)
    setRight(saved.right)
  })
  const [pretty, setPretty] = useState(false)
  useShareLink({ left: [left, setLeft], right: [right, setRight], pretty: [pretty, setPretty] })

  useHandoff((payload) => {
    if (payload.files?.[0]) {
      void payload.files[0].text().then((t) => setLeft(t))
      if (payload.files[1]) void payload.files[1].text().then((t) => setRight(t))
      return
    }
    if (payload.text) setLeft((current) => current || payload.text || '')
  })

  const prepared = useMemo(() => {
    if (!pretty) return { a: left, b: right }
    const fmt = (input: string) => {
      if (!input.trim()) return input
      const result = validateJson(input)
      if (result.error) throw new Error(result.error.message)
      return formatJson(input, { indent: '2' })
    }
    try {
      return { a: fmt(left), b: fmt(right) }
    } catch (err) {
      return { a: left, b: right, fail: err instanceof Error ? err.message : 'JSON pretty-print failed.' }
    }
  }, [left, right, pretty])

  const ops = useMemo(() => diffLines(prepared.a, prepared.b), [prepared])
  const stats = useMemo(() => diffStats(ops), [ops])

  return (
    <ToolLayout
      title="Text diff"
      lede="Compare two texts line by line. JSON can be tidied first, so only real changes show."
    >
      <DropZone
        sample="text"
        compact
        accept=".txt,.md,.json,text/plain,application/json"
        multiple
        label="Drop one or two text files."
        hint="The first fills Original, the second fills Changed."
        onFiles={async (files) => {
          if (files[0]) setLeft(await files[0].text())
          if (files[1]) setRight(await files[1].text())
        }}
      />
      <section className="panel">
        <div className="diff-panes">
          <label className="field">
            <span>Original</span>
            <textarea
              className="code-area df-pane"
              rows={14}
              spellCheck={false}
              value={left}
              placeholder="Paste the original text"
              onChange={(e) => setLeft(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Changed</span>
            <textarea
              className="code-area df-pane"
              rows={14}
              spellCheck={false}
              value={right}
              placeholder="Paste the changed text"
              onChange={(e) => setRight(e.target.value)}
            />
          </label>
        </div>
        <div className="row df-toolbar">
          <label className="row dev-check">
            <input type="checkbox" checked={pretty} onChange={(e) => setPretty(e.target.checked)} />
            Pretty-print JSON first
          </label>
          <span className="df-spacer" />
          {left || right ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setLeft(right)
                  setRight(left)
                }}
              >
                Swap ⇄
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  takeOut(left, setLeft, '', { restore: () => setRight(right) })
                  setRight('')
                }}
              >
                Clear
              </button>
            </>
          ) : null}
          {left || right ? (
            <button
              type="button"
              className="btn"
              onClick={() =>
                triggerDownload(
                  new Blob([unifiedPatch(prepared.a, prepared.b)], { type: 'text/plain' }),
                  'changes.diff',
                )
              }
            >
              Download unified diff
            </button>
          ) : null}
        </div>
        {'fail' in prepared && prepared.fail ? <ErrorText>{prepared.fail}</ErrorText> : null}
      </section>
      <section className="panel">
        <div className="panel-title">
          <h3>Changes</h3>
          {left || right ? (
            <div className="row df-stats">
              <span className="pill df-add">+{stats.added}</span>
              <span className="pill df-del">−{stats.removed}</span>
              <span className="pill">{stats.unchanged} unchanged</span>
            </div>
          ) : null}
        </div>
        {!left && !right ? (
          <p className="hint">Paste text into both panes to compare them line by line.</p>
        ) : !stats.added && !stats.removed ? (
          <p className="status-ok">No differences — the two texts match line for line.</p>
        ) : (
          <pre className="diff-view df-view" aria-label="Diff result">
            {ops.map((op, i) => (
              <span key={i} className={`diff-line diff-${op.type}`} dir="auto">
                {op.type === 'add' ? '+' : op.type === 'del' ? '-' : ' '}
                {op.text}
                {'\n'}
              </span>
            ))}
          </pre>
        )}
        <SendTo from="diff" text={right || left} />
      </section>
    </ToolLayout>
  )
}
