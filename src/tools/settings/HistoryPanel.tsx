import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { StatusText } from '../../components/StatusText'
import { toolText } from '../../lib/hiTools'
import { useI18n } from '../../lib/i18n'
import { clearHistory, historyOn, readRecents, readUsage, setHistoryOn, sortByUsage, type Usage } from '../../lib/prefs'
import { useUndo } from '../../lib/undo'
import { getTool, tools, type ToolMeta } from '../../registry'

/** What BitKit remembers about which tools were opened, and the way to make it forget. */
export function HistoryPanel({ version }: { version: number }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const undo = useUndo()
  const [on, setOn] = useState(historyOn)
  const [recents, setRecents] = useState<string[]>([])
  const [usage, setUsage] = useState<Usage>({})
  const [status, setStatus] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [ids, counts] = await Promise.all([readRecents(), readUsage()])
    setOn(historyOn())
    setRecents(ids)
    setUsage(counts)
  }, [])
  useEffect(() => void load(), [load, version])

  const recent = recents.map(getTool).filter((tool): tool is ToolMeta => !!tool)
  const often = sortByUsage(tools, usage)
    .filter((tool) => usage[tool.id]?.count)
    .slice(0, 8)

  const clear = async (message: string, before?: () => void) => {
    const putBack = await clearHistory()
    await load()
    setStatus(message)
    undo.push({
      label: L('Tool history cleared', 'टूल का इतिहास मिटाया गया'),
      undo: async () => {
        before?.()
        await putBack()
        await load()
        setStatus(null)
      },
    })
  }

  const toggle = (next: boolean) => {
    setHistoryOn(next)
    setOn(next)
    if (next) setStatus(L('BitKit remembers the tools you open again.', 'BitKit फिर से आपके खोले टूल याद रखेगा।'))
    else {
      void clear(L('Switched off, and the list is cleared.', 'बंद कर दिया गया, और सूची मिटा दी गई।'), () =>
        setHistoryOn(true),
      )
    }
  }

  return (
    <section className="panel" id="history" aria-labelledby="history-title">
      <h2 id="history-title">{L('Tools you opened', 'आपके खोले टूल')}</h2>
      <label className="settings-check">
        <input type="checkbox" checked={on} onChange={(event) => toggle(event.target.checked)} />
        <span>
          {L('Remember the tools I open', 'मेरे खोले टूल याद रखें')}
          <span className="hint">
            {L(
              'Shows recent and most used tools on the home page and in search. The list stays in this browser.',
              'होम पेज और खोज में हाल के और ज़्यादा इस्तेमाल हुए टूल दिखाता है। सूची इसी ब्राउज़र में रहती है।',
            )}
          </span>
        </span>
      </label>

      {recent.length ? (
        <>
          <h3>{L('Recent', 'हाल के')}</h3>
          <div className="chip-row">
            {recent.map((tool) => (
              <Link key={tool.id} className="chip" to={tool.path}>
                {toolText(language, tool).title}
              </Link>
            ))}
          </div>
        </>
      ) : null}
      {often.length ? (
        <>
          <h3>{L('Most used', 'सबसे ज़्यादा इस्तेमाल हुए')}</h3>
          <ul className="settings-list">
            {often.map((tool) => (
              <li key={tool.id} className="result-row">
                <span>{toolText(language, tool).title}</span>
                <span className="pill">
                  {L(
                    `opened ${usage[tool.id].count} ${usage[tool.id].count === 1 ? 'time' : 'times'}`,
                    `${usage[tool.id].count} बार खोला`,
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {recent.length || often.length ? (
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() => void clear(L('Tool history cleared.', 'टूल का इतिहास मिटा दिया गया।'))}
          >
            {L('Clear this list', 'यह सूची मिटाएँ')}
          </button>
        </div>
      ) : null}
      <p>
        <Link to="/recent-results">
          {L('Keep finished files and text for a day', 'तैयार फ़ाइलें और टेक्स्ट एक दिन रखें')}
        </Link>
      </p>
      <StatusText>{status}</StatusText>
    </section>
  )
}
