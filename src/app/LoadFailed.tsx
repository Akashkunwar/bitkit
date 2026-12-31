import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../lib/i18n'
import { startAgain } from '../lib/loadFailure'
import { reloadWouldLose } from '../lib/unsaved'
import { useOffline } from '../lib/useOffline'

/** Stands in for a page whose files did not arrive. Nothing is wrong with the tool. */
export function LoadFailed({ title }: { title: string }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { offline } = useOffline()
  const [wasOffline] = useState(offline)
  /** Files in the tray, or on their way here from another tool. */
  const [holding] = useState(reloadWouldLose)
  const [busy, setBusy] = useState(false)

  const again = () => {
    setBusy(true)
    void startAgain()
  }
  useEffect(() => {
    if (wasOffline && !offline && !holding) void startAgain()
  }, [wasOffline, offline, holding])

  return (
    <div className="crash" role="alert">
      <h2>
        {offline
          ? L(`${title} is not stored on this device`, `${title} इस डिवाइस पर सेव नहीं है`)
          : L(`${title} did not load`, `${title} लोड नहीं हुआ`)}
      </h2>
      <p>
        {offline
          ? holding
            ? L(
                'You are offline. Try again when the connection is back. A tool is stored after you open it once online.',
                'आप ऑफ़लाइन हैं। इंटरनेट आने पर फिर कोशिश करें। ऑनलाइन रहते हुए एक बार खोलने पर उपकरण सेव हो जाता है।',
              )
            : L(
                'You are offline. It opens by itself as soon as the connection is back. A tool is stored after you open it once online.',
                'आप ऑफ़लाइन हैं। इंटरनेट आते ही यह अपने आप खुल जाएगा। ऑनलाइन रहते हुए एक बार खोलने पर उपकरण सेव हो जाता है।',
              )
          : L(
              'The connection dropped, or BitKit was updated while this tab was open. Reloading gets the current version.',
              'इंटरनेट रुक गया, या यह टैब खुला रहते हुए BitKit अपडेट हो गया। रीलोड करने पर मौजूदा संस्करण खुलेगा।',
            )}
      </p>
      {holding ? (
        <p>
          {L(
            'Your files stay here only until the page reloads. After that you have to choose them again.',
            'आपकी फ़ाइलें पेज रीलोड होने तक ही यहाँ रहती हैं। उसके बाद उन्हें फिर से चुनना होगा।',
          )}
        </p>
      ) : null}
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={again}>
          {offline ? L('Try again', 'फिर कोशिश करें') : L('Reload', 'रीलोड करें')}
        </button>
        <Link className="btn" to="/">
          {L('All tools', 'सभी उपकरण')}
        </Link>
      </div>
    </div>
  )
}
