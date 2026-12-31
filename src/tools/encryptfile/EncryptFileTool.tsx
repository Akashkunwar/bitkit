import { useId, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { zipStore } from '../../lib/zip'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { decryptBlob, encryptBlob, ITERATIONS, passwordHint, type Progress } from '../../lib/fileCrypt'
import { useQueryMode } from '../../lib/useQueryMode'
import { useI18n } from '../../lib/i18n'
import { useRemoval } from '../../lib/useRemoval'
import { showNumber } from '../../lib/numberStyle'

const MODE_IDS = ['encrypt', 'decrypt'] as const
type Mode = (typeof MODE_IDS)[number]
type Result = { source: string; name: string; blob?: Blob; error?: string }
type Status = { index: number; total: number; stage: string; fraction: number }

const STAGE: Record<string, string> = {
  reading: 'Reading',
  deriving: 'Stretching the password',
  working: 'Encrypting',
  done: 'Done',
}

const LARGE = 400 * 1024 * 1024

export default function EncryptFileTool() {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'encrypt')
  const [files, setFiles] = useState<File[]>([])
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const [status, setStatus] = useState<Status | null>(null)
  const [error, setError] = useState<string | null>(null)
  const showId = useId()
  const hasCrypto = typeof crypto !== 'undefined' && Boolean(crypto.subtle)

  const strength = useMemo(() => passwordHint(password), [password])
  const total = files.reduce((sum, f) => sum + f.size, 0)
  const mismatch = mode === 'encrypt' && confirm !== '' && confirm !== password
  const busy = status != null

  const switchMode = (next: Mode) => {
    setMode(next)
    setFiles([])
    setResults([])
    setError(null)
    setConfirm('')
  }

  const addFiles = (incoming: File[]) => {
    setResults([])
    setError(null)
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}:${f.lastModified}`))
      return [...prev, ...incoming.filter((f) => !seen.has(`${f.name}:${f.size}:${f.lastModified}`))]
    })
  }

  usePasteFiles(addFiles)

  const run = async () => {
    setError(null)
    if (!files.length) return setError('Add a file first.')
    if (!password) return setError('Enter a password.')
    if (mode === 'encrypt' && password !== confirm) return setError('The two passwords do not match.')
    const out: Result[] = []
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index]
      const onProgress: Progress = (stage, fraction) => {
        const label = stage === 'working' && mode === 'decrypt' ? 'Decrypting' : STAGE[stage]
        setStatus({ index, total: files.length, stage: label, fraction })
      }
      onProgress('reading', 0)
      try {
        if (mode === 'encrypt') {
          const bytes = await encryptBlob(file, file.name, password, { onProgress })
          out.push({
            source: file.name,
            name: `${file.name}.enc`,
            blob: new Blob([bytes as BlobPart], { type: 'application/octet-stream' }),
          })
        } else {
          const opened = await decryptBlob(file, password, onProgress)
          out.push({ source: file.name, name: opened.name, blob: new Blob([opened.data as BlobPart]) })
        }
      } catch (err) {
        const message =
          err instanceof RangeError
            ? 'This file is too large for the memory this tab has.'
            : err instanceof Error
              ? err.message
              : 'Could not process this file.'
        out.push({ source: file.name, name: file.name, error: message })
      }
      setResults([...out])
    }
    setStatus(null)
  }

  const downloadAll = async () => {
    const ok = results.filter((r): r is Result & { blob: Blob } => Boolean(r.blob))
    const used = new Set<string>()
    const entries = await Promise.all(
      ok.map(async (r) => {
        let name = r.name
        for (let n = 2; used.has(name); n += 1) name = r.name.replace(/(\.[^.]*)?$/, ` (${n})$1`)
        used.add(name)
        return { name, data: new Uint8Array(await r.blob.arrayBuffer()) }
      }),
    )
    const zip = zipStore(entries)
    await downloadNamed(
      new Blob([zip as BlobPart], { type: 'application/zip' }),
      mode === 'encrypt' ? 'encrypted.zip' : 'decrypted.zip',
    )
  }

  if (!hasCrypto) {
    return (
      <ToolLayout title="Encrypt file" lede="Lock any file with a password using AES-256-GCM, or open one again.">
        <ErrorText>This browser has no WebCrypto here. Open the page over HTTPS to encrypt files.</ErrorText>
      </ToolLayout>
    )
  }

  const good = results.filter((r) => r.blob)

  return (
    <ToolLayout title="Encrypt file" lede="Lock any file with a password using AES-256-GCM, or open one again.">
      <Segmented
        label="Action"
        value={mode}
        onChange={switchMode}
        options={[
          { value: 'encrypt', label: 'Encrypt' },
          { value: 'decrypt', label: 'Decrypt' },
        ]}
      />

      <DropZone
        sample={mode === 'decrypt' ? false : 'text'}
        accept={mode === 'decrypt' ? '.enc,application/octet-stream' : '*/*'}
        multiple
        label={mode === 'encrypt' ? 'Drop files to lock, or paste.' : 'Drop .enc files to open, or paste.'}
        hint={mode === 'encrypt' ? 'Any file type. Each becomes <name>.enc.' : 'Files locked by this tool.'}
        onFiles={addFiles}
      />

      {files.length ? (
        <div className="stack">
          <ul className="file-list">
            {files.map((file, i) => (
              <li key={`${file.name}-${i}`} className="file-row">
                <span className="file-row-name">{file.name}</span>
                <span className="file-row-meta">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={busy}
                  aria-label={`Remove ${file.name}`}
                  onClick={() => {
                    takeOut(
                      files,
                      setFiles,
                      files.filter((_, j) => j !== i),
                      { name: file.name, restore: () => setResults(results) },
                    )
                    setResults([])
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          {total > LARGE ? (
            <p className="hint">
              {formatBytes(total)} in all. Each file is held in memory about twice while it is processed, so very large
              files can fail on phones.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="panel stack">
        <div className="grid-2">
          <label className="field">
            <span>Password</span>
            <input
              className="text-input"
              type={show ? 'text' : 'password'}
              value={password}
              autoComplete={mode === 'encrypt' ? 'new-password' : 'current-password'}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {mode === 'encrypt' ? (
            <label className="field">
              <span>Confirm password</span>
              <input
                className="text-input"
                type={show ? 'text' : 'password'}
                value={confirm}
                autoComplete="new-password"
                aria-invalid={mismatch}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          ) : null}
        </div>
        <label className="dv2-check" htmlFor={showId}>
          <input id={showId} type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show password
        </label>
        {mode === 'encrypt' && password ? (
          <p className={strength.tone === 'bad' ? 'status-bad' : 'hint'} data-tone={strength.tone}>
            {strength.label} About {strength.bits} bits.
          </p>
        ) : null}
        {mismatch ? <ErrorText>The two passwords do not match.</ErrorText> : null}
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={busy || !files.length} onClick={() => void run()}>
            {busy
              ? 'Working…'
              : `${mode === 'encrypt' ? 'Encrypt' : 'Decrypt'} ${files.length > 1 ? `${files.length} files` : 'file'}`}
          </button>
        </div>
        {status ? (
          <JobProgress
            label={
              (status.total > 1
                ? L(
                    `File ${status.index + 1} of ${status.total}. `,
                    `${status.total} में से फ़ाइल ${status.index + 1}। `,
                  )
                : '') + (mode === 'encrypt' ? L('Locking', 'लॉक हो रही है') : L('Opening', 'खुल रही है'))
            }
            value={
              (status.index +
                (status.stage === 'Reading' ? status.fraction * 0.5 : status.stage === 'Done' ? 1 : 0.6)) /
              status.total
            }
          />
        ) : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
        <p className="hint">
          AES-256-GCM with a key from PBKDF2-SHA256 ({showNumber(ITERATIONS)} rounds), a random salt, and a random IV.
          The original file name is locked inside too. There is no way to recover a forgotten password.
        </p>
      </div>

      {results.length ? (
        <section className="panel stack dev-panel" aria-live="polite">
          <h2 className="dv2-h">{mode === 'encrypt' ? 'Locked files' : 'Opened files'}</h2>
          <ul className="file-list">
            {results.map((r, i) => (
              <li key={`${r.source}-${i}`} className="file-row">
                <span className="file-row-name">{r.name}</span>
                {r.blob ? (
                  <>
                    <span className="file-row-meta">{formatBytes(r.blob.size)}</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => r.blob && void downloadNamed(r.blob, r.name)}
                    >
                      Download
                    </button>
                  </>
                ) : (
                  <ErrorText as="span" className="dv2-rowerr">
                    {r.error}
                  </ErrorText>
                )}
              </li>
            ))}
          </ul>
          {good.length > 1 ? (
            <div className="row">
              <button type="button" className="btn" onClick={() => void downloadAll()}>
                Download all as .zip
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      <details className="dv2-details">
        <summary>File format</summary>
        <p className="hint">
          Bytes 0–8 are <code>BITKITENC</code>, byte 9 is the version (1), bytes 10–13 the PBKDF2 rounds (big-endian),
          14–29 the salt, 30–41 the IV, then the AES-GCM ciphertext and its 16-byte tag. The 42 header bytes are
          authenticated as additional data. Inside, a 2-byte name length and the UTF-8 name come before the file bytes.
        </p>
      </details>
    </ToolLayout>
  )
}
