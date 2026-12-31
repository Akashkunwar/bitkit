import { useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { algoForDigest, hashFile, hashesMatch, HASH_ALGOS, type HashAlgo } from '../../lib/checksum'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemoval } from '../../lib/useRemoval'

/** One row per file, never per name: a changed copy often keeps the name and even the size of the original. */
type Row = {
  id: number
  file: File
  name: string
  size: number
  digests: Partial<Record<HashAlgo, string>>
  error?: string
}

export default function ChecksumTool() {
  const takeOut = useRemoval()
  const [algo, setAlgo] = useQueryMode<HashAlgo>(HASH_ALGOS, 'SHA-256', 'hash')
  const [rows, setRows] = useState<Row[]>([])
  const [expected, setExpected] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const { copied, copy } = useCopied()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)

  const nextId = useRef(0)

  const run = async (list: Row[], which: HashAlgo) => {
    setBusy(true)
    const change = (id: number, patch: (row: Row) => Row) =>
      setRows((current) => current.map((row) => (row.id === id ? patch(row) : row)))
    try {
      for (const { id, file } of list) {
        try {
          const digest = await hashFile(file, which, setProgress)
          change(id, (row) => ({ ...row, error: undefined, digests: { ...row.digests, [which]: digest } }))
        } catch (err) {
          const error =
            err instanceof Error ? err.message : L('Could not hash this file.', 'इस फ़ाइल का हैश नहीं बन सका।')
          change(id, (row) => ({ ...row, error }))
        }
      }
    } finally {
      setBusy(false)
      setProgress(0)
    }
  }

  const take = (files: File[]) => {
    const added = files.map((file) => {
      nextId.current += 1
      return { id: nextId.current, file, name: file.name, size: file.size, digests: {} }
    })
    setRows((current) => [...current, ...added])
    void run(added, algo)
  }

  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })

  const switchAlgo = (next: HashAlgo) => {
    setAlgo(next)
    const missing = rows.filter((row) => !row.digests[next])
    if (missing.length) void run(missing, next)
  }

  const guessed = algoForDigest(expected)
  const matches = expected.trim()
    ? rows.filter((r) => Object.values(r.digests).some((d) => d && hashesMatch(d, expected)))
    : []

  return (
    <ToolLayout title="Checksum" lede="Check that a download arrived whole, or get the fingerprint of a file.">
      <DropZone
        accept="*/*"
        multiple
        label="Drop one or more files to hash."
        hint="Large files are read in chunks, so the tab stays responsive."
        onFiles={take}
      />

      <section className="panel">
        <div className="ck-controls">
          <label className="field ck-algo">
            <span>Algorithm</span>
            <select className="text-input" value={algo} onChange={(e) => switchAlgo(e.target.value as HashAlgo)}>
              {HASH_ALGOS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label className="field ck-expected">
            <span>Expected hash — paste one to compare</span>
            <input
              className="text-input ck-mono"
              spellCheck={false}
              autoComplete="off"
              placeholder="e2c1… or sha256:e2c1…"
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
            />
          </label>
        </div>

        {expected.trim() ? (
          matches.length ? (
            <p className="banner ok ck-verdict">
              {rows.length === 1
                ? L(`Match: ${matches[0].name} has that hash.`, `मेल खाता है: ${matches[0].name} का हैश यही है।`)
                : L(
                    `${matches.length} of ${rows.length} files match. Look for “Match” below.`,
                    `${rows.length} में से ${matches.length} फ़ाइलें मेल खाती हैं। नीचे “मेल खाता है” देखें।`,
                  )}
            </p>
          ) : (
            <div className="banner warn ck-verdict">
              <span>
                {rows.length ? 'No match' : 'No file hashed yet'}
                {guessed && guessed !== algo ? ` — that looks like a ${guessed} digest.` : '.'}
              </span>
              {guessed && guessed !== algo ? (
                <button type="button" className="btn btn-sm" onClick={() => switchAlgo(guessed)}>
                  Switch to {guessed}
                </button>
              ) : null}
            </div>
          )
        ) : null}

        {busy ? (
          <div
            className="meter"
            role="progressbar"
            aria-label="Hashing"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div className="meter-fill" data-score="4" style={{ width: `${Math.max(4, progress * 100)}%` }} />
          </div>
        ) : null}

        <StatusText busy={busy && L('Reading the file…', 'फ़ाइल पढ़ी जा रही है…')}>
          {rows.some((row) => row.digests[algo])
            ? L(
                `${algo} ready for ${rows.filter((row) => row.digests[algo]).length} of ${rows.length}.`,
                `${rows.length} में से ${rows.filter((row) => row.digests[algo]).length} का ${algo} तैयार है।`,
              )
            : null}
        </StatusText>

        {rows.length ? (
          <>
            <div className="panel-title ck-head">
              <h3>
                {rows.length} file{rows.length === 1 ? '' : 's'}
              </h3>
              <button type="button" className="btn btn-sm" onClick={() => takeOut(rows, setRows, [])}>
                Clear
              </button>
            </div>
            <div className="ck-files">
              {rows.map((row) => (
                <div key={row.id} className="ck-file" data-match={matches.includes(row) || undefined}>
                  <p className="ck-name">
                    <strong>{row.name}</strong> <span className="hint">{formatBytes(row.size)}</span>
                    {matches.includes(row) ? (
                      <span className="status-ok"> {L('Match', 'मेल खाता है')}</span>
                    ) : expected.trim() && row.digests[guessed ?? algo] ? (
                      <ErrorText as="span"> {L('No match', 'मेल नहीं खाता')}</ErrorText>
                    ) : null}
                  </p>
                  {row.error ? <ErrorText>{row.error}</ErrorText> : null}
                  <div className="kv-rows">
                    {Object.entries(row.digests).map(([name, digest]) => (
                      <div key={name} className="kv-row">
                        <span className="kv-label">{name}</span>
                        <code className="kv-out">{digest}</code>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void copy(digest as string, `${row.id}-${name}`)}
                        >
                          {copied === `${row.id}-${name}` ? 'Copied ✓' : 'Copy'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="hint">Hashes show here. Switching the algorithm re-hashes the files you dropped.</p>
        )}
      </section>
    </ToolLayout>
  )
}
