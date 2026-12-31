import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../lib/i18n'
import { wasJustUpdated } from '../lib/updatedMark'

/** Shown once after the visitor pressed Reload on the "new version" message. */
export function UpdatedNotice() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (wasJustUpdated()) setShown(true)
  }, [])
  if (!shown) return null
  return (
    <div className="status-stack no-print">
      <div className="status-chip" data-tone="update" role="status">
        <span className="status-text">{L('BitKit is up to date now.', 'BitKit अब नए संस्करण पर है।')}</span>
        <Link className="btn btn-primary" to="/whats-new" onClick={() => setShown(false)}>
          {L('See what’s new', 'देखें क्या नया है')}
        </Link>
        <button type="button" className="btn-ghost" onClick={() => setShown(false)}>
          {L('Close', 'बंद करें')}
        </button>
      </div>
    </div>
  )
}
