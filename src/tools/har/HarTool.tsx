import { useDeferredValue, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useI18n } from '../../lib/i18n'
import {
  HarError,
  REMOVE_ALL,
  cleanHar,
  parseHar,
  type CleanedHar,
  type HarOptions,
  type HarRow,
  type RemovedGroup,
  type RemovedValue,
} from '../../lib/har'
import { useQueryMode } from '../../lib/useQueryMode'
import { showNumber } from '../../lib/numberStyle'
import './har.css'

const MODE_IDS = ['view', 'clean'] as const
type Mode = (typeof MODE_IDS)[number]
type Say = (en: string, hi: string) => string
type Source = { text: string; file: string | null }

const SAMPLE = `{
  "log": {
    "entries": [
      {
        "time": 42,
        "request": {
          "method": "POST",
          "url": "https://example.com/login?code=4f9a1c",
          "headers": [
            { "name": "Cookie", "value": "session=abc" },
            { "name": "X-Api-Key", "value": "my-key-123" },
            { "name": "Accept", "value": "application/json" }
          ],
          "cookies": [{ "name": "session", "value": "abc" }],
          "queryString": [{ "name": "code", "value": "4f9a1c" }],
          "postData": {
            "mimeType": "application/x-www-form-urlencoded",
            "text": "user=asha&password=example"
          }
        },
        "response": {
          "status": 200,
          "headers": [{ "name": "Set-Cookie", "value": "id=1" }],
          "content": { "mimeType": "application/json", "text": "{\\"token\\":\\"example-token-1\\"}" }
        }
      }
    ]
  }
}`

/** A text box this long makes typing and scrolling stutter, so bigger files are not shown as text. */
const EDITABLE = 1_000_000
const PREVIEW = 100_000
const ROWS = 500
const NAMES = 24

function statusTone(status: number): string {
  if (status >= 500 || status === 0) return 'bad'
  if (status >= 400) return 'warn'
  if (status >= 300) return 'muted'
  return 'ok'
}

function explain(err: unknown, L: Say): string {
  if (err instanceof HarError && err.code === 'json') {
    return L(
      'This is not complete JSON. Export the HAR again, or check that all of it was pasted.',
      'यह पूरा JSON नहीं है। HAR दोबारा निकालें, या देखें कि पूरा पेस्ट हुआ है।',
    )
  }
  if (err instanceof HarError) {
    return L(
      'This is JSON, but it has no list of requests, so it is not a HAR file. Nothing was cleaned.',
      'यह JSON है, पर इसमें अनुरोधों की सूची नहीं है, इसलिए यह HAR फ़ाइल नहीं है। कुछ भी साफ़ नहीं किया गया।',
    )
  }
  return L(
    'This file could not be read, so nothing was cleaned.',
    'यह फ़ाइल पढ़ी नहीं जा सकी, इसलिए कुछ भी साफ़ नहीं हुआ।',
  )
}

function groupTitle(group: RemovedGroup, L: Say): string {
  switch (group) {
    case 'cookies':
      return L('Cookies', 'कुकी')
    case 'logins':
      return L('Login and key headers', 'लॉगिन और की वाले हेडर')
    case 'headers':
      return L('Other headers', 'बाकी हेडर')
    case 'addresses':
      return L('Web addresses', 'वेब पते')
    case 'sent':
      return L('Sent data', 'भेजा गया डेटा')
    case 'received':
      return L('Responses', 'जवाब')
    case 'elsewhere':
      return L('Elsewhere in the file', 'फ़ाइल में बाकी जगह')
  }
}

function valueName(name: string, L: Say): string {
  switch (name) {
    case '*body':
      return L('whole bodies', 'पूरी सामग्री')
    case '*message':
      return L('WebSocket messages', 'WebSocket संदेश')
    case '*path':
      return L('private part of a path', 'पते का निजी हिस्सा')
    case '*login':
      return L('name and password before the site', 'साइट से पहले लिखा नाम और पासवर्ड')
    case '*token':
      return L('tokens', 'टोकन')
    case '*email':
      return L('email addresses', 'ईमेल पते')
    case '*repeat':
      return L('the same values found again', 'वही मान दोबारा मिले')
    default:
      return name
  }
}

const GROUPS: RemovedGroup[] = ['cookies', 'logins', 'headers', 'addresses', 'sent', 'received', 'elsewhere']

function RemovedList({ removed, L }: { removed: RemovedValue[]; L: Say }) {
  return (
    <ul className="har-removed">
      {GROUPS.map((group) => {
        const items = removed.filter((item) => item.group === group)
        if (!items.length) return null
        const extra = items.length - NAMES
        return (
          <li key={group}>
            <strong>{groupTitle(group, L)}</strong>
            <span>
              {items
                .slice(0, NAMES)
                .map((item) => `${valueName(item.name, L)}${item.count > 1 ? ` ×${item.count}` : ''}`)
                .join(', ')}
              {extra > 0 ? L(` and ${extra} more`, ` और ${extra} और`) : ''}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export default function HarTool() {
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'view')
  const [source, setSource] = useState<Source>({ text: SAMPLE, file: null })
  const [options, setOptions] = useState<HarOptions>(REMOVE_ALL)
  const [shown, setShown] = useState(ROWS)
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const { copied, copy } = useCopied()

  const open = (next: Source) => {
    setSource(next)
    setShown(ROWS)
    setFileError(null)
  }
  const openFile = async (file: File) => {
    setReading(true)
    setFileError(null)
    try {
      open({ text: await file.text(), file: file.name })
    } catch {
      // The old text stays, so say clearly that it is not this file.
      setSource({ text: '', file: null })
      setFileError(
        L(
          `“${file.name}” (${formatBytes(file.size)}) could not be opened. It may be too large for this browser.`,
          `“${file.name}” (${formatBytes(file.size)}) नहीं खुली। हो सकता है यह इस ब्राउज़र के लिए बहुत बड़ी हो।`,
        ),
      )
    } finally {
      setReading(false)
    }
  }
  useHandoff((payload) => {
    if (payload.files?.[0]) void openFile(payload.files[0])
    else if (payload.text) open({ text: payload.text, file: null })
  })

  // A large log takes a moment, so the page shows that it is working instead of freezing on the old result.
  const wanted = useMemo(() => ({ text: source.text, mode, options }), [source.text, mode, options])
  const current = useDeferredValue(wanted)
  const stale = current !== wanted
  const working = reading || (stale && source.text.length > EDITABLE)
  const parsed = useMemo((): { rows: HarRow[]; clean: CleanedHar | null; error: unknown } => {
    if (!current.text.trim()) return { rows: [], clean: null, error: null }
    try {
      return {
        rows: parseHar(current.text),
        clean: current.mode === 'clean' ? cleanHar(current.text, current.options) : null,
        error: null,
      }
    } catch (error) {
      return { rows: [], clean: null, error }
    }
  }, [current])

  const { rows, clean } = parsed
  const large = source.text.length > EDITABLE
  const error = fileError ?? (parsed.error ? explain(parsed.error, L) : null)
  const total = clean?.removed.reduce((sum, item) => sum + item.count, 0) ?? 0
  const keepsMore = !Object.values(options).every(Boolean)
  const choices: [keyof HarOptions, string][] = [
    ['addressValues', L('Every value after ? in a web address', 'वेब पते में ? के बाद का हर मान')],
    ['otherHeaders', L('Headers BitKit does not know', 'वे हेडर जिन्हें BitKit नहीं पहचानता')],
    ['sentBodies', L('Forms and everything else that was sent', 'फ़ॉर्म और भेजी गई बाकी सामग्री')],
    ['responseBodies', L('The contents of every response', 'हर जवाब की सामग्री')],
  ]

  return (
    <ToolLayout
      title="HAR file viewer & cleaner"
      lede="Open a HAR file to list its requests, or clean it before you share it: cookies, logins, tokens, form data and page contents are removed."
    >
      <DropZone
        sample="har"
        compact
        accept=".har,application/json,text/plain"
        label={L('Drop a .har file.', '.har फ़ाइल डालें।')}
        hint={L('Or paste the JSON below.', 'या नीचे JSON पेस्ट करें।')}
        buttonLabel={L('Choose file', 'फ़ाइल चुनें')}
        onFiles={(files) => {
          if (files[0]) void openFile(files[0])
        }}
      />
      <div className="diff-panes har-panes">
        <section className="panel">
          {large ? (
            <div className="har-large">
              <p>
                <strong>{source.file ?? L('Pasted HAR', 'पेस्ट किया गया HAR')}</strong>
              </p>
              <p className="hint">
                {L(
                  `${formatBytes(source.text.length)}, too long to show as text here. The list and the clean copy use all of it.`,
                  `${formatBytes(source.text.length)}, यहाँ टेक्स्ट में दिखाने के लिए बहुत लंबी। सूची और साफ़ प्रति पूरी फ़ाइल से बनती हैं।`,
                )}
              </p>
              <button type="button" className="btn" onClick={() => open({ text: '', file: null })}>
                {L('Close this file', 'यह फ़ाइल बंद करें')}
              </button>
            </div>
          ) : (
            <label className="field">
              <span>{L('HAR JSON', 'HAR का JSON')}</span>
              <textarea
                className="code-area har-input"
                rows={16}
                value={source.text}
                onChange={(e) => open({ text: e.target.value, file: null })}
                spellCheck={false}
              />
            </label>
          )}
          {error && !working ? <ErrorText className="har-message">{error}</ErrorText> : null}
          <div role="status">
            {working ? (
              <p>{L('Working…', 'चल रहा है…')}</p>
            ) : error ? null : rows.length ? (
              <p className="status-ok">
                {L(
                  `${rows.length} request${rows.length === 1 ? '' : 's'} · ${showNumber(Math.round(rows.reduce((sum, row) => sum + row.timeMs, 0)))} ms in total`,
                  `${rows.length} अनुरोध · कुल ${showNumber(Math.round(rows.reduce((sum, row) => sum + row.timeMs, 0)))} ms`,
                )}
              </p>
            ) : null}
          </div>
        </section>
        <section className="panel" aria-busy={working}>
          <Segmented
            label={L('Mode', 'काम')}
            value={mode}
            options={[
              { value: 'view', label: L('Requests', 'अनुरोध') },
              { value: 'clean', label: L('Clean secrets', 'निजी डेटा हटाएँ') },
            ]}
            onChange={setMode}
          />
          {mode === 'view' ? (
            rows.length ? (
              <>
                <div className="table-wrap har-table">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{L('Method', 'तरीका')}</th>
                        <th>{L('Status', 'स्थिति')}</th>
                        <th className="har-num">{L('Time', 'समय')}</th>
                        <th>{L('Address', 'पता')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, shown).map((row, index) => (
                        <tr key={index}>
                          <td className="har-method">{row.method || '—'}</td>
                          <td>
                            <span className="har-status" data-tone={statusTone(row.status)}>
                              {row.status || '—'}
                            </span>
                          </td>
                          <td className="har-num">{showNumber(Math.round(row.timeMs))} ms</td>
                          <td className="har-url" title={row.url}>
                            {row.url}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rows.length > shown ? (
                  <div className="row">
                    <span className="hint">
                      {L(
                        `Showing the first ${shown} of ${rows.length}.`,
                        `${rows.length} में से पहले ${shown} दिख रहे हैं।`,
                      )}
                    </span>
                    <button type="button" className="btn-ghost" onClick={() => setShown((count) => count + ROWS * 4)}>
                      {L('Show more', 'और दिखाएँ')}
                    </button>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="hint">
                {error
                  ? L('The list shows up once the file can be read.', 'फ़ाइल पढ़ी जा सके तो सूची यहाँ दिखेगी।')
                  : L('Requests show up here.', 'अनुरोध यहाँ दिखेंगे।')}
              </p>
            )
          ) : (
            <>
              <fieldset className="har-choices">
                <legend>{L('Also remove', 'यह भी हटाएँ')}</legend>
                {choices.map(([key, label]) => (
                  <label key={key} className="row">
                    <input
                      type="checkbox"
                      checked={options[key]}
                      onChange={(e) => setOptions((now) => ({ ...now, [key]: e.target.checked }))}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </fieldset>
              <p className="hint">
                {L(
                  'Cookies, passwords, tokens, keys and email addresses that BitKit recognises always go.',
                  'जो कुकी, पासवर्ड, टोकन, की और ईमेल पते BitKit पहचानता है, वे हमेशा हटते हैं।',
                )}{' '}
                {keepsMore
                  ? L(
                      'A box is off, so some data stays that BitKit cannot judge. Read it before you share the file.',
                      'एक खाना बंद है, इसलिए कुछ ऐसा डेटा बचेगा जिसे BitKit परख नहीं सकता। फ़ाइल भेजने से पहले उसे पढ़ लें।',
                    )
                  : ''}
              </p>
              {clean ? (
                <>
                  <div>
                    <p className="status-ok" role="status">
                      {total
                        ? L(
                            `Removed ${showNumber(total)} value${total === 1 ? '' : 's'}`,
                            `${showNumber(total)} मान हटाए गए`,
                          )
                        : L('Nothing private was found in this file.', 'इस फ़ाइल में कुछ निजी नहीं मिला।')}
                    </p>
                    <RemovedList removed={clean.removed} L={L} />
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={reading || stale}
                      onClick={() =>
                        void downloadNamed(
                          new Blob([clean.text], { type: 'application/json' }),
                          `${(source.file ?? 'log').replace(/\.(?:har|json|txt)$/i, '')}-cleaned.har`,
                        )
                      }
                    >
                      {L('Download cleaned HAR', 'साफ़ HAR डाउनलोड करें')}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={reading || stale}
                      onClick={() => void copy(clean.text, 'har')}
                    >
                      {copied === 'har' ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
                    </button>
                  </div>
                  <label className="field">
                    <span>{L('Cleaned HAR', 'साफ़ HAR')}</span>
                    <textarea className="code-area" rows={12} readOnly value={clean.text.slice(0, PREVIEW)} />
                  </label>
                  {clean.text.length > PREVIEW ? (
                    <p className="hint">
                      {L(
                        'This box shows the start of the file. Copy and Download use all of it.',
                        'इस बॉक्स में फ़ाइल की शुरुआत है। कॉपी और डाउनलोड में पूरी फ़ाइल आती है।',
                      )}
                    </p>
                  ) : null}
                  <p className="hint">
                    {L(
                      'Still in the file: site and page addresses, the names of headers, cookies and fields, times, sizes and server IP addresses. Look through it before you share it.',
                      'फ़ाइल में अब भी है: साइट और पेज के पते, हेडर, कुकी और फ़ील्ड के नाम, समय, आकार और सर्वर के IP पते। भेजने से पहले एक बार देख लें।',
                    )}
                  </p>
                </>
              ) : (
                <p className="hint">
                  {error
                    ? L(
                        'The clean copy shows up once the file can be read.',
                        'फ़ाइल पढ़ी जा सके तो साफ़ प्रति यहाँ दिखेगी।',
                      )
                    : L('The clean copy shows up here.', 'साफ़ प्रति यहाँ दिखेगी।')}
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </ToolLayout>
  )
}
