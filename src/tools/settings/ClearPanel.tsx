import { useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { wipeEverything } from '../../lib/backup'
import { useI18n } from '../../lib/i18n'

/** Read once after the reload, to say that it worked. */
export const CLEARED = 'cleared'

export function ClearPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [asking, setAsking] = useState(false)
  const [engines, setEngines] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clear = async () => {
    setBusy(true)
    try {
      await wipeEverything({ engines })
      // Files and text still in memory, and the undo button, go with the page.
      window.location.replace(`${window.location.pathname}?${CLEARED}=1`)
    } catch {
      setBusy(false)
      setError(
        L(
          'Not everything could be cleared. Close other BitKit tabs and try again.',
          'सब कुछ साफ़ नहीं हो सका। BitKit के दूसरे टैब बंद करके दोबारा कोशिश करें।',
        ),
      )
    }
  }

  return (
    <section className="panel settings-danger" id="clear" aria-labelledby="clear-title">
      <h2 id="clear-title">{L('Clear everything', 'सब कुछ मिटाएँ')}</h2>
      <p className="hint">
        {L(
          'Deletes all notes, accounts, drafts, settings, pins, pipelines, game scores and playground code from this browser. This cannot be undone. Close other BitKit tabs first, because an open one can save its work again.',
          'इस ब्राउज़र से सारे नोट, खाते, मसौदे, सेटिंग, पिन, पाइपलाइन, गेम के स्कोर और प्लेग्राउंड का कोड मिटा देता है। यह वापस नहीं हो सकता। पहले BitKit के दूसरे टैब बंद कर दें, क्योंकि खुला टैब अपना काम फिर सेव कर सकता है।',
        )}
      </p>
      {asking ? (
        <>
          <label className="settings-check">
            <input type="checkbox" checked={engines} onChange={(event) => setEngines(event.target.checked)} />
            <span>
              {L('Also delete downloaded engines', 'डाउनलोड किए इंजन भी मिटाएँ')}
              <span className="hint">
                {L(
                  'Text reading, cutout, voice and transcription files. The tools ask before fetching them again.',
                  'टेक्स्ट पढ़ने, कटआउट, आवाज़ और ट्रांसक्रिप्शन की फ़ाइलें। दोबारा लाने से पहले टूल पूछते हैं।',
                )}
              </span>
            </span>
          </label>
          <div className="row">
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void clear()}>
              {L('Yes, delete it all', 'हाँ, सब मिटा दें')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setAsking(false)}>
              {L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </>
      ) : (
        <div className="row">
          <button type="button" className="btn" onClick={() => setAsking(true)}>
            {L('Clear all local data', 'सारा डेटा मिटाएँ')}
          </button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}
