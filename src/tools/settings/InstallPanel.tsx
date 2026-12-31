import { useState } from 'react'
import { useI18n } from '../../lib/i18n'
import { install, installSteps, useInstallState } from '../../lib/install'

export function InstallPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const state = useInstallState()
  const [declined, setDeclined] = useState(false)

  return (
    <section className="panel" id="install" aria-labelledby="install-title">
      <h2 id="install-title">{L('Install as an app', 'ऐप की तरह इंस्टॉल करें')}</h2>
      {state === 'installed' ? (
        <p className="status-ok" role="status">
          {L('BitKit is installed on this device.', 'BitKit इस डिवाइस पर इंस्टॉल है।')}
        </p>
      ) : (
        <>
          <p className="hint">
            {L(
              'It opens in its own window and works offline. On Android and on computers, files can also be opened or shared straight to it.',
              'यह अपनी विंडो में खुलता है और बिना इंटरनेट के चलता है। Android और कंप्यूटर पर फ़ाइलें सीधे इसमें खोली या शेयर की जा सकती हैं।',
            )}
          </p>
          {state === 'ready' ? (
            <div className="row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void install().then((accepted) => setDeclined(!accepted))}
              >
                {L('Install BitKit', 'BitKit इंस्टॉल करें')}
              </button>
            </div>
          ) : (
            <p role="status">
              {declined ? L('Not installed. To do it later: ', 'इंस्टॉल नहीं हुआ। बाद में करने के लिए: ') : null}
              {installSteps()[language]}
            </p>
          )}
        </>
      )}
    </section>
  )
}
