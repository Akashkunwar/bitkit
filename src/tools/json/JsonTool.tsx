import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { triggerDownload } from '../../lib/download'
import {
  formatJson,
  jsonStats,
  minifyJson,
  validateJson,
  escapeForString,
  unescapeString,
  type FormatOptions,
} from '../../lib/json'
import { useHandoff } from '../../lib/useHandoff'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { jsonToTypeScript, jsonToZod } from '../../lib/jsonTypes'
import { csvToXml, jsonToXml, xmlToJson } from '../../lib/xml'
import { parseExactJson, stringifyExact } from '../../lib/exactJson'
import { useI18n } from '../../lib/i18n'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'
import { showNumber } from '../../lib/numberStyle'

const SAMPLE = `{
  "name": "kit",
  "local": true,
  "tools": ["json", "qr", "pdf"],
  "nested": { "depth": 2 }
}`

export default function JsonTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [input, setInput] = useState('')
  useDraft('json', input, setInput)
  const [output, setOutput] = useState('')
  const [indent, setIndent] = useState<FormatOptions['indent']>('2')
  const [sortKeys, setSortKeys] = useState(false)
  useShareLink({
    input: [input, setInput],
    indent: [indent, setIndent, ['2', '4', 'tab']],
    sortKeys: [sortKeys, setSortKeys],
  })
  const [copied, setCopied] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [outExt, setOutExt] = useState('json')

  useHandoff((payload) => {
    if (payload.text) setInput(payload.text)
    else if (payload.files?.[0]) void payload.files[0].text().then(setInput)
  })

  const validation = useMemo(() => {
    if (!input.trim()) return null
    return validateJson(input)
  }, [input])

  const stats = useMemo(() => {
    if (!validation || validation.error) return null
    try {
      return jsonStats(input)
    } catch {
      return null
    }
  }, [validation, input])

  const run = (fn: () => string, ext = 'json') => {
    try {
      setActionError(null)
      setOutput(fn())
      setOutExt(ext)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Operation failed.')
    }
  }

  const copyOutput = async () => {
    await navigator.clipboard.writeText(output)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
  }

  return (
    <ToolLayout
      title="JSON formatter"
      lede="Format, check, minify and convert JSON. Mistakes are shown with their line."
    >
      <div className="split dev-split">
        <section className="panel">
          <label className="field">
            <span>Input JSON</span>
            <textarea
              className="code-area editor js-input"
              rows={16}
              spellCheck={false}
              placeholder='{"paste": "your JSON here"}'
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
          </label>
          {validation === null ? (
            <p className="hint">
              Waiting for input.{' '}
              <button type="button" className="btn-ghost" onClick={() => setInput(SAMPLE)}>
                Load a sample
              </button>
            </p>
          ) : validation.error ? (
            <ErrorText>
              Invalid JSON — line {validation.error.line}, column {validation.error.column}: {validation.error.message}
            </ErrorText>
          ) : (
            <p className="status-ok">
              Valid JSON (RFC 8259).
              {stats
                ? ` ${showNumber(stats.bytes)} bytes · ${stats.keys} keys · ${stats.objects} objects · ${stats.arrays} arrays · depth ${stats.depth}`
                : null}
            </p>
          )}
          {output ? (
            <label className="field js-output">
              <span>Output</span>
              <textarea className="code-area" rows={14} spellCheck={false} readOnly value={output} />
            </label>
          ) : null}
          {actionError ? <ErrorText>{actionError}</ErrorText> : null}
        </section>
        <aside className="panel">
          <Segmented
            label="Indent"
            value={indent}
            options={[
              { value: '2', label: '2 spaces' },
              { value: '4', label: '4 spaces' },
              { value: 'tab', label: 'Tabs' },
            ]}
            onChange={setIndent}
          />
          <label className="row dev-check js-sort">
            <input type="checkbox" checked={sortKeys} onChange={(e) => setSortKeys(e.target.checked)} />
            Sort keys alphabetically
          </label>
          <div className="js-group">
            <p className="field-label">Tidy</p>
            <div className="js-grid">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!input.trim()}
                onClick={() => run(() => formatJson(input, { indent, sortKeys }))}
              >
                Format
              </button>
              <button
                type="button"
                className="btn"
                disabled={!input.trim()}
                onClick={() => run(() => minifyJson(input))}
              >
                Minify
              </button>
            </div>
          </div>
          <div className="js-group">
            <p className="field-label">Convert</p>
            <div className="js-grid">
              <button
                type="button"
                className="btn"
                disabled={!input.trim()}
                onClick={() =>
                  run(() => {
                    const value = JSON.parse(input) as unknown
                    return jsonToTypeScript(value)
                  }, 'ts')
                }
              >
                TypeScript
              </button>
              <button
                type="button"
                className="btn"
                disabled={!input.trim()}
                onClick={() =>
                  run(() => {
                    const value = JSON.parse(input) as unknown
                    return jsonToZod(value)
                  }, 'ts')
                }
              >
                Zod
              </button>
              <button
                type="button"
                className="btn"
                disabled={!input.trim()}
                onClick={() => run(() => jsonToXml(parseExactJson(input)), 'xml')}
              >
                JSON → XML
              </button>
              <button
                type="button"
                className="btn"
                disabled={!input.trim()}
                onClick={() => run(() => stringifyExact(xmlToJson(input), 2))}
              >
                XML → JSON
              </button>
              <button
                type="button"
                className="btn"
                disabled={!input.trim()}
                onClick={() => run(() => csvToXml(input), 'xml')}
              >
                CSV → XML
              </button>
            </div>
          </div>
          <div className="js-group">
            <p className="field-label">String literal</p>
            <div className="js-grid">
              <button
                type="button"
                className="btn"
                disabled={!input.trim()}
                onClick={() => run(() => escapeForString(input), 'txt')}
                title="Wrap the document in a quoted, escaped JS string literal"
              >
                Escape
              </button>
              <button
                type="button"
                className="btn"
                disabled={!input.trim()}
                onClick={() => run(() => unescapeString(input), 'txt')}
                title="Parse a quoted string literal back into raw text"
              >
                Unescape
              </button>
            </div>
          </div>
          {output ? (
            <div className="js-group">
              <p className="field-label">Output</p>
              <div className="js-grid">
                <button type="button" className="btn" onClick={copyOutput}>
                  {copied ? 'Copied ✓' : 'Copy'}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    triggerDownload(
                      new Blob([output], { type: outExt === 'json' ? 'application/json' : 'text/plain' }),
                      `formatted.${outExt}`,
                    )
                  }
                >
                  Download .{outExt}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setInput(output)
                    setOutput('')
                  }}
                >
                  Use as input
                </button>
              </div>
            </div>
          ) : null}
          <p className="hint">
            {L(
              'Format and Minify only change the spacing. Numbers, text and repeated keys stay exactly as you wrote them.',
              'Format और Minify सिर्फ़ खाली जगह बदलते हैं। नंबर, टेक्स्ट और दोहराई गई keys वैसी ही रहती हैं जैसी आपने लिखीं।',
            )}
          </p>
          <p className="hint">
            {L(
              'Checking happens as you type. An error shows its exact line and column.',
              'जाँच लिखते ही होती है। गलती की सही लाइन और कॉलम दिखता है।',
            )}
          </p>
          <SendTo from="json" share={!!output} text={output || input} />
        </aside>
      </div>
    </ToolLayout>
  )
}
