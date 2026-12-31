import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { Dialog } from '../components/Dialog'
import { ToolIcon } from '../components/ToolIcon'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { useOffline } from '../lib/useOffline'
import { CATEGORIES, categoryTools, TOOL_COUNT } from '../registry'
import './offlineNotice.css'

/** Says that there is no connection, and which tools work without one on this device. */
export function OfflineNotice() {
  const { offline, ready } = useOffline()
  const { language, t } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [open, setOpen] = useState(false)
  const [hidden, setHidden] = useState(false)
  const groups = useMemo(
    () =>
      CATEGORIES.map((category) => ({
        category,
        list: categoryTools(category).filter((tool) => ready?.has(tool.id)),
      })).filter(({ list }) => list.length),
    [ready],
  )

  // The next time the connection goes, it is news again.
  if (!offline && hidden) setHidden(false)
  if (!offline || hidden) return null

  const count = groups.reduce((sum, { list }) => sum + list.length, 0)
  const text = !ready
    ? L(
        'You are offline. Tools you have opened here before should still work.',
        'आप ऑफ़लाइन हैं। जो उपकरण यहाँ पहले खोले थे, वे अब भी चलने चाहिए।',
      )
    : count === 0
      ? L(
          'You are offline, and no tool is stored on this device yet. A tool is stored when you open it online.',
          'आप ऑफ़लाइन हैं, और इस डिवाइस पर अभी कोई उपकरण सेव नहीं है। ऑनलाइन खोलने पर उपकरण सेव हो जाता है।',
        )
      : count === TOOL_COUNT
        ? L('You are offline. Every tool works.', 'आप ऑफ़लाइन हैं। सभी उपकरण चलेंगे।')
        : L(
            `You are offline. ${count} of ${TOOL_COUNT} tools work on this device.`,
            `आप ऑफ़लाइन हैं। इस डिवाइस पर ${TOOL_COUNT} में से ${count} उपकरण चलेंगे।`,
          )

  return (
    <div className="status-chip offline-chip" data-tone="info">
      <span className="status-dot" aria-hidden="true" />
      <span className="status-text" role="status">
        {text}
      </span>
      {count > 0 && count < TOOL_COUNT ? (
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          {L('Show them', 'देखें')}
        </button>
      ) : null}
      <button
        type="button"
        className="icon-btn icon-btn-sm btn-ghost"
        aria-label={L('Hide this message', 'यह संदेश छिपाएँ')}
        onClick={() => setHidden(true)}
      >
        <X size={16} aria-hidden="true" />
      </button>

      {open ? (
        <Dialog
          title={L('Tools that work offline', 'बिना इंटरनेट चलने वाले उपकरण')}
          className="offline-tools"
          onClose={() => setOpen(false)}
        >
          {groups.map(({ category, list }) => (
            <section key={category} aria-label={t(`category.${category}`)}>
              <h3>{t(`category.${category}`)}</h3>
              <ul>
                {list.map((tool) => (
                  <li key={tool.id}>
                    <Link to={tool.path} onClick={() => setOpen(false)}>
                      <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
                      {toolText(language, tool).title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="hint">
            {L(
              'Some of them need a connection for one extra, such as a new currency rate or a rare photo format.',
              'इनमें से कुछ को किसी एक चीज़ के लिए इंटरनेट चाहिए, जैसे मुद्रा का नया भाव या कोई कम चलने वाला फ़ोटो फ़ॉर्मैट।',
            )}
          </p>
        </Dialog>
      ) : null}
    </div>
  )
}
