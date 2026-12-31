import { useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { jobForPath } from '../../lib/jobPages'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { destroyPdfJs, openPdf, warmPdfJs } from '../../lib/pdfJs'
import type { DocInfo, Permission, PermissionSet } from '../../lib/pdfLock'
import { useI18n } from '../../lib/i18n'

const MODES = ['protect', 'change', 'remove', 'restrict'] as const
type Mode = (typeof MODES)[number]

/** These two put a lock on, so they need a file without one. */
const forPlainFile = (mode: Mode) => mode === 'protect' || mode === 'restrict'

type State = 'plain' | 'locked' | 'restricted'

type Source = { file: File; bytes: Uint8Array; state: State }

const PERMISSIONS: [Permission, string][] = [
  ['print', 'Print'],
  ['printHigh', 'Print at high resolution'],
  ['copy', 'Copy text and images'],
  ['modify', 'Change the content'],
  ['annotate', 'Add comments and annotations'],
  ['fillForms', 'Fill in form fields'],
  ['assemble', 'Insert, rotate, or delete pages'],
  ['accessibility', 'Screen readers may extract text'],
]

const ALL: PermissionSet = {
  print: true,
  printHigh: true,
  copy: true,
  modify: true,
  annotate: true,
  fillForms: true,
  assemble: true,
  accessibility: true,
}

const STATE_TEXT: Record<State, string> = {
  plain: 'Not encrypted.',
  locked: 'Encrypted: it needs a password to open.',
  restricted: 'Encrypted with an owner password only: it opens freely but limits what readers may do.',
}

function baseName(name: string): string {
  return name.replace(/\.pdf$/i, '') || 'document'
}

const loadLock = () => import('../../lib/pdfLock')

/** Document info read with pdf.js, which always decrypts it correctly. */
async function readInfo(bytes: Uint8Array, password: string): Promise<DocInfo | undefined> {
  let doc: Awaited<ReturnType<typeof openPdf>> | null = null
  try {
    doc = await openPdf(bytes, password || undefined)
    const meta = await doc.getMetadata()
    const info = (meta.info ?? {}) as Record<string, unknown>
    const pick = (key: string) => (typeof info[key] === 'string' && info[key] ? (info[key] as string) : undefined)
    return {
      title: pick('Title'),
      author: pick('Author'),
      subject: pick('Subject'),
      keywords: pick('Keywords'),
      creator: pick('Creator'),
      producer: pick('Producer'),
    }
  } catch {
    return undefined
  } finally {
    await destroyPdfJs(doc)
  }
}

export default function PdfLockTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [source, setSource] = useState<Source | null>(null)
  const [mode, setMode] = useQueryMode<Mode>(MODES, 'protect')
  // /protect-pdf and /unlock-pdf stay on their own job and say when the file does not fit it.
  const oneJob = Boolean(jobForPath(useLocation().pathname))
  const [current, setCurrent] = useState('')
  const [userPw, setUserPw] = useState('')
  const [userPw2, setUserPw2] = useState('')
  const [ownerPw, setOwnerPw] = useState('')
  const [ownerPw2, setOwnerPw2] = useState('')
  const [perms, setPerms] = useState<PermissionSet>(ALL)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [output, setOutput] = useState<File | null>(null)
  const runId = useRef(0)

  const take = async (files: File[]) => {
    const pdf = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (!pdf) {
      setError('Drop a PDF file.')
      return
    }
    const token = ++runId.current
    setError(null)
    setDone(null)
    setOutput(null)
    setCurrent('')
    try {
      const bytes = new Uint8Array(await pdf.arrayBuffer())
      const lock = await loadLock()
      const encrypted = await lock.isEncrypted(bytes)
      const state: State = !encrypted ? 'plain' : (await lock.isRestrictOnly(bytes)) ? 'restricted' : 'locked'
      if (runId.current !== token) return
      setSource({ file: pdf, bytes, state })
      if (!oneJob && (state === 'plain') !== forPlainFile(mode)) setMode(state === 'plain' ? 'protect' : 'remove')
    } catch (err) {
      if (runId.current !== token) return
      setSource(null)
      setError(err instanceof Error ? `Could not read that PDF: ${err.message}` : 'Could not read that PDF.')
    }
  }

  useWarmEngine(warmPdfJs)

  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })

  const needsPlain = forPlainFile(mode)
  const wrongState = source
    ? needsPlain
      ? source.state !== 'plain'
        ? 'This PDF is already encrypted. Use Change password, or Remove password first.'
        : null
      : source.state === 'plain'
        ? 'This PDF has no password. Use Protect or Restrict only.'
        : null
    : null

  const check = (): string | null => {
    if (mode === 'remove') return null
    if (mode === 'restrict') {
      if (!ownerPw) return 'Enter an owner password.'
      if (ownerPw !== ownerPw2) return 'The two owner passwords do not match.'
      return null
    }
    if (!userPw && !ownerPw) return 'Enter an open password, an owner password, or both.'
    if (userPw !== userPw2) return 'The two open passwords do not match.'
    if (ownerPw && ownerPw !== ownerPw2) return 'The two owner passwords do not match.'
    if (userPw && ownerPw && userPw === ownerPw) {
      return 'Use different open and owner passwords, or leave the owner password empty.'
    }
    return null
  }

  const run = async () => {
    if (!source) return
    const problem = wrongState ?? check()
    if (problem) {
      setError(problem)
      return
    }
    const token = ++runId.current
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const lock = await loadLock()
      const base = baseName(source.file.name)
      let bytes: Uint8Array
      let name: string
      if (mode === 'protect') {
        bytes = await lock.protectPdf(source.bytes, {
          userPassword: userPw,
          ownerPassword: ownerPw,
          permissions: perms,
        })
        name = `${base}-protected.pdf`
      } else if (mode === 'restrict') {
        bytes = await lock.restrictPdf(source.bytes, ownerPw, perms)
        name = `${base}-restricted.pdf`
      } else if (mode === 'change') {
        const info = await readInfo(source.bytes, current)
        bytes = await lock.changePdfPassword(
          source.bytes,
          current,
          { userPassword: userPw, ownerPassword: ownerPw, permissions: perms },
          info,
        )
        name = `${base}-new-password.pdf`
      } else {
        const info = await readInfo(source.bytes, current)
        bytes = await lock.removePdfPassword(source.bytes, current, info)
        name = `${base}-unlocked.pdf`
      }
      if (runId.current !== token) return
      const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' })
      const saved = await downloadNamed(blob, name)
      if (runId.current !== token) return
      if (saved) {
        setOutput(new File([blob], saved, { type: 'application/pdf' }))
        setDone(
          mode === 'remove'
            ? L(
                `Saved ${saved} (${formatBytes(blob.size)}). It opens without a password now.`,
                `${saved} सहेजी गई (${formatBytes(blob.size)})। अब यह बिना पासवर्ड खुलती है।`,
              )
            : L(
                `Saved ${saved} (${formatBytes(blob.size)}), locked with AES-256.`,
                `${saved} सहेजी गई (${formatBytes(blob.size)}), AES-256 से लॉक।`,
              ),
        )
      }
    } catch (err) {
      if (runId.current !== token) return
      setError(err instanceof Error ? err.message : 'That did not work.')
    } finally {
      if (runId.current === token) setBusy(false)
    }
  }

  const type = show ? 'text' : 'password'
  const pwField = (label: string, value: string, set: (v: string) => void, hint?: string) => (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        type={type}
        autoComplete="new-password"
        spellCheck={false}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {hint ? <span className="hint">{hint}</span> : null}
    </label>
  )

  const permissionBoxes = (
    <fieldset className="plk-perms">
      <legend className="field-label">Readers may</legend>
      {PERMISSIONS.map(([key, label]) => (
        <label className="row" key={key}>
          <input
            type="checkbox"
            checked={perms[key]}
            disabled={key === 'printHigh' && !perms.print}
            onChange={(e) => setPerms((prev) => ({ ...prev, [key]: e.target.checked }))}
          />
          {label}
        </label>
      ))}
      <div className="row">
        <button type="button" className="btn btn-sm" onClick={() => setPerms(ALL)}>
          Allow all
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() =>
            setPerms({
              print: false,
              printHigh: false,
              copy: false,
              modify: false,
              annotate: false,
              fillForms: false,
              assemble: false,
              accessibility: true,
            })
          }
        >
          Restrict all
        </button>
      </div>
    </fieldset>
  )

  const action: Record<Mode, string> = {
    protect: 'Protect and download',
    change: 'Change and download',
    remove: 'Remove password and download',
    restrict: 'Restrict and download',
  }

  return (
    <ToolLayout title="PDF password" lede="Add, change, or remove a PDF password, and set what readers may do.">
      <DropZone
        accept="application/pdf,.pdf"
        label="Drop a PDF."
        hint="Set a password, change it, or take it off."
        onFiles={(files) => void take(files)}
      />

      <div className="split">
        <section className="panel">
          {source ? (
            <>
              <h2 className="plk-file">{source.file.name}</h2>
              <p className={source.state === 'plain' ? 'hint' : 'banner warn'}>
                {formatBytes(source.file.size)} · {STATE_TEXT[source.state]}
              </p>
            </>
          ) : (
            <p className="muted">No PDF loaded.</p>
          )}

          <div className="doc-seg">
            <Segmented
              label="Action"
              value={mode}
              onChange={(next) => {
                setMode(next)
                setError(null)
                setDone(null)
              }}
              options={[
                { value: 'protect', label: 'Protect' },
                { value: 'change', label: 'Change password' },
                { value: 'remove', label: 'Remove password' },
                { value: 'restrict', label: 'Restrict only' },
              ]}
            />
          </div>

          {mode === 'change' || mode === 'remove'
            ? pwField(
                source?.state === 'restricted' ? 'Owner password' : 'Current password',
                current,
                setCurrent,
                source?.state === 'restricted'
                  ? 'This file opens without a password, so lifting its limits needs the owner password.'
                  : 'The password that opens the file, or its owner password.',
              )
            : null}

          {mode === 'protect' || mode === 'change' ? (
            <div className="grid-2">
              {pwField(mode === 'change' ? 'New open password' : 'Open password', userPw, setUserPw)}
              {pwField('Repeat open password', userPw2, setUserPw2)}
              {pwField('Owner password (optional)', ownerPw, setOwnerPw)}
              {pwField('Repeat owner password', ownerPw2, setOwnerPw2)}
            </div>
          ) : null}

          {mode === 'restrict' ? (
            <div className="grid-2">
              {pwField('Owner password', ownerPw, setOwnerPw)}
              {pwField('Repeat owner password', ownerPw2, setOwnerPw2)}
            </div>
          ) : null}

          {mode !== 'remove' ? (
            <label className="row plk-show">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
              Show passwords
            </label>
          ) : null}

          <div className="row plk-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!source || busy || Boolean(wrongState)}
              onClick={() => void run()}
            >
              {busy ? 'Working…' : action[mode]}
            </button>
          </div>
          {wrongState ? <p className="hint">{wrongState}</p> : null}
          {error ? <ErrorText>{error}</ErrorText> : null}
          <StatusText busy={busy && L('Working on the PDF…', 'PDF पर काम चल रहा है…')}>{done}</StatusText>
          {output ? <SendTo from="pdflock" files={[output]} /> : null}
        </section>

        <aside className="panel">
          {mode === 'protect' || mode === 'change' || mode === 'restrict' ? permissionBoxes : null}
          <h2 className="plk-aside-title">How this works</h2>
          <ul className="plk-notes">
            <li>
              Encryption is AES-256, the strongest the PDF format offers. Current readers open it; readers older than
              about 2010 may not.
            </li>
            <li>
              The open password is the real lock: without it the file cannot be read. Pick a long one; nobody can
              recover it for you.
            </li>
            <li>
              Owner restrictions only work in readers that respect them. Many apps and libraries ignore them, so treat
              them as a polite request, not protection.
            </li>
            <li>
              Leave the owner password empty and the open password also unlocks the permissions. Without an open
              password, an owner password is required.
            </li>
            <li>
              Removing a password decrypts the file. The pages stay real text and vectors; nothing is turned into
              images.
            </li>
          </ul>
        </aside>
      </div>
    </ToolLayout>
  )
}
