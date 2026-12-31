import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Download, Eye, FolderDown, Lock } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ArchiveError, archiveProblem } from '../../lib/archiveError'
import { ArchiveSession, packFiles } from '../../lib/archiveJobs'
import { archiveBase, byPath, fileOf, folderOf, previewKind, safePath } from '../../lib/archiveNames'
import type { ArchiveEntry, ArchiveList } from '../../lib/archiveOpen'
import { triggerDownload } from '../../lib/download'
import { withType } from '../../lib/fileType'
import { ensureSubfolder, FOLDER_SUPPORTED, nameTaken, pickDirectory, uniqueName, writeNewFile } from '../../lib/folder'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import type { PackItem } from '../../lib/zipBuild'
import type { Arrived } from './ArchiveTool'
import { Preview, type Previewed } from './Preview'

type Opened = { file: File; list: ArchiveList; entries: ArchiveEntry[]; size: number; locked: boolean }
type Job = { label: string; value?: number }
type Job_ = (watch: { signal: AbortSignal; onBytes: (bytes: number) => void }) => Promise<string | null>

const SHOWN = 100
/** Saving this many one by one means as many questions from the browser. */
const MANY = 20

export function OpenPanel({ active, arrived }: { active: boolean; arrived: Arrived | null }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const count = (n: number) => L(n === 1 ? '1 file' : `${n} files`, n === 1 ? '1 फ़ाइल' : `${n} फ़ाइलें`)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [password, setPassword] = useState('')
  const [passwordWrong, setPasswordWrong] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(SHOWN)
  const [taken, setTaken] = useState<File[]>([])
  const [preview, setPreview] = useState<Previewed | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const session = useRef<ArchiveSession | null>(null)
  const stop = useRef<AbortController | null>(null)
  const passwordBox = useRef<HTMLInputElement>(null)

  const wanted = useDeferredValue(search.trim().toLowerCase())
  const found = useMemo(
    () => (opened?.entries ?? []).filter((entry) => !wanted || entry.name.toLowerCase().includes(wanted)),
    [opened, wanted],
  )

  useEffect(
    () => () => {
      stop.current?.abort()
      session.current?.close()
    },
    [],
  )

  /** One job at a time, with its bar, its Stop button and its problems in words. */
  const run = async (label: string, total: number, work: Job_) => {
    if (stop.current) return
    const control = new AbortController()
    stop.current = control
    setJob({ label, value: total ? 0 : undefined })
    setError(null)
    setPasswordWrong(null)
    setDone(null)
    try {
      setDone(
        await work({
          signal: control.signal,
          onBytes: (bytes) => total && setJob({ label, value: bytes / total }),
        }),
      )
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (control.signal.aborted) setDone(L('Stopped.', 'रोक दिया गया।'))
      } else if (err instanceof ArchiveError) {
        const words = archiveProblem(err.code, language)
        if (err.code === 'locked' || err.code === 'password') {
          setPasswordWrong(words)
          passwordBox.current?.focus()
        } else setError(words)
      } else {
        const full = err instanceof DOMException && err.name === 'QuotaExceededError'
        setError(
          full
            ? L('There is not enough space to save these files.', 'इन फ़ाइलों को सेव करने के लिए जगह कम है।')
            : L(
                'The files could not be saved there. Choose another folder and try again.',
                'फ़ाइलें वहाँ सेव नहीं हो सकीं। कोई और फ़ोल्डर चुनकर फिर कोशिश करें।',
              ),
        )
      }
    } finally {
      stop.current = null
      setJob(null)
    }
  }

  const take = (files: File[]) => {
    const [file] = files
    if (!file) return
    stop.current?.abort()
    stop.current = null
    session.current?.close()
    const next = new ArchiveSession(file)
    session.current = next
    setOpened(null)
    setTaken([])
    setPassword('')
    setSearch('')
    setShown(SHOWN)
    void run(L('Opening…', 'खुल रहा है…'), 0, async (watch) => {
      const list = await next.open(watch)
      setOpened({
        file,
        list,
        entries: byPath(list.entries),
        size: list.entries.reduce((sum, entry) => sum + entry.size, 0),
        locked: list.entries.some((entry) => entry.locked),
      })
      return null
    })
  }
  const latest = useRef(take)
  latest.current = take
  useEffect(() => {
    if (arrived) latest.current(arrived.files)
  }, [arrived])

  const one = async (entry: ArchiveEntry, watch: Parameters<Job_>[0]) => {
    const content = await session.current!.readOne(entry.index, password, watch)
    return withType(new File([content], safePath(fileOf(entry.name)).join('_')))
  }

  const look = (entry: ArchiveEntry) =>
    run(L(`Opening ${fileOf(entry.name)}…`, `${fileOf(entry.name)} खुल रही है…`), entry.size, async (watch) => {
      setPreview({ file: await one(entry, watch), path: entry.name })
      return null
    })

  const save = (entry: ArchiveEntry) =>
    run(
      L(`Taking out ${fileOf(entry.name)}…`, `${fileOf(entry.name)} निकाली जा रही है…`),
      entry.size,
      async (watch) => {
        const file = await one(entry, watch)
        triggerDownload(file, file.name)
        return L(`Took out ${file.name}.`, `${file.name} निकाली गई।`)
      },
    )

  const taking = L('Taking files out…', 'फ़ाइलें निकाली जा रही हैं…')
  const all = (entries: ArchiveEntry[]) => entries.map((entry) => entry.index).sort((a, b) => a - b)

  const extract = () =>
    run(taking, opened!.size, async (watch) => {
      const { entries } = opened!
      const names = new Map(entries.map((entry) => [entry.index, entry.name]))
      // Files from different folders can share a name, and they all land in one place here.
      const used = new Set<string>()
      const files: File[] = []
      await session.current!.read(
        all(entries),
        password,
        (index, content) => {
          const name = uniqueName(safePath(fileOf(names.get(index)!)).join('_'), used)
          files.push(withType(new File([content], name)))
        },
        watch,
      )
      setTaken(files)
      for (const file of files) triggerDownload(file, file.name)
      return L(`Took out ${count(files.length)}.`, `${count(files.length)} निकाल ली।`)
    })

  const asZip = () =>
    run(taking, opened!.size, async (watch) => {
      const { entries, file } = opened!
      const names = new Map(entries.map((entry) => [entry.index, entry.name]))
      const items: PackItem[] = []
      await session.current!.read(
        all(entries),
        password,
        (index, data) => items.push({ name: safePath(names.get(index)!).join('/'), data }),
        watch,
      )
      const made = await packFiles(items, { compress: true }, { signal: watch.signal })
      const name = `${archiveBase(file.name)}${/\.zip$/i.test(file.name) ? '-open' : ''}.zip`
      triggerDownload(made, name)
      return L(`Saved ${count(items.length)} in ${name}.`, `${count(items.length)} ${name} में सेव कर दी।`)
    })

  const toFolder = async () => {
    const { entries, file, size } = opened!
    let target: FileSystemDirectoryHandle | null
    try {
      target = await pickDirectory('readwrite')
    } catch {
      setError(L('The browser did not open that folder.', 'ब्राउज़र ने वह फ़ोल्डर नहीं खोला।'))
      return
    }
    if (!target) return
    const base = target
    await run(L('Saving into the folder…', 'फ़ोल्डर में सेव हो रहा है…'), size, async (watch) => {
      // A folder of its own, so that nothing already there is touched.
      let own = safePath(archiveBase(file.name)).join('_')
      for (let n = 2; await nameTaken(base, own); n += 1) own = `${safePath(archiveBase(file.name)).join('_')} (${n})`
      const root = await ensureSubfolder(base, own)
      const folders = new Map<string, FileSystemDirectoryHandle>([['', root]])
      const names = new Map(entries.map((entry) => [entry.index, entry.name]))
      const used = new Set<string>()
      let written = 0
      let queue = Promise.resolve()
      let failed: unknown = null
      const write = async (index: number, content: Blob) => {
        const path = uniqueName(safePath(names.get(index)!).join('/'), used).split('/')
        const name = path.pop()!
        let at = ''
        let folder = root
        for (const part of path) {
          at += `${part}/`
          folder = folders.get(at) ?? (await ensureSubfolder(folder, part))
          folders.set(at, folder)
        }
        await writeNewFile(folder, name, content)
        written += 1
      }
      await session.current!.read(
        all(entries),
        password,
        (index, content) => {
          queue = queue.then(async () => {
            if (failed || watch.signal.aborted) return
            await write(index, content).catch((err: unknown) => (failed = err))
          })
        },
        watch,
      )
      await queue
      if (failed) throw failed
      return L(`Saved ${count(written)} in the folder “${own}”.`, `${count(written)} “${own}” फ़ोल्डर में सेव कर दी।`)
    })
  }

  if (!active) return null
  const busy = job !== null
  const rowButtons = (entry: ArchiveEntry) => (
    <span className="arc-buttons">
      {previewKind(entry.name) ? (
        <button
          type="button"
          className="icon-btn"
          disabled={busy}
          aria-label={L(`Preview ${entry.name}`, `${entry.name} देखें`)}
          title={L('Preview', 'देखें')}
          onClick={() => void look(entry)}
        >
          <Eye size={18} aria-hidden="true" />
        </button>
      ) : null}
      <button
        type="button"
        className="icon-btn"
        disabled={busy}
        aria-label={L(`Save ${entry.name}`, `${entry.name} सेव करें`)}
        title={L('Save', 'सेव करें')}
        onClick={() => void save(entry)}
      >
        <Download size={18} aria-hidden="true" />
      </button>
    </span>
  )

  let folder = ''
  return (
    <>
      <DropZone
        accept="*/*"
        sample="zip"
        compact={!!opened}
        label={L('Drop an archive to open it.', 'खोलने के लिए आर्काइव डालें।')}
        hint={L(
          'ZIP, RAR, 7z, TAR, GZ, ISO and CAB. Locked ZIP files open with their password.',
          'ZIP, RAR, 7z, TAR, GZ, ISO और CAB। लॉक की हुई ZIP अपने पासवर्ड से खुलती है।',
        )}
        onFiles={take}
      />
      {job ? <JobProgress label={job.label} value={job.value} onStop={() => stop.current?.abort()} /> : null}
      <StatusText>{done}</StatusText>
      <ErrorText>{error}</ErrorText>

      {opened ? (
        <div className="split">
          <section className="panel">
            <h2 className="arc-title">{opened.file.name}</h2>
            <p className="hint">
              {count(opened.entries.length)} · {formatBytes(opened.size)} {L('when opened', 'खुलने पर')} ·{' '}
              {formatBytes(opened.file.size)} {L('packed', 'पैक')}
            </p>
            {opened.list.trouble ? <ErrorText>{archiveProblem(opened.list.trouble, language)}</ErrorText> : null}
            {opened.list.trouble ? (
              <p className="hint">
                {L('You can still save the files listed here.', 'यहाँ दिख रही फ़ाइलें फिर भी सेव की जा सकती हैं।')}
              </p>
            ) : null}
            {opened.locked ? (
              <div className="field">
                <label htmlFor="arc-password" className="field-label">
                  {L('Password of this ZIP', 'इस ZIP का पासवर्ड')}
                </label>
                <input
                  id="arc-password"
                  ref={passwordBox}
                  className="text-input"
                  type="password"
                  autoComplete="off"
                  value={password}
                  aria-invalid={passwordWrong ? true : undefined}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    setPasswordWrong(null)
                  }}
                />
                <ErrorText report={false}>{passwordWrong}</ErrorText>
                <p className="hint">
                  {L(
                    'Used only to take files out here. It is not saved.',
                    'सिर्फ़ यहाँ फ़ाइलें निकालने के काम आता है। इसे सेव नहीं किया जाता।',
                  )}
                </p>
              </div>
            ) : null}
            {opened.entries.length > 12 ? (
              <label className="field">
                <span>{L('Find a file', 'फ़ाइल ढूँढें')}</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    setShown(SHOWN)
                  }}
                />
              </label>
            ) : null}
            {wanted ? (
              <p className="hint" role="status">
                {found.length ? count(found.length) : L('No file has that name.', 'इस नाम की कोई फ़ाइल नहीं है।')}
              </p>
            ) : null}
            <div className="arc-list">
              {found.slice(0, shown).map((entry) => {
                const place = folderOf(entry.name)
                const heading = place !== folder && place ? place : null
                folder = place
                return (
                  <div key={entry.index} className="arc-entry">
                    {heading ? <h3 className="arc-folder">{heading}</h3> : null}
                    <div className="result-row">
                      {entry.locked ? (
                        <Lock size={14} className="arc-icon" role="img" aria-label={L('Locked', 'लॉक')} />
                      ) : null}
                      <span className="arc-name">
                        <code>{fileOf(entry.name)}</code>
                        <span className="hint">{formatBytes(entry.size)}</span>
                      </span>
                      {rowButtons(entry)}
                    </div>
                  </div>
                )
              })}
            </div>
            {found.length > shown ? (
              <button type="button" className="btn" onClick={() => setShown((n) => n + SHOWN * 5)}>
                {L(`Show more (${found.length - shown} left)`, `और दिखाएँ (${found.length - shown} बाकी)`)}
              </button>
            ) : null}
            {opened.list.system ? (
              <p className="hint">
                {L(
                  `${opened.list.system === 1 ? 'One file is' : `${opened.list.system} files are`} not shown. Mac or Windows adds these for itself, such as .DS_Store.`,
                  `${opened.list.system} फ़ाइलें नहीं दिखाई गईं। इन्हें Mac या Windows अपने लिए बनाता है, जैसे .DS_Store।`,
                )}
              </p>
            ) : null}
            {opened.list.skipped.length ? (
              <div className="hint" role="note">
                <p>
                  {L(
                    'Left out, because these are not files. A link only points to another place, and a device has no content:',
                    'ये छोड़ दिए गए, क्योंकि ये फ़ाइलें नहीं हैं। लिंक सिर्फ़ किसी और जगह की ओर इशारा करता है, और डिवाइस में कुछ लिखा नहीं होता:',
                  )}
                </p>
                <ul className="arc-skipped">
                  {opened.list.skipped.slice(0, 50).map((item, index) => (
                    <li key={index}>
                      <code>{item.target ? `${item.name} → ${item.target}` : item.name}</code>
                    </li>
                  ))}
                </ul>
                {opened.list.skipped.length > 50 ? (
                  <p>{L(`and ${opened.list.skipped.length - 50} more`, `और ${opened.list.skipped.length - 50}`)}</p>
                ) : null}
              </div>
            ) : null}
          </section>
          <aside className="panel">
            {opened.entries.length ? (
              <div className="arc-all">
                {FOLDER_SUPPORTED ? (
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void toFolder()}>
                    <FolderDown size={16} aria-hidden="true" />
                    {L('Save all to a folder', 'सब एक फ़ोल्डर में सेव करें')}
                  </button>
                ) : null}
                {opened.locked || opened.list.kind !== 'zip' || opened.entries.some(({ name }) => folderOf(name)) ? (
                  <button
                    type="button"
                    className={FOLDER_SUPPORTED ? 'btn' : 'btn btn-primary'}
                    disabled={busy}
                    onClick={() => void asZip()}
                  >
                    {opened.locked
                      ? L('Save as a ZIP without password', 'बिना पासवर्ड की ZIP सेव करें')
                      : L('Save as a plain ZIP', 'सादी ZIP में सेव करें')}
                  </button>
                ) : null}
                <button type="button" className="btn" disabled={busy} onClick={() => void extract()}>
                  {L('Extract every file', 'सारी फ़ाइलें निकालें')}
                </button>
              </div>
            ) : null}
            <p className="hint">
              {FOLDER_SUPPORTED
                ? L('A folder and a ZIP keep the folders inside.', 'फ़ोल्डर और ZIP में अंदर के फ़ोल्डर बने रहते हैं।')
                : L('A ZIP keeps the folders inside.', 'ZIP में अंदर के फ़ोल्डर बने रहते हैं।')}{' '}
              {opened.entries.length > MANY
                ? L(
                    `“Extract every file” saves ${opened.entries.length} separate files, so the browser may ask first.`,
                    `“सारी फ़ाइलें निकालें” ${opened.entries.length} अलग फ़ाइलें सेव करता है, इसलिए ब्राउज़र पहले पूछ सकता है।`,
                  )
                : L(
                    '“Extract every file” saves them one by one, so the browser may ask first.',
                    '“सारी फ़ाइलें निकालें” उन्हें एक-एक करके सेव करता है, इसलिए ब्राउज़र पहले पूछ सकता है।',
                  )}
            </p>
            <SendTo from="archive" files={taken} />
          </aside>
        </div>
      ) : null}
      {preview ? <Preview {...preview} onClose={() => setPreview(null)} /> : null}
    </>
  )
}
