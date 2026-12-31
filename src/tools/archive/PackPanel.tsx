import { useEffect, useMemo, useRef, useState } from 'react'
import { Eye, EyeOff, FileText, Folder } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ArchiveError, archiveProblem } from '../../lib/archiveError'
import { packFiles } from '../../lib/archiveJobs'
import { isSystemFile } from '../../lib/archiveNames'
import { triggerDownload } from '../../lib/download'
import { pathOf } from '../../lib/droppedFolder'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { useRemoval } from '../../lib/useRemoval'
import type { Arrived } from './ArchiveTool'

type Pack = 'store' | 'deflate' | 'tar'
type Lock = 'aes' | 'old'

/** What the list shows: a loose file, or a folder with everything in it. */
type Row = { key: string; name: string; folder: boolean; files: File[]; size: number }

function rowsOf(queue: File[]): Row[] {
  const folders = new Map<string, Row>()
  const rows: Row[] = []
  queue.forEach((file, index) => {
    const path = pathOf(file)
    const cut = path.indexOf('/')
    const top = cut > 0 ? path.slice(0, cut) : null
    let row = top === null ? undefined : folders.get(top)
    if (!row) {
      row = { key: top === null ? `f${index}` : `d${top}`, name: top ?? path, folder: top !== null, files: [], size: 0 }
      rows.push(row)
      if (top !== null) folders.set(top, row)
    }
    row.files.push(file)
    row.size += file.size
  })
  return rows
}

const SHOWN = 100

export function PackPanel({ active, arrived }: { active: boolean; arrived: Arrived | null }) {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const count = (n: number) => L(n === 1 ? '1 file' : `${n} files`, n === 1 ? '1 फ़ाइल' : `${n} फ़ाइलें`)
  const [packAs, setPackAs] = useState<Pack>('deflate')
  const [queue, setQueue] = useState<File[]>([])
  const [left, setLeft] = useState(0)
  const [shown, setShown] = useState(SHOWN)
  const [name, setName] = useState('bundle')
  const [password, setPassword] = useState('')
  const [seen, setSeen] = useState(false)
  const [lock, setLock] = useState<Lock>('aes')
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const job = useRef<AbortController | null>(null)

  const rows = useMemo(() => rowsOf(queue), [queue])
  const size = queue.reduce((sum, file) => sum + file.size, 0)
  const locking = packAs !== 'tar' && password !== ''

  const take = (files: File[]) => {
    const own = files.filter((file) => !isSystemFile(pathOf(file)))
    setLeft((before) => before + files.length - own.length)
    setError(null)
    setDone(null)
    setQueue((before) => [...before, ...own])
    // A single folder already says what the archive should be called.
    const [first] = own
    if (first && !queue.length && name === 'bundle') {
      const top = pathOf(first).split('/')
      if (top.length > 1 && own.every((file) => pathOf(file).startsWith(`${top[0]}/`))) setName(top[0])
    }
  }

  const latest = useRef(take)
  latest.current = take
  useEffect(() => {
    if (arrived) latest.current(arrived.files)
  }, [arrived])
  useEffect(() => () => job.current?.abort(), [])

  const pack = async () => {
    if (!queue.length || progress !== null) return
    const stop = new AbortController()
    job.current = stop
    setProgress(0)
    setError(null)
    setDone(null)
    try {
      const tar = packAs === 'tar'
      const made = await packFiles(
        queue.map((file) => ({ name: pathOf(file), data: file, modified: file.lastModified })),
        {
          format: tar ? 'tar.gz' : 'zip',
          compress: packAs === 'deflate',
          password: locking ? password : undefined,
          lock,
        },
        {
          signal: stop.signal,
          // A lock is a second pass over everything.
          onBytes: (bytes) => setProgress(bytes / Math.max(1, size * (locking ? 2 : 1))),
        },
      )
      const full = `${name.trim().replace(/[\\/:*?"<>|]/g, '-') || 'bundle'}.${tar ? 'tar.gz' : 'zip'}`
      triggerDownload(made, full)
      const locked = locking ? L(', locked with your password', ', आपके पासवर्ड से लॉक') : ''
      setDone(
        L(
          `Packed ${count(queue.length)} into ${full}, ${formatBytes(made.size)}${locked}.`,
          `${count(queue.length)} ${full} में पैक कर दी, ${formatBytes(made.size)}${locked}।`,
        ),
      )
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      const gone = err instanceof DOMException
      setError(
        err instanceof ArchiveError && err.code !== 'damaged'
          ? archiveProblem(err.code, language)
          : gone || err instanceof ArchiveError
            ? L(
                'A file could not be read. It may have been moved or changed since you added it. Clear the list and add the files again.',
                'एक फ़ाइल नहीं पढ़ी जा सकी। शायद जोड़ने के बाद उसे हटाया या बदला गया। सूची साफ़ करके फ़ाइलें फिर से जोड़ें।',
              )
            : L('Could not build that archive.', 'यह आर्काइव नहीं बन सका।'),
      )
    } finally {
      if (job.current === stop) job.current = null
      setProgress(null)
    }
  }

  if (!active) return null
  return (
    <>
      <DropZone
        accept="*/*"
        multiple
        folders
        label={L('Drop files or whole folders to pack.', 'पैक करने के लिए फ़ाइलें या पूरे फ़ोल्डर डालें।')}
        hint={L('Folders keep their files in place.', 'फ़ोल्डर के अंदर की फ़ाइलें अपनी जगह पर रहती हैं।')}
        onFiles={take}
      />
      {progress !== null ? (
        <JobProgress label={L('Packing…', 'पैक हो रहा है…')} value={progress} onStop={() => job.current?.abort()} />
      ) : null}
      <StatusText>{done}</StatusText>
      <ErrorText>{error}</ErrorText>

      <div className="split">
        <section className="panel">
          {!queue.length ? (
            <p className="muted">{L('Nothing added yet.', 'अभी कुछ नहीं जोड़ा गया।')}</p>
          ) : (
            <p className="hint">
              {count(queue.length)} · {formatBytes(size)}
            </p>
          )}
          <div className="arc-list">
            {rows.slice(0, shown).map((row) => (
              <div key={row.key} className="result-row">
                {row.folder ? (
                  <Folder size={16} aria-hidden="true" className="arc-icon" />
                ) : (
                  <FileText size={16} aria-hidden="true" className="arc-icon" />
                )}
                <code>
                  {row.name}
                  {row.folder ? `/ · ${count(row.files.length)}` : null} · {formatBytes(row.size)}
                </code>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label={L(`Remove ${row.name}`, `${row.name} हटाएँ`)}
                  onClick={() => {
                    const gone = new Set(row.files)
                    takeOut(
                      queue,
                      setQueue,
                      queue.filter((file) => !gone.has(file)),
                      { name: row.name },
                    )
                  }}
                >
                  {L('Remove', 'हटाएँ')}
                </button>
              </div>
            ))}
          </div>
          {rows.length > shown ? (
            <button type="button" className="btn" onClick={() => setShown((n) => n + SHOWN * 5)}>
              {L(`Show more (${rows.length - shown} left)`, `और दिखाएँ (${rows.length - shown} बाकी)`)}
            </button>
          ) : null}
          {left ? (
            <p className="hint">
              {L(
                `${left === 1 ? 'One file was' : `${left} files were`} left out. Mac or Windows adds these for itself, such as .DS_Store.`,
                `${left} फ़ाइलें छोड़ दी गईं। इन्हें Mac या Windows अपने लिए बनाता है, जैसे .DS_Store।`,
              )}
            </p>
          ) : null}
        </section>
        <aside className="panel">
          <label className="field">
            <span>{L('Archive name', 'आर्काइव का नाम')}</span>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="bundle" />
          </label>
          <div className="doc-seg doc-seg-sm">
            <Segmented
              label={L('Format', 'फ़ॉर्मैट')}
              value={packAs}
              options={[
                { value: 'deflate', label: L('Compressed ZIP', 'छोटी ZIP') },
                { value: 'store', label: L('Stored ZIP', 'सादी ZIP') },
                { value: 'tar', label: '.tar.gz' },
              ]}
              onChange={setPackAs}
            />
          </div>
          <p className="hint">
            {packAs === 'deflate'
              ? L(
                  'Makes text and office files smaller. Photos, PDFs and videos stay about the same.',
                  'टेक्स्ट और ऑफ़िस की फ़ाइलें छोटी हो जाती हैं। फ़ोटो, PDF और वीडियो लगभग उतने ही रहते हैं।',
                )
              : packAs === 'store'
                ? L('Puts the files in as they are. Quickest.', 'फ़ाइलें जैसी हैं वैसी ही रखता है। सबसे तेज़।')
                : L(
                    'For Linux and servers. It cannot have a password.',
                    'Linux और सर्वर के लिए। इस पर पासवर्ड नहीं लग सकता।',
                  )}
          </p>
          {packAs !== 'tar' ? (
            <>
              <div className="field">
                <label htmlFor="arc-new-password" className="field-label">
                  {L('Password (optional)', 'पासवर्ड (ज़रूरी नहीं)')}
                </label>
                <div className="arc-password">
                  <input
                    id="arc-new-password"
                    className="text-input"
                    type={seen ? 'text' : 'password'}
                    autoComplete="new-password"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-pressed={seen}
                    aria-label={L('Show the password', 'पासवर्ड दिखाएँ')}
                    onClick={() => setSeen(!seen)}
                  >
                    {seen ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              {password ? (
                <>
                  <div className="doc-seg">
                    <Segmented
                      label={L('Lock', 'लॉक')}
                      value={lock}
                      options={[
                        { value: 'aes', label: L('Strong (AES-256)', 'मज़बूत (AES-256)') },
                        { value: 'old', label: L('Weak, for Windows', 'कमज़ोर, Windows के लिए') },
                      ]}
                      onChange={setLock}
                    />
                  </div>
                  <p className="hint">
                    {lock === 'aes'
                      ? L(
                          'Opens with BitKit, 7-Zip, WinRAR and The Unarchiver. Windows cannot open it by itself.',
                          'BitKit, 7-Zip, WinRAR और The Unarchiver से खुलती है। Windows इसे अपने आप नहीं खोल सकता।',
                        )
                      : L(
                          'Windows opens it without another app, but someone with the right tools can break this lock. Do not use it for private papers.',
                          'Windows इसे बिना किसी और ऐप के खोल लेता है, पर जानकार इस लॉक को तोड़ सकता है। निजी काग़ज़ों के लिए इसे न चुनें।',
                        )}
                  </p>
                  {/^[ -~]*$/.test(password) ? null : (
                    <p className="hint">
                      {L(
                        'Some apps only accept English letters, numbers and signs in a password.',
                        'कुछ ऐप पासवर्ड में सिर्फ़ अंग्रेज़ी अक्षर, अंक और चिह्न ही मानते हैं।',
                      )}
                    </p>
                  )}
                  <p className="hint">
                    {L(
                      'Keep the password safe. Without it nobody can open the files, and BitKit cannot bring it back. The names of the files can be seen without it.',
                      'पासवर्ड संभालकर रखें। इसके बिना फ़ाइलें कोई नहीं खोल सकता, और BitKit इसे वापस नहीं ला सकता। फ़ाइलों के नाम बिना पासवर्ड के भी दिखते हैं।',
                    )}
                  </p>
                </>
              ) : null}
            </>
          ) : null}
          {queue.length ? (
            <div className="row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={progress !== null}
                onClick={() => void pack()}
              >
                {progress !== null ? L('Packing…', 'पैक हो रहा है…') : L('Download', 'डाउनलोड')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={progress !== null}
                onClick={() => {
                  setLeft(0)
                  setDone(null)
                  takeOut(queue, setQueue, [])
                }}
              >
                {L('Clear', 'साफ़ करें')}
              </button>
            </div>
          ) : null}
          <SendTo from="archive" files={queue} share={false} />
        </aside>
      </div>
    </>
  )
}
