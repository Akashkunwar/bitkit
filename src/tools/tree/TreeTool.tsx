import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { isJsonObject, isNumberValue, parseExactJson, stringifyExact } from '../../lib/exactJson'
import { jsonTreeRows } from '../../lib/jsonTree'
import { useDraft } from '../../lib/drafts'
import { handoffText } from '../../lib/handoff'
import { useHandoff } from '../../lib/useHandoff'
import { useShareLink } from '../../lib/shareLink'
import { showNumber } from '../../lib/numberStyle'

const SAMPLE = `{
  "name": "BitKit",
  "local": true,
  "tools": ["month", "tree"]
}`

function kindOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return isNumberValue(value) ? 'number' : typeof value
}

function Node({ name, value, open, root }: { name: string; value: unknown; open: boolean; root?: boolean }) {
  const isArray = Array.isArray(value)
  if (isArray || isJsonObject(value)) {
    const entries = isArray
      ? value.map((item, index) => [String(index), item as unknown] as const)
      : Object.entries(value)
    return (
      <li>
        <details open={open || root}>
          <summary>
            <span className="jt-key">{name}</span>
            <span className="jt-meta">{isArray ? `[${entries.length}]` : `{${entries.length}}`}</span>
          </summary>
          {entries.length ? (
            <ul>
              {entries.map(([key, item]) => (
                <Node key={key} name={key} value={item} open={open} />
              ))}
            </ul>
          ) : null}
        </details>
      </li>
    )
  }
  return (
    <li className="jt-leaf">
      <span className="jt-key">{name}</span>
      <span className="jt-colon">:</span>
      <span className="jt-value" data-kind={kindOf(value)}>
        {stringifyExact(value)}
      </span>
    </li>
  )
}

export default function TreeTool() {
  const [text, setText] = useState(SAMPLE)
  useDraft('tree', text, setText)
  useShareLink({ text: [text, setText] })
  useHandoff((payload) => {
    void handoffText(payload).then((sent) => {
      if (sent) setText(sent)
    })
  })
  // Bumping the key remounts the tree so every node picks up the new default.
  const [expand, setExpand] = useState({ open: true, key: 0 })
  const parsed = useMemo(() => {
    if (!text.trim()) return { value: undefined as unknown, count: 0, error: null as string | null, empty: true }
    try {
      const value = parseExactJson(text)
      return { value, count: jsonTreeRows(value).length, error: null, empty: false }
    } catch (err) {
      return {
        value: undefined,
        count: 0,
        error: err instanceof Error ? err.message : 'That is not JSON.',
        empty: false,
      }
    }
  }, [text])

  const ready = !parsed.error && !parsed.empty

  return (
    <ToolLayout title="JSON tree" lede="Open and close the branches of a JSON value, one row for each field.">
      <div className="split dev-split">
        <section className="panel">
          <label className="field">
            <span>JSON</span>
            <textarea
              className="code-area editor jt-input"
              rows={16}
              value={text}
              placeholder='{"paste": "your JSON here"}'
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
            />
          </label>
          {parsed.error ? (
            <ErrorText>{parsed.error}</ErrorText>
          ) : ready ? (
            <p className="status-ok">
              Valid JSON · {showNumber(parsed.count)} node{parsed.count === 1 ? '' : 's'}
            </p>
          ) : (
            <p className="hint">Paste JSON to see its tree.</p>
          )}
        </section>
        <aside className="panel">
          <div className="panel-title">
            <h3>Tree</h3>
            <div className="row">
              <button
                type="button"
                className="btn btn-sm"
                disabled={!ready}
                onClick={() => setExpand((s) => ({ open: true, key: s.key + 1 }))}
              >
                Expand all
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!ready}
                onClick={() => setExpand((s) => ({ open: false, key: s.key + 1 }))}
              >
                Collapse all
              </button>
            </div>
          </div>
          {ready ? (
            <ul className="jt-tree" key={expand.key}>
              <Node name="root" value={parsed.value} open={expand.open} root />
            </ul>
          ) : (
            <p className="hint">{parsed.error ? 'Fix the JSON to see the tree.' : 'Nothing to show yet.'}</p>
          )}
        </aside>
      </div>
    </ToolLayout>
  )
}
