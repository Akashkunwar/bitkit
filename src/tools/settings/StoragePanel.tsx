import { useCallback, useEffect, useState } from 'react'
import { StatusText } from '../../components/StatusText'
import { isPersisted, requestPersistence, storageEstimate } from '../../lib/backup'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'

export function StoragePanel({ version }: { version: number }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [size, kept] = await Promise.all([storageEstimate().catch(() => null), isPersisted().catch(() => false)])
    setEstimate(size)
    setPersisted(kept)
  }, [])
  useEffect(() => void load(), [load, version])

  const ask = async () => {
    const granted = await requestPersistence().catch(() => false)
    setPersisted(granted)
    setStatus(
      granted
        ? L('The browser will keep BitKit’s data.', 'ब्राउज़र BitKit का डेटा संभाल कर रखेगा।')
        : L(
            'The browser said no for now. It usually says yes once BitKit is installed as an app.',
            'ब्राउज़र ने अभी मना किया। BitKit को ऐप की तरह इंस्टॉल करने पर वह अक्सर मान जाता है।',
          ),
    )
  }

  return (
    <section className="panel" id="storage" aria-labelledby="storage-title">
      <h2 id="storage-title">{L('Storage', 'स्टोरेज')}</h2>
      <p>
        {estimate
          ? L(
              `BitKit uses ${formatBytes(estimate.usage)} in this browser, the app itself and downloaded engines included.`,
              `BitKit इस ब्राउज़र में ${formatBytes(estimate.usage)} जगह लेता है। इसमें खुद ऐप और डाउनलोड किए इंजन भी हैं।`,
            )
          : L(
              'This browser does not say how much space BitKit uses.',
              'यह ब्राउज़र नहीं बताता कि BitKit कितनी जगह लेता है।',
            )}
      </p>
      {persisted === false ? (
        <>
          <p className="hint">
            {L(
              'When a disk is nearly full, a browser may delete what sites have saved, your notes included. You can ask it to spare BitKit. Clearing the browser’s site data still deletes everything, so keep a backup too.',
              'डिस्क भरने लगे तो ब्राउज़र साइटों का सेव किया डेटा मिटा सकता है, आपके नोट भी। आप उससे BitKit को छोड़ देने के लिए कह सकते हैं। ब्राउज़र का साइट डेटा साफ़ करने पर फिर भी सब मिट जाता है, इसलिए बैकअप भी रखें।',
            )}
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => void ask()}>
              {L('Ask the browser to keep my data', 'ब्राउज़र से डेटा संभालने को कहें')}
            </button>
          </div>
        </>
      ) : null}
      {persisted ? (
        <p className="hint">
          {L(
            'The browser has agreed not to delete it to make room. Clearing site data still does.',
            'ब्राउज़र जगह बनाने के लिए इसे नहीं मिटाएगा। साइट डेटा साफ़ करने पर यह फिर भी मिट जाता है।',
          )}
        </p>
      ) : null}
      <StatusText>{status}</StatusText>
    </section>
  )
}
