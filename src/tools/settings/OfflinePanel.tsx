import { useCallback, useEffect, useRef, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { StatusText } from '../../components/StatusText'
import { storageEstimate } from '../../lib/backup'
import { useI18n } from '../../lib/i18n'
import { missingBytes, offlineParts, storeParts, type OfflinePart } from '../../lib/offlineParts'

/** Counted in millions, as the notice before each download does. */
const megabytes = (bytes: number) => {
  const size = bytes / 1_000_000
  return `${size < 10 ? size.toFixed(1) : Math.round(size)} MB`
}
const sum = (parts: OfflinePart[], field: 'bytes' | 'stored') => parts.reduce((total, part) => total + part[field], 0)

type Job = { name: string; done: number; total: number }

/** Says what works without a connection, and fetches or removes it, one part at a time or all together. */
export function OfflinePanel({ version }: { version: number }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [parts, setParts] = useState<OfflinePart[] | null>(null)
  const [asking, setAsking] = useState<'store' | 'remove' | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stop = useRef<AbortController | null>(null)

  const load = useCallback(async () => {
    const found = await offlineParts().catch(() => null)
    setParts(found)
    if (!found) {
      setError(
        language === 'hi'
          ? 'यहाँ क्या रखा है, यह पढ़ा नहीं जा सका। पेज रीलोड करें।'
          : 'What is kept here could not be read. Reload the page.',
      )
    }
    return found ?? []
  }, [language])
  useEffect(() => void load(), [load, version])
  useEffect(() => () => stop.current?.abort(), [])

  const fetchParts = async (wanted: OfflinePart[]) => {
    setAsking(null)
    setStatus(null)
    setError(null)
    const room = await storageEstimate().catch(() => null)
    if (room?.quota && room.quota - room.usage < missingBytes(wanted) * 1.1) {
      setError(
        L(
          `There is not enough room: this needs ${megabytes(missingBytes(wanted))}, and the browser has ${megabytes(room.quota - room.usage)} left for BitKit.`,
          `जगह कम है: इसे ${megabytes(missingBytes(wanted))} चाहिए, और ब्राउज़र के पास BitKit के लिए ${megabytes(room.quota - room.usage)} बची है।`,
        ),
      )
      return
    }
    const control = new AbortController()
    stop.current = control
    const total = sum(wanted, 'bytes')
    try {
      await storeParts(wanted, (done, part) => setJob({ name: part.name[language], done, total }), control.signal)
      const now = await load()
      // The browser can run out of room without saying so.
      if (now.some((part) => part.missing > 0 && wanted.some((one) => one.id === part.id))) throw new Error('room')
      setStatus(
        wanted.length > 1
          ? L('Everything is here. BitKit works without a connection.', 'सब कुछ आ गया। BitKit बिना इंटरनेट के चलेगा।')
          : L(`${wanted[0].name.en}: ready without a connection.`, `${wanted[0].name.hi}: बिना इंटरनेट के तैयार।`),
      )
    } catch {
      setError(
        control.signal.aborted
          ? L('Stopped. What had arrived is kept.', 'रोक दिया गया। जो आ चुका था वह रखा है।')
          : L(
              'The download did not finish. Check your connection and the free space, then press Download again. It goes on from where it stopped.',
              'डाउनलोड पूरा नहीं हुआ। इंटरनेट और खाली जगह देखें, फिर दोबारा डाउनलोड दबाएँ। जहाँ रुका था वहीं से चलेगा।',
            ),
      )
      await load()
    } finally {
      stop.current = null
      setJob(null)
    }
  }

  const removeParts = async (gone: OfflinePart[]) => {
    setAsking(null)
    setStatus(null)
    setError(null)
    try {
      for (const part of gone) await part.remove()
      const freed = megabytes(sum(gone, 'stored'))
      setStatus(
        gone.every((part) => part.id === 'tools')
          ? L(`Removed. ${freed} is free again.`, `हटा दिया। ${freed} जगह खाली हुई।`)
          : L(
              `Removed. ${freed} is free again, and BitKit asks before it fetches an engine next time.`,
              `हटा दिया। ${freed} जगह खाली हुई, और अगली बार इंजन लाने से पहले BitKit पूछेगा।`,
            ),
      )
    } catch {
      setError(L('Not everything could be removed.', 'सब कुछ नहीं हटाया जा सका।'))
    }
    await load()
  }

  const wanted = parts?.filter((part) => part.missing > 0) ?? []
  const stored = parts?.filter((part) => part.stored > 0 || part.allowed) ?? []
  const hosts = [...new Set(wanted.flatMap((part) => part.hosts))]
  const controlled = Boolean(navigator.serviceWorker?.controller)

  const stateOf = (part: OfflinePart) => {
    if (!part.missing) return L('Ready', 'तैयार')
    return part.missing < part.bytes
      ? L(`${megabytes(part.missing)} still to come`, `${megabytes(part.missing)} बाकी`)
      : L('Not here yet', 'अभी यहाँ नहीं')
  }

  const sourceOf = (part: OfflinePart) => {
    if (!part.hosts.length) return ''
    const from = part.hosts.join(', ')
    return part.outside < part.bytes
      ? L(`, ${megabytes(part.outside)} of it from ${from}`, `, इसमें से ${megabytes(part.outside)} ${from} से`)
      : L(` from ${from}`, `, ${from} से`)
  }

  return (
    <section className="panel" id="offline" aria-labelledby="offline-title">
      <h2 id="offline-title">{L('Use without a connection', 'बिना इंटरनेट के इस्तेमाल')}</h2>
      <p>
        {L(
          'BitKit saves a tool when you open it. Before a journey, download the rest here. The engines are large and most people need only one or two.',
          'टूल खोलने पर BitKit उसे सेव कर लेता है। सफ़र से पहले बाकी यहाँ डाउनलोड कर लें। इंजन बड़े होते हैं और ज़्यादातर लोगों को एक-दो ही चाहिए।',
        )}
      </p>
      {parts && !controlled ? (
        <p className="hint">
          {L(
            'BitKit itself is not saved for offline use yet. Reload this page once, and check that you are not in a private window.',
            'BitKit अभी बिना इंटरनेट चलने के लिए सेव नहीं हुआ है। यह पेज एक बार रीलोड करें, और देखें कि आप प्राइवेट विंडो में न हों।',
          )}
        </p>
      ) : null}

      {parts?.length ? (
        <ul className="settings-list">
          {parts.map((part) => (
            <li key={part.id} className="result-row">
              <span>
                {part.name[language]}
                <span className="hint settings-size">
                  {megabytes(part.bytes)}
                  {sourceOf(part)}
                </span>
              </span>
              <span className={part.missing ? 'pill' : 'pill settings-ready'}>{stateOf(part)}</span>
              {part.missing ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={job !== null}
                  aria-label={L(`Download ${part.name.en}`, `डाउनलोड करें: ${part.name.hi}`)}
                  onClick={() => void fetchParts([part])}
                >
                  {L('Download', 'डाउनलोड')}
                </button>
              ) : null}
              {part.stored || part.allowed ? (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={job !== null}
                  aria-label={L(`Remove ${part.name.en}`, `हटाएँ: ${part.name.hi}`)}
                  onClick={() => void removeParts([part])}
                >
                  {L('Remove', 'हटाएँ')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {parts?.length === 0 ? (
        <p className="hint">
          {L(
            'This browser window cannot keep files for offline use.',
            'यह ब्राउज़र विंडो ऑफ़लाइन के लिए फ़ाइलें नहीं रख सकती।',
          )}
        </p>
      ) : null}

      {job ? (
        <JobProgress
          label={L(`Downloading: ${job.name}`, `डाउनलोड हो रहा है: ${job.name}`)}
          value={job.total ? job.done / job.total : 0}
          onStop={() => stop.current?.abort()}
        />
      ) : asking === 'store' ? (
        <div className="settings-private">
          <p>
            {L(
              `This downloads ${megabytes(missingBytes(wanted))} from BitKit${hosts.length ? `, ${hosts.join(', ')}` : ''}. Those sites see your IP address, never your files. On mobile data this can cost money.`,
              `इससे BitKit${hosts.length ? `, ${hosts.join(', ')}` : ''} से ${megabytes(missingBytes(wanted))} डाउनलोड होंगे। उन साइटों को आपका IP पता दिखता है, आपकी फ़ाइलें कभी नहीं। मोबाइल डेटा पर इसका खर्च हो सकता है।`,
            )}
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void fetchParts(wanted)}>
              {L('Download it all', 'सब डाउनलोड करें')}
            </button>
            <button type="button" className="btn" onClick={() => setAsking(null)}>
              {L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </div>
      ) : asking === 'remove' ? (
        <div className="settings-private">
          <p>
            {L(
              `This frees ${megabytes(sum(stored, 'stored'))}. Your notes and settings stay. Tools are saved again as you open them, and engines ask before they are fetched.`,
              `इससे ${megabytes(sum(stored, 'stored'))} जगह खाली होगी। आपके नोट और सेटिंग रहेंगे। टूल खोलने पर फिर सेव होते हैं, और इंजन लाने से पहले पूछा जाता है।`,
            )}
          </p>
          <div className="row">
            <button type="button" className="btn btn-danger" onClick={() => void removeParts(stored)}>
              {L('Remove it all', 'सब हटाएँ')}
            </button>
            <button type="button" className="btn" onClick={() => setAsking(null)}>
              {L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          {wanted.length ? (
            <button type="button" className="btn btn-primary" onClick={() => setAsking('store')}>
              {L(
                `Download everything (${megabytes(missingBytes(wanted))})`,
                `सब कुछ डाउनलोड करें (${megabytes(missingBytes(wanted))})`,
              )}
            </button>
          ) : null}
          {stored.length ? (
            <button type="button" className="btn" onClick={() => setAsking('remove')}>
              {L('Remove everything downloaded', 'डाउनलोड किया सब हटाएँ')}
            </button>
          ) : null}
        </div>
      )}
      <StatusText>{status}</StatusText>
      <ErrorText>{error}</ErrorText>
    </section>
  )
}
