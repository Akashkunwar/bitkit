import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { SquarePlus, Share as ShareIcon } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { dismissInstall, insideAnotherApp, installDismissed, isIos, runsAsApp } from '../lib/install'

/**
 * Safari on an iPhone or iPad never offers to install a site, so the steps are
 * shown here: once, to somebody who has opened a second page or come back.
 */
export function IosInstall() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pathname } = useLocation()
  const [first] = useState(pathname)
  const [offer, setOffer] = useState(() => isIos() && !insideAnotherApp() && !runsAsApp() && !installDismissed())
  const [due, setDue] = useState(() => Boolean(navigator.serviceWorker?.controller))

  useEffect(() => {
    if (pathname !== first) setDue(true)
  }, [pathname, first])

  const show = offer && due
  useEffect(() => {
    // Seen counts as told, whatever happens next.
    if (show) dismissInstall()
  }, [show])

  if (!show) return null
  return (
    <div className="status-chip" data-tone="install">
      <div className="status-text">
        <strong>{L('Put BitKit on your Home Screen', 'BitKit को होम स्क्रीन पर रखें')}</strong>
        <ol className="ios-steps">
          <li>
            {L('Press Share', 'Share दबाएँ')} <ShareIcon size={16} aria-hidden="true" />
            {L(
              ' in the browser’s bar. If it is not there, press ••• first.',
              ', जो ब्राउज़र की पट्टी में है। न दिखे तो पहले ••• दबाएँ।',
            )}
          </li>
          <li>
            {L('Scroll down and press Add to Home', 'नीचे जाकर Add to Home Screen')}{' '}
            <span className="ios-steps-end">
              {L('Screen', 'दबाएँ')} <SquarePlus size={16} aria-hidden="true" />
            </span>
          </li>
        </ol>
        <span className="hint">
          {L(
            'It then opens full screen and works offline.',
            'फिर यह पूरी स्क्रीन में खुलता है और बिना इंटरनेट चलता है।',
          )}
        </span>
      </div>
      <button type="button" className="btn" onClick={() => setOffer(false)}>
        {L('Got it', 'समझ गए')}
      </button>
    </div>
  )
}
