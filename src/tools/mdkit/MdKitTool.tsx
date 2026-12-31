import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { HtmlFrame } from '../../components/HtmlFrame'
import { Segmented } from '../../components/Segmented'
import { diffLines, diffStats } from '../../lib/diff'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { renderMarkdown } from '../../lib/markdown'
import { analyzeLinks, formatMarkdown, type LinkIssueKind } from '../../lib/mdKit'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'

const MODE_IDS = ['format', 'links', 'diff'] as const
type Mode = (typeof MODE_IDS)[number]

const SAMPLE = `Project notes
=============

#Setup
Install the tools,then run the build.

* Clone the repo
+ Install packages
    * Node 20 or later
1. Build
1. Test
1. Ship

|Command|What it does|
|:--|--:|
|npm run build|Builds the site|
|npm test|Runs tests|

\`\`\`sh
npm   install    # spacing here is kept
\`\`\`

See the [guide](https://example.com/guide), the [setup notes](#setup), and [missing](#install).
Read the [FAQ][faq] and [changelog][log]. Plain link: https://example.com/guide

[faq]: https://example.com/faq
[unused]: https://example.com/old
`

const ISSUE_LABELS: Record<LinkIssueKind, string> = {
  empty: 'Empty URLs',
  duplicate: 'Repeated URLs',
  'unused-definition': 'Unused definitions',
  'undefined-reference': 'Undefined references',
  'missing-anchor': 'Broken anchors',
}

export default function MdKitTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'format')
  const [text, setText] = useState(SAMPLE)
  const [left, setLeft] = useState(SAMPLE)
  const [right, setRight] = useState(() => formatMarkdown(SAMPLE))
  useDraft('mdkit', { text, left, right }, (saved) => {
    setText(saved.text)
    setLeft(saved.left)
    setRight(saved.right)
  })
  useShareLink({ text: [text, setText], left: [left, setLeft], right: [right, setRight] })
  useHandoff((payload) => {
    if (payload.text) {
      setText(payload.text)
      setLeft(payload.text)
    }
  })

  return (
    <ToolLayout title="Markdown utilities" lede="Tidy Markdown, list its links, and diff two versions.">
      <Segmented
        label="Task"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'format', label: 'Format' },
          { value: 'links', label: 'Links' },
          { value: 'diff', label: 'Diff' },
        ]}
      />
      {mode !== 'diff' ? (
        <label className="field">
          <span>Markdown</span>
          <textarea
            className="code-area mdk-input"
            rows={12}
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      ) : null}
      {mode === 'format' ? (
        <Format
          text={text}
          onUse={setText}
          onDiff={(formatted) => {
            setLeft(text)
            setRight(formatted)
            setMode('diff')
          }}
        />
      ) : null}
      {mode === 'links' ? <Links text={text} /> : null}
      {mode === 'diff' ? <Diff left={left} right={right} setLeft={setLeft} setRight={setRight} /> : null}
    </ToolLayout>
  )
}

function Format({ text, onUse, onDiff }: { text: string; onUse: (v: string) => void; onDiff: (v: string) => void }) {
  const output = useMemo(() => formatMarkdown(text), [text])
  const stats = useMemo(() => diffStats(diffLines(text, output)), [text, output])
  const { copied, copy } = useCopied()
  const changed = output !== text
  return (
    <section className="mdk-section" aria-labelledby="mdk-format">
      <h2 id="mdk-format" className="visually-hidden">
        Format
      </h2>
      <p className="hint">
        ATX headings, - bullets, renumbered lists, one blank line between blocks, aligned tables, and a final newline.
        Code blocks are never changed. Two trailing spaces (a line break) become a backslash.
      </p>
      <label className="field">
        <span>Formatted</span>
        <textarea className="code-area mdk-output" rows={12} readOnly spellCheck={false} value={output} />
      </label>
      <p className="hint" aria-live="polite">
        {changed ? `${stats.removed} lines changed or removed, ${stats.added} written.` : 'Already formatted.'}
      </p>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => void copy(output)}>
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => void downloadNamed(new Blob([output], { type: 'text/markdown' }), 'formatted.md')}
        >
          Download .md
        </button>
        <button type="button" className="btn" disabled={!changed} onClick={() => onUse(output)}>
          Use as input
        </button>
        <button type="button" className="btn" disabled={!changed} onClick={() => onDiff(output)}>
          Show changes
        </button>
      </div>
    </section>
  )
}

function Links({ text }: { text: string }) {
  const report = useMemo(() => analyzeLinks(text), [text])
  const counts = useMemo(() => {
    const out: Partial<Record<LinkIssueKind, number>> = {}
    for (const issue of report.issues) out[issue.kind] = (out[issue.kind] ?? 0) + 1
    return out
  }, [report])
  return (
    <section className="mdk-section" aria-labelledby="mdk-links">
      <h2 id="mdk-links" className="visually-hidden">
        Links
      </h2>
      <div className="pill-row" aria-live="polite">
        <span className="pill">
          <strong>{report.links.length}</strong> links
        </span>
        <span className="pill">
          <strong>{report.slugs.length}</strong> headings
        </span>
        {(Object.entries(counts) as [LinkIssueKind, number][]).map(([kind, n]) => (
          <span className="pill" data-tone="warn" key={kind}>
            {ISSUE_LABELS[kind]} <strong>{n}</strong>
          </span>
        ))}
      </div>
      {report.issues.length ? (
        <>
          <h3 className="mdk-sub">Problems</h3>
          <ul className="mdk-issues">
            {report.issues.map((issue, i) => (
              <li key={i} data-kind={issue.kind}>
                {issue.message}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="status-ok">No link problems found.</p>
      )}
      <p className="hint">
        Anchors are checked against GitHub-style heading slugs. Links are not fetched, so external pages are not
        checked.
      </p>
      {report.links.length ? (
        <div className="table-wrap mdk-table">
          <table className="simple-table">
            <caption className="visually-hidden">Links found</caption>
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Text</th>
                <th scope="col">URL</th>
                <th scope="col" className="num">
                  Line
                </th>
              </tr>
            </thead>
            <tbody>
              {report.links.map((link, i) => (
                <tr key={i}>
                  <td>{link.type}</td>
                  <td>{link.text}</td>
                  <td className="mdk-url">{link.url || <em>empty</em>}</td>
                  <td className="num">{link.line}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}

/** Sanitised render with headings shifted down two levels so they sit under this page's h2. */
function previewHtml(source: string): string {
  return renderMarkdown(source).replace(/<(\/?)h([1-6])\b/g, (_m, slash: string, level: string) => {
    return `<${slash}h${Math.min(6, Number(level) + 2)}`
  })
}

function Diff({
  left,
  right,
  setLeft,
  setRight,
}: {
  left: string
  right: string
  setLeft: (v: string) => void
  setRight: (v: string) => void
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [preview, setPreview] = useState(false)
  const ops = useMemo(() => diffLines(left, right), [left, right])
  const stats = useMemo(() => diffStats(ops), [ops])
  const htmlLeft = useMemo(() => (preview ? previewHtml(left) : ''), [preview, left])
  const htmlRight = useMemo(() => (preview ? previewHtml(right) : ''), [preview, right])
  return (
    <section className="mdk-section" aria-labelledby="mdk-diff">
      <h2 id="mdk-diff" className="visually-hidden">
        Diff
      </h2>
      <div className="diff-panes mdk-panes">
        <label className="field">
          <span>Original</span>
          <textarea
            className="code-area"
            rows={10}
            spellCheck={false}
            value={left}
            onChange={(e) => setLeft(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Changed</span>
          <textarea
            className="code-area"
            rows={10}
            spellCheck={false}
            value={right}
            onChange={(e) => setRight(e.target.value)}
          />
        </label>
      </div>
      <div className="row mdk-row">
        <label className="switch">
          <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} />
          Rendered preview
        </label>
        <span className="hint">
          +{stats.added} −{stats.removed} · {stats.unchanged} unchanged
        </span>
      </div>
      <pre className="diff-view" aria-label="Line diff">
        {ops.map((op, i) => (
          <span key={i} className={`diff-line diff-${op.type}`} dir="auto">
            {op.type === 'add' ? '+' : op.type === 'del' ? '-' : ' '}
            {op.text}
            {'\n'}
          </span>
        ))}
      </pre>
      {preview ? (
        <div className="mdk-previews">
          <div className="mdk-preview">
            <HtmlFrame title={L('Original, rendered', 'मूल, तैयार रूप में')} html={htmlLeft} />
          </div>
          <div className="mdk-preview">
            <HtmlFrame title={L('Changed, rendered', 'बदला हुआ, तैयार रूप में')} html={htmlRight} />
          </div>
        </div>
      ) : null}
    </section>
  )
}
