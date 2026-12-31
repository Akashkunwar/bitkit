import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy, Download, History, Trash2 } from 'lucide-react'
import { ErrorText } from '../components/ErrorText'
import { StatusText } from '../components/StatusText'
import { ToolIcon } from '../components/ToolIcon'
import { announce } from '../lib/announce'
import { downloadNamed } from '../lib/download'
import { formatBytes } from '../lib/format'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import {
  clearResults,
  deleteOld,
  deleteResult,
  LARGEST_FILE,
  MOST_KEPT,
  watchResults,
  type KeptResult,
} from '../lib/recentResults'
import { keepsResults, setKeepsResults } from '../lib/resultKeeper'
import { useCopied } from '../lib/useCopied'
import { getTool } from '../registry'
import { SitePage } from './pages/SitePage'
import './recentResults.css'

const PREVIEW_LETTERS = 160
const LARGEST_PREVIEW = 20 * 1024 * 1024

function Picture({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url ? <img className="kept-picture" src={url} alt="" loading="lazy" /> : null
}

/** SVG is left out: opened as a picture it is safe, but it may not be one that was made here. */
const isPicture = (data: Blob | string): data is Blob =>
  data instanceof Blob && /^image\/(?:png|jpeg|webp|gif|avif)$/.test(data.type) && data.size <= LARGEST_PREVIEW

/** What was made in the last 24 hours, for whoever switched that on. */
export function RecentResults() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [on, setOn] = useState(keepsResults)
  const [list, setList] = useState<KeptResult[] | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { copied, copy } = useCopied(1600)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    void deleteOld().catch(() => undefined)
    const timer = window.setInterval(() => {
      setNow(Date.now())
      void deleteOld().catch(() => undefined)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(
    () =>
      watchResults(
        (next) => {
          setNow(Date.now())
          setList(next)
        },
        () => {
          setList([])
          setProblem(
            document.documentElement.lang === 'hi'
              ? 'यह ब्राउज़र नतीजे रखने नहीं देता। निजी विंडो में ऐसा होता है।'
              : 'This browser does not let BitKit keep results. That happens in a private window.',
          )
        },
      ),
    [],
  )

  const ago = useMemo(() => new Intl.RelativeTimeFormat(language, { numeric: 'auto' }), [language])
  const when = (at: number) => {
    const minutes = Math.round((at - now) / 60_000)
    if (minutes >= 0) return L('just now', 'अभी-अभी')
    return minutes > -60 ? ago.format(minutes, 'minute') : ago.format(Math.round(minutes / 60), 'hour')
  }

  const clear = async (message: string) => {
    try {
      await clearResults()
      setStatus(message)
    } catch {
      setProblem(L('The results could not be deleted. Try again.', 'नतीजे मिटाए नहीं जा सके। दोबारा कोशिश करें।'))
    }
  }
  const toggle = (next: boolean) => {
    setProblem(null)
    try {
      setKeepsResults(next)
    } catch {
      setProblem(
        L(
          'This browser does not let BitKit remember the choice. That happens in a private window.',
          'ब्राउज़र ने यह पसंद याद नहीं रखने दी। निजी विंडो में ऐसा होता है।',
        ),
      )
      return
    }
    setOn(next)
    if (next)
      setStatus(L('On. What you make from now on will be here.', 'चालू है। अब से आप जो बनाएँगे, वह यहाँ मिलेगा।'))
    else void clear(L('Off, and everything here is deleted.', 'बंद है, और यहाँ का सब कुछ मिटा दिया गया।'))
  }

  const rows = (list ?? []).flatMap((result) => {
    const tool = getTool(result.toolId)
    return tool ? [{ result, tool }] : []
  })

  return (
    <SitePage
      icon={History}
      badge={L('Recent results', 'हाल के नतीजे')}
      title={L('What you made today', 'आज आपने जो बनाया')}
      lede={L(
        'Closed a tool before saving? Switch this on, and most finished files and text wait here for 24 hours.',
        'सेव करने से पहले उपकरण बंद हो गया? इसे चालू करें, ज़्यादातर तैयार फ़ाइलें और टेक्स्ट यहाँ 24 घंटे रहेंगे।',
      )}
    >
      <section className="panel kept-choice">
        <label className="switch">
          <input type="checkbox" checked={on} onChange={(event) => toggle(event.target.checked)} />
          {L('Keep my results for a day', 'मेरे नतीजे एक दिन रखें')}
        </label>
        <ul className="hint">
          <li>
            {L(
              'Every file you download is kept. If you forgot to download, look for “Send to” under the tool: results that can be sent on are kept too.',
              'डाउनलोड की गई हर फ़ाइल रखी जाती है। डाउनलोड करना भूल गए हों, तो जिन उपकरणों के नीचे “यहाँ भेजें” दिखता है उनके नतीजे भी रखे जाते हैं।',
            )}
          </li>
          <li>
            {L(
              'They stay in this browser, on this device, and are not part of a backup.',
              'ये इसी डिवाइस के इसी ब्राउज़र में रहते हैं और बैकअप में नहीं जाते।',
            )}
          </li>
          <li>
            {L(
              'Anyone who uses this browser can open them, so leave it off on a shared computer.',
              'इस ब्राउज़र को चलाने वाला कोई भी इन्हें खोल सकता है, इसलिए साझे कंप्यूटर पर इसे बंद रखें।',
            )}
          </li>
          <li>
            {L(
              'Each one is deleted after 24 hours. If BitKit is closed then, it goes the next time you open it.',
              'हर नतीजा 24 घंटे बाद मिट जाता है। उस समय BitKit बंद हो, तो अगली बार खोलते ही मिटता है।',
            )}
          </li>
          <li>
            {L(
              `Up to ${MOST_KEPT} results, none over ${LARGEST_FILE / 1024 ** 2} MB. Nothing is kept from the password, key, login code, file lock, PDF password, health and settings tools.`,
              `ज़्यादा से ज़्यादा ${MOST_KEPT} नतीजे, कोई भी ${LARGEST_FILE / 1024 ** 2} MB से बड़ा नहीं। पासवर्ड, कुंजी, लॉगिन कोड, फ़ाइल पर ताला, PDF पासवर्ड, सेहत और सेटिंग वाले उपकरणों से कुछ नहीं रखा जाता।`,
            )}
          </li>
        </ul>
      </section>
      <StatusText>{status}</StatusText>
      <ErrorText>{problem}</ErrorText>

      {rows.length ? (
        <section className="kept" aria-labelledby="kept-title">
          <div className="kept-head">
            <h2 id="kept-title">{L('Last 24 hours', 'पिछले 24 घंटे')}</h2>
            <button
              type="button"
              className="btn"
              onClick={() => void clear(L('All results deleted.', 'सभी नतीजे मिटा दिए गए।'))}
            >
              <Trash2 size={16} aria-hidden="true" />
              {L('Delete all', 'सब मिटाएँ')}
            </button>
          </div>
          <ul>
            {rows.map(({ result, tool }) => {
              const { id, data, name, size, at } = result
              const title = toolText(language, tool).title
              const shown = name ?? L('Text', 'टेक्स्ट')
              return (
                <li key={id} className="kept-row">
                  {isPicture(data) ? (
                    <Picture blob={data} />
                  ) : (
                    <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
                  )}
                  <div className="kept-words">
                    <strong>{shown}</strong>
                    {typeof data === 'string' ? (
                      <p className="kept-text" dir="auto">
                        {[...data.slice(0, PREVIEW_LETTERS * 2)].slice(0, PREVIEW_LETTERS).join('')}
                      </p>
                    ) : null}
                    <span>
                      <Link to={tool.path}>{title}</Link> · {formatBytes(size)} · {when(at)}
                    </span>
                  </div>
                  <div className="kept-do">
                    {typeof data === 'string' ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          void copy(data, id).then((ok) =>
                            ok
                              ? announce(L('Copied', 'कॉपी हुआ'))
                              : setProblem(
                                  L('This browser did not allow copying.', 'ब्राउज़र ने कॉपी नहीं करने दिया।'),
                                ),
                          )
                        }
                      >
                        <Copy size={15} aria-hidden="true" />
                        {copied === id ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-sm"
                        aria-label={L(`Download ${shown}`, `${shown} डाउनलोड करें`)}
                        onClick={() => void downloadNamed(data, shown)}
                      >
                        <Download size={15} aria-hidden="true" />
                        {L('Download', 'डाउनलोड')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn btn-ghost"
                      aria-label={L(`Delete ${shown}`, `${shown} मिटाएँ`)}
                      onClick={() => void deleteResult(id)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ) : list && on ? (
        <p className="muted">{L('Nothing here yet.', 'अभी यहाँ कुछ नहीं है।')}</p>
      ) : null}
    </SitePage>
  )
}
