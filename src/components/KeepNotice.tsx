import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { install, installSteps, useInstallState } from '../lib/install'
import './keepNotice.css'

/**
 * For a tool that saves what people would miss. `saved` turns true once this
 * visitor has saved something here. The browser is then asked to keep it, and
 * only if it says no does this advise installing BitKit.
 */
export function KeepNotice({ saved }: { saved: boolean }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const state = useInstallState()
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (!saved) return undefined
    let live = true
    void import('../lib/keepData')
      .then(({ askToKeep }) => askToKeep())
      .then(
        (unsafe) => {
          if (live && unsafe) setShown(true)
        },
        () => undefined,
      )
    return () => {
      live = false
    }
  }, [saved])

  return (
    <div role="status" className="keep-notice no-print">
      {shown && state !== 'installed' ? (
        <div className="banner keep-notice-box">
          <div>
            <p>
              <strong>{L('Saved in this browser only.', 'सिर्फ़ इसी ब्राउज़र में सेव हुआ।')}</strong>{' '}
              {L(
                'A browser can delete it when the disk is full, and Safari after a week without a visit. It is safer once BitKit is installed as an app.',
                'डिस्क भरने पर ब्राउज़र इसे मिटा सकता है, और Safari एक हफ़्ते तक न खोलने पर भी। BitKit को ऐप की तरह इंस्टॉल करने पर यह ज़्यादा सुरक्षित रहता है।',
              )}{' '}
              {state === 'ready' ? null : installSteps()[language]}
            </p>
            <div className="row">
              {state === 'ready' ? (
                <button type="button" className="btn btn-primary" onClick={() => void install()}>
                  {L('Install BitKit', 'BitKit इंस्टॉल करें')}
                </button>
              ) : null}
              <Link className="btn" to="/settings#backup">
                {L('Make a backup', 'बैकअप बनाएँ')}
              </Link>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn btn-ghost"
            aria-label={L('Close', 'बंद करें')}
            onClick={() => setShown(false)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  )
}
