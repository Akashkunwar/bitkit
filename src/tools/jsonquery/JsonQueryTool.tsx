import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { parseExactJson } from '../../lib/exactJson'
import { formatQueryResult, queryJson } from '../../lib/jsonQuery'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'

const SAMPLE = `{
  "store": {
    "book": [
      { "title": "Local", "price": 8 },
      { "title": "Remote", "price": 12 }
    ]
  }
}`

const EXAMPLES = ['$.store.book[0]', '$.store.book[*].title', '$.store.book[?(@.price<10)].title']

export default function JsonQueryTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [input, setInput] = useState(SAMPLE)
  const [path, setPath] = useState('$.store.book[?(@.price<10)].title')
  useDraft('jsonquery', { input, path }, (saved) => {
    setInput(saved.input)
    setPath(saved.path)
  })
  useShareLink({ input: [input, setInput], path: [path, setPath] })
  const { copied: didCopy, copy: copyText } = useCopied()

  useHandoff((payload) => {
    if (payload.text) setInput(payload.text)
    else if (payload.files?.[0]) void payload.files[0].text().then(setInput)
  })

  const result = useMemo(() => {
    if (!input.trim() || !path.trim()) return { text: '', error: null as string | null, count: 0 }
    try {
      const data = parseExactJson(input)
      const matches = queryJson(data, path)
      return { text: formatQueryResult(matches), error: null, count: matches.length }
    } catch (err) {
      return {
        text: '',
        error:
          err instanceof Error ? err.message : language === 'hi' ? 'यह क्वेरी नहीं चली।' : 'Could not run that query.',
        count: 0,
      }
    }
  }, [input, path, language])

  return (
    <ToolLayout title="JSON query" lede="Pull fields out of a JSON value with a short path, such as $.items[*].name.">
      <div className="split dev-split">
        <section className="panel">
          <label className="field">
            <span>{L('JSON', 'JSON')}</span>
            <textarea
              className="code-area editor"
              rows={14}
              spellCheck={false}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
        </section>
        <aside className="panel">
          <label className="field">
            <span>{L('Path', 'पथ')}</span>
            <input
              className="jq-path"
              value={path}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => setPath(e.target.value)}
              placeholder="$.store.book[*].title"
            />
          </label>
          <div className="jq-examples" aria-label={L('Example paths', 'उदाहरण पथ')}>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                className="chip jq-chip"
                aria-pressed={path === example}
                onClick={() => setPath(example)}
              >
                {example}
              </button>
            ))}
          </div>
          {result.error ? (
            <ErrorText>{result.error}</ErrorText>
          ) : !path.trim() || !input.trim() ? (
            <p className="hint">{L('Enter JSON and a path.', 'JSON और पथ डालें।')}</p>
          ) : (
            <p className={result.count ? 'status-ok' : 'hint'}>
              {L(`${result.count} match${result.count === 1 ? '' : 'es'}`, `${result.count} नतीजे`)}
            </p>
          )}
          <label className="field">
            <span>{L('Result', 'नतीजा')}</span>
            <textarea className="code-area jq-result" rows={12} readOnly spellCheck={false} value={result.text} />
          </label>
          <button type="button" className="btn" disabled={!result.text} onClick={() => void copyText(result.text)}>
            {didCopy ? L('Copied ✓', 'कॉपी हो गया ✓') : L('Copy result', 'नतीजा कॉपी करें')}
          </button>
        </aside>
      </div>
    </ToolLayout>
  )
}
