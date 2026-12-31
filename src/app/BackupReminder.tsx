import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { backupIsDue, daysAgo, remindLater, setReminder, type BackupState } from '../lib/backupState'
import { useI18n } from '../lib/i18n'
import './backupReminder.css'

/** One line on the home page, at most once a month, and only when there is something to lose. */
export function BackupReminder() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [due, setDue] = useState<BackupState | null>(null)

  useEffect(() => {
    let current = true
    void backupIsDue()
      .then((state) => {
        if (current) setDue(state)
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [])

  if (!due) return null
  const days = due.at === null ? null : daysAgo(due.at)
  const close = (act: () => Promise<unknown>) => {
    setDue(null)
    void act()
  }

  return (
    <aside className="backup-reminder" aria-label={L('Backup reminder', 'बैकअप की याद')}>
      <p>
        {days === null
          ? L(
              'Your notes and saved work are only in this browser. A backup keeps them safe if the browser clears its storage.',
              'आपके नोट और सेव किया काम सिर्फ़ इसी ब्राउज़र में है। ब्राउज़र अपना स्टोरेज साफ़ कर दे तो बैकअप उन्हें बचाता है।',
            )
          : L(`Your last backup was ${days} days ago.`, `पिछला बैकअप ${days} दिन पहले बना था।`)}
      </p>
      <div className="row">
        <Link className="btn btn-sm" to="/settings#backup">
          {L('Back up', 'बैकअप लें')}
        </Link>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => close(remindLater)}>
          {L('Next month', 'अगले महीने')}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => close(() => setReminder(false))}>
          {L('Do not remind me', 'याद न दिलाएँ')}
        </button>
      </div>
    </aside>
  )
}
