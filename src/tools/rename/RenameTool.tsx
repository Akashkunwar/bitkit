import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { useHandoff } from '../../lib/useHandoff'
import { zipStore, type ZipEntry } from '../../lib/zip'
import {
  RenameError,
  conflictsWithExisting,
  leaveAlone,
  planRename,
  renameInFolder,
  type RenameOutcome,
  type RenamePlan,
} from '../../lib/rename'
import { FOLDER_SUPPORTED, NameTakenError, ensurePermission, listDirectory, pickDirectory } from '../../lib/folder'
import { useRemoval } from '../../lib/useRemoval'
import './rename.css'

/** Files from a folder are opened only when they are needed, so a folder of any size can be listed. */
type Item = { name: string; open: () => Promise<File> }
type Folder = { dir: FileSystemDirectoryHandle; taken: string[]; hidden: number; folders: number }
type Undo = { dir: FileSystemDirectoryHandle; plan: RenamePlan[] }
type Say = (en: string, hi: string) => string

const files = (count: number) => `${count} file${count === 1 ? '' : 's'}`

const PAGE = 200
/** The ZIP is built in memory, several copies at a time; more than this closes the tab on many devices. */
const ZIP_BYTES = 1024 ** 3
const ZIP_FILES = 65_535

function explain(err: unknown, L: Say): string {
  if (err instanceof NameTakenError) {
    return L(`“${err.fileName}” already exists there.`, `“${err.fileName}” वहाँ पहले से है।`)
  }
  const kind = err instanceof Error ? err.name : ''
  if (kind === 'TypeError') {
    return L('The browser does not allow that name.', 'ब्राउज़र यह नाम रखने नहीं देता।')
  }
  if (kind === 'NotFoundError') {
    return L('It is no longer in the folder.', 'यह अब फ़ोल्डर में नहीं है।')
  }
  if (kind === 'NotAllowedError' || kind === 'NoModificationAllowedError' || kind === 'InvalidModificationError') {
    return L(
      'It is locked, open in another app, or the folder permission ended.',
      'यह बंद है, किसी और ऐप में खुली है, या फ़ोल्डर की अनुमति खत्म हो गई है।',
    )
  }
  if (kind === 'QuotaExceededError') return L('The disk is full.', 'डिस्क भर गई है।')
  if (kind === 'AbortError') {
    return L('The browser blocked writing this kind of file.', 'ब्राउज़र ने इस तरह की फ़ाइल लिखने से रोका।')
  }
  return err instanceof Error && err.message ? err.message : L('Something went wrong.', 'कुछ गड़बड़ हुई।')
}

function explainPlan(err: unknown, L: Say): string {
  if (!(err instanceof RenameError)) return L('That pattern does not work.', 'यह पैटर्न नहीं चला।')
  if (err.code === 'no-token') {
    return L('Use at least one token, such as {name} or {n}.', 'कम से कम एक टोकन रखें, जैसे {name} या {n}।')
  }
  if (err.code === 'twice') {
    return L(
      `“${err.to}” would be used twice. Put {n} in the pattern.`,
      `“${err.to}” दो बार बनेगा। पैटर्न में {n} जोड़ें।`,
    )
  }
  return err.to
    ? L(
        `“${err.from}” would become “${err.to}”, which is not a file name.`,
        `“${err.from}” का नाम “${err.to}” बनेगा, जो फ़ाइल का नाम नहीं हो सकता।`,
      )
    : L(`“${err.from}” would be left with no name.`, `“${err.from}” का कोई नाम नहीं बचेगा।`)
}

export default function RenameTool() {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  const [items, setItems] = useState<Item[]>([])
  const [pattern, setPattern] = useState('{n}-{name}.{ext}')
  const [folder, setFolder] = useState<Folder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [undo, setUndo] = useState<Undo | null>(null)
  const [busy, setBusy] = useState<'reading' | 'zip' | 'folder' | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [shown, setShown] = useState(PAGE)
  const abort = useRef<AbortController | null>(null)

  const { planned, problem } = useMemo(() => {
    try {
      return {
        planned: planRename(
          items.map((item) => item.name),
          pattern,
        ),
        problem: null as unknown,
      }
    } catch (err) {
      return { planned: [] as RenamePlan[], problem: err }
    }
  }, [items, pattern])
  const clash = useMemo(() => (folder ? conflictsWithExisting(planned, folder.taken) : null), [planned, folder])
  const changing = useMemo(() => planned.filter((row) => row.from !== row.to).length, [planned])
  const takenText = (name: string) =>
    L(
      `“${name}” is already in this folder and is not being renamed. Change the pattern so it stays safe.`,
      `“${name}” इस फ़ोल्डर में पहले से है और उसका नाम नहीं बदल रहा। पैटर्न बदलें ताकि वह सुरक्षित रहे।`,
    )
  const blocked = problem ? explainPlan(problem, L) : clash ? takenText(clash) : null

  const renaming = busy === 'folder'
  useEffect(() => {
    if (!renaming) return undefined
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [renaming])
  useEffect(() => () => abort.current?.abort(), [])

  const reset = () => {
    setError(null)
    setNote(null)
    setUndo(null)
  }

  const addFiles = (list: File[]) => {
    reset()
    const added = list.map((file) => ({ name: file.name, open: () => Promise.resolve(file) }))
    // Dropped files have no folder to write back to, so they start a list of their own.
    setItems((current) => (folder ? added : [...current, ...added]))
    if (folder) setShown(PAGE)
    setFolder(null)
  }

  useHandoff((payload) => {
    if (payload.files?.length) addFiles(payload.files)
  })

  const readFolder = async (dir: FileSystemDirectoryHandle) => {
    const found = await listDirectory(dir)
    const mine = found.files.filter((file) => !leaveAlone(file.name))
    const taken = [...found.files.map((file) => file.name), ...found.folders]
    const list = mine.map(({ name, handle }) => ({ name, open: () => handle.getFile() }))
    return { list, info: { dir, taken, hidden: found.files.length - mine.length, folders: found.folders.length } }
  }

  const showFolder = async (dir: FileSystemDirectoryHandle) => {
    const { list, info } = await readFolder(dir)
    setItems(list)
    setFolder(info)
    setShown(PAGE)
    return list.length
  }

  const chooseFolder = async () => {
    reset()
    try {
      const picked = await pickDirectory('readwrite')
      if (!picked) return
      setBusy('reading')
      if (!(await ensurePermission(picked, 'readwrite'))) {
        setError(L('Folder permission was not granted.', 'फ़ोल्डर की अनुमति नहीं मिली।'))
        return
      }
      if (!(await showFolder(picked))) {
        setError(L('There are no files in that folder to rename.', 'उस फ़ोल्डर में नाम बदलने लायक कोई फ़ाइल नहीं है।'))
      }
    } catch (err) {
      setError(`${L('That folder could not be read.', 'वह फ़ोल्डर पढ़ा नहीं जा सका।')} ${explain(err, L)}`)
    } finally {
      setBusy(null)
    }
  }

  const downloadZip = async () => {
    if (!planned.length || blocked) return
    reset()
    setBusy('zip')
    try {
      const opened: File[] = []
      let bytes = 0
      for (const item of items) {
        const file = await item.open().catch(() => null)
        if (!file) {
          setError(
            L(
              `“${item.name}” could not be read. It may have been moved or deleted.`,
              `“${item.name}” पढ़ी नहीं जा सकी। शायद उसे हटाया या कहीं और रखा गया है।`,
            ),
          )
          return
        }
        opened.push(file)
        bytes += file.size
      }
      if (bytes > ZIP_BYTES || opened.length > ZIP_FILES) {
        setError(
          L(
            `These ${files(opened.length)} add up to ${formatBytes(bytes)}. One ZIP can hold up to 1 GB here, so use fewer files at a time${FOLDER_SUPPORTED ? ' or rename inside the folder' : ''}.`,
            `इन ${opened.length} फ़ाइलों का आकार ${formatBytes(bytes)} है। यहाँ एक ZIP में 1 GB तक आ सकता है, इसलिए एक बार में कम फ़ाइलें लें${FOLDER_SUPPORTED ? ' या फ़ोल्डर में ही नाम बदलें' : ''}।`,
          ),
        )
        return
      }
      // Row by row: names can repeat, positions cannot.
      const entries: ZipEntry[] = []
      for (const [index, row] of planned.entries()) {
        try {
          entries.push({ name: row.to, data: new Uint8Array(await opened[index].arrayBuffer()) })
        } catch {
          setError(
            L(
              `“${row.from}” could not be read. If it is a folder, use Choose folder instead.`,
              `“${row.from}” पढ़ी नहीं जा सकी। अगर यह फ़ोल्डर है तो “फ़ोल्डर चुनें” का उपयोग करें।`,
            ),
          )
          return
        }
      }
      const zip = zipStore(entries)
      await downloadNamed(new Blob([zip as BlobPart], { type: 'application/zip' }), 'renamed.zip')
    } catch (err) {
      setError(`${L('Could not build the renamed ZIP.', 'नए नामों की ZIP नहीं बन सकी।')} ${explain(err, L)}`)
    } finally {
      setBusy(null)
    }
  }

  const report = (dir: FileSystemDirectoryHandle, outcome: RenameOutcome, plan: RenamePlan[], undoing: boolean) => {
    const { renamed, failed, stopped, stranded } = outcome
    const total = plan.filter((row) => row.from !== row.to).length
    // When putting names back stops partway, the rest can still be put back.
    const done = new Set(renamed.map((row) => row.to))
    const now = new Map(stranded.map((row) => [row.from, row.now]))
    const back = undoing
      ? plan.filter((row) => !done.has(row.to)).map((row) => ({ from: now.get(row.from) ?? row.from, to: row.to }))
      : [
          ...renamed.map((row) => ({ from: row.to, to: row.from })),
          ...stranded.map((row) => ({ from: row.now, to: row.from })),
        ]
    setUndo(back.length ? { dir, plan: back } : null)
    const lost = stranded
      .map((row) => L(` “${row.from}” is now called “${row.now}”.`, ` “${row.from}” का नाम अभी “${row.now}” है।`))
      .join('')
    const rest = undoing
      ? L(
          `${renamed.length} of ${files(total)} got the old name back. The rest keep the name they have, and no file was lost.`,
          `${total} में से ${renamed.length} फ़ाइलों के पुराने नाम लौटे। बाकी के नाम अभी जैसे हैं वैसे ही हैं और कोई फ़ाइल नहीं खोई।`,
        )
      : L(
          `${renamed.length} of ${files(total)} got the new name. The rest keep their old names, and no file was lost.`,
          `${total} में से ${renamed.length} फ़ाइलों के नाम बदले। बाकी के नाम वही हैं और कोई फ़ाइल नहीं खोई।`,
        )
    if (failed) {
      setError(
        `${L(`“${failed.from}” could not become “${failed.to}”.`, `“${failed.from}” का नाम “${failed.to}” नहीं हो सका।`)} ${explain(failed.error, L)} ${rest}${lost}`,
      )
    } else if (stopped) {
      setNote(`${L('Stopped.', 'रोक दिया।')} ${rest}`)
    } else {
      setNote(
        undoing
          ? L(`The old names are back on ${files(renamed.length)}.`, `${renamed.length} फ़ाइलों के पुराने नाम लौट आए।`)
          : L(
              `Renamed ${files(renamed.length)} in “${dir.name}”.`,
              `“${dir.name}” में ${renamed.length} फ़ाइलों के नाम बदल दिए गए।`,
            ),
      )
    }
  }

  const run = async (dir: FileSystemDirectoryHandle, plan: RenamePlan[], undoing: boolean) => {
    reset()
    setBusy('folder')
    const controller = new AbortController()
    abort.current = controller
    try {
      // The folder may have changed since it was listed, so look again before touching anything.
      const { info } = await readFolder(dir)
      const now = new Set(info.taken)
      const missing = plan.find((row) => !now.has(row.from))
      const taken = conflictsWithExisting(plan, info.taken)
      if (missing || taken) {
        if (undoing) setUndo({ dir, plan })
        else await showFolder(dir)
        setError(
          `${
            missing
              ? L(`“${missing.from}” is no longer in the folder.`, `“${missing.from}” अब फ़ोल्डर में नहीं है।`)
              : takenText(taken ?? '')
          } ${L('Nothing was renamed.', 'कोई नाम नहीं बदला गया।')}`,
        )
        return
      }
      setProgress({ done: 0, total: plan.filter((row) => row.from !== row.to).length })
      const outcome = await renameInFolder(dir, plan, {
        taken: info.taken,
        signal: controller.signal,
        onProgress: (done, all) => setProgress({ done, total: all }),
      })
      report(dir, outcome, plan, undoing)
      setItems([])
      setFolder(null)
    } catch (err) {
      if (undoing) setUndo({ dir, plan })
      setError(`${L('The folder could not be read.', 'फ़ोल्डर पढ़ा नहीं जा सका।')} ${explain(err, L)}`)
    } finally {
      abort.current = null
      setProgress(null)
      setBusy(null)
    }
  }

  const message = blocked ?? error

  return (
    <ToolLayout
      title="Batch rename"
      lede="Preview new names, download a ZIP of the copies, or rename inside a folder in Chrome and Edge."
    >
      <DropZone
        accept="*/*"
        multiple
        label={L('Drop the files to rename.', 'जिन फ़ाइलों के नाम बदलने हैं उन्हें डालें।')}
        hint={
          FOLDER_SUPPORTED
            ? L('Or choose a folder and write the new names back into it.', 'या फ़ोल्डर चुनें और नए नाम उसी में लिखें।')
            : L(
                'This browser cannot write a folder, so the result is a ZIP of renamed copies.',
                'यह ब्राउज़र फ़ोल्डर में नहीं लिख सकता, इसलिए नतीजा नए नामों की ZIP है।',
              )
        }
        buttonLabel={L('Choose files', 'फ़ाइलें चुनें')}
        onFiles={addFiles}
      />
      <div className="split">
        <section className="panel">
          {folder ? (
            <p className="hint">
              {L(
                `“${folder.dir.name}”: ${files(items.length)} to rename.`,
                `“${folder.dir.name}”: नाम बदलने के लिए ${items.length} फ़ाइलें।`,
              )}
              {folder.hidden
                ? L(
                    ` Hidden and system files are left alone (${folder.hidden}).`,
                    ` छिपी और सिस्टम फ़ाइलों (${folder.hidden}) को नहीं छुआ जाएगा।`,
                  )
                : ''}
              {folder.folders
                ? L(' Files inside subfolders are left alone.', ' अंदर के फ़ोल्डरों की फ़ाइलों को नहीं छुआ जाएगा।')
                : ''}
            </p>
          ) : null}
          {planned.length ? (
            <div
              className="rename-list"
              role="region"
              tabIndex={0}
              aria-label={L('Old and new names', 'पुराने और नए नाम')}
            >
              {planned.slice(0, shown).map((row, index) => (
                <div key={index} className="result-row">
                  <code>
                    {row.from} → {row.to}
                  </code>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">{L('Names show up here.', 'नाम यहाँ दिखेंगे।')}</p>
          )}
          {planned.length > shown ? (
            <div className="row">
              <span className="hint">
                {L(
                  `Showing the first ${shown} of ${planned.length}. All of them will be renamed.`,
                  `${planned.length} में से पहले ${shown} दिख रहे हैं। नाम सभी के बदलेंगे।`,
                )}
              </span>
              <button type="button" className="btn-ghost" onClick={() => setShown((count) => count + PAGE * 5)}>
                {L('Show more', 'और दिखाएँ')}
              </button>
            </div>
          ) : null}
        </section>
        <aside className="panel">
          <label className="field">
            <span>{L('Pattern', 'पैटर्न')}</span>
            <input
              value={pattern}
              spellCheck={false}
              disabled={renaming}
              onChange={(e) => setPattern(e.target.value)}
            />
          </label>
          <p className="hint">{L('{name} {ext} {n} {nn} {date} {time}', '{name} {ext} {n} {nn} {date} {time}')}</p>
          <div className="row">
            {planned.length ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!!blocked || !!busy}
                onClick={() => void downloadZip()}
              >
                {busy === 'zip'
                  ? L('Working…', 'चल रहा है…')
                  : L('Download renamed ZIP', 'नए नामों की ZIP डाउनलोड करें')}
              </button>
            ) : null}
            {FOLDER_SUPPORTED ? (
              <button
                type="button"
                className="btn"
                disabled={!!busy || (!!folder && (!changing || !!blocked))}
                onClick={() => void (folder ? run(folder.dir, planned, false) : chooseFolder())}
              >
                {folder ? L('Rename in folder', 'फ़ोल्डर में नाम बदलें') : L('Choose folder', 'फ़ोल्डर चुनें')}
              </button>
            ) : null}
            {renaming ? (
              <button type="button" className="btn" onClick={() => abort.current?.abort()}>
                {L('Stop', 'रोकें')}
              </button>
            ) : items.length ? (
              <button
                type="button"
                className="btn"
                disabled={!!busy}
                onClick={() => {
                  takeOut(items, setItems, [], { restore: () => setFolder(folder) })
                  setFolder(null)
                  setShown(PAGE)
                  setError(null)
                }}
              >
                {L('Clear', 'साफ़ करें')}
              </button>
            ) : null}
          </div>
          {message ? <ErrorText className="rename-message">{message}</ErrorText> : null}
          <div role="status">
            {note ? <p className="status-ok rename-message">{note}</p> : null}
            {renaming ? <p>{L('Renaming. Keep this tab open.', 'नाम बदले जा रहे हैं। यह टैब खुला रखें।')}</p> : null}
            {busy === 'reading' ? <p>{L('Reading the names…', 'नाम पढ़े जा रहे हैं…')}</p> : null}
          </div>
          {progress ? (
            <label className="rename-progress">
              <span>{L(`${progress.done} of ${progress.total}`, `${progress.total} में से ${progress.done}`)}</span>
              <progress max={progress.total} value={progress.done} />
            </label>
          ) : null}
          {undo && !busy ? (
            <button type="button" className="btn" onClick={() => void run(undo.dir, undo.plan, true)}>
              {L('Put the old names back', 'पुराने नाम लौटाएँ')}
            </button>
          ) : null}
          {folder ? (
            <p className="hint">
              {L(
                'Nothing is overwritten. Each file is written again under its new name, so its modified date becomes today.',
                'किसी और फ़ाइल को मिटाया या बदला नहीं जाता। हर फ़ाइल नए नाम से दोबारा लिखी जाती है, इसलिए उसकी “बदलने की तारीख” आज की हो जाती है।',
              )}
            </p>
          ) : null}
        </aside>
      </div>
    </ToolLayout>
  )
}
