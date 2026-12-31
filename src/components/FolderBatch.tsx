import { useRef, useState } from 'react'
import {
  ensurePermission,
  ensureSubfolder,
  FOLDER_SUPPORTED,
  pickDirectory,
  readDirectory,
  runBatch,
  uniqueName,
  writeFile,
  type BatchProgress,
} from '../lib/folder'
import { triggerDownload } from '../lib/download'
import { useI18n } from '../lib/i18n'
import { plainError } from '../lib/plainError'
import { zipStore, type ZipEntry } from '../lib/zip'
import { ErrorText } from './ErrorText'
import { JobProgress } from './JobProgress'
import { StatusText } from './StatusText'

type Props = {
  /** Extensions to pick up, lower case and without the dot. */
  extensions: string[]
  /** Subfolder created inside the chosen directory for results. */
  outputFolder: string
  /** Turns one input file into one output file. */
  process: (file: File) => Promise<{ name: string; blob: Blob }>
  /** Where the browser cannot write into a folder: takes the chosen files. Left out, the results come back as one ZIP. */
  onFilesPicked?: (files: File[]) => void
  label?: string
}

/**
 * Runs a tool across a whole folder, writing results into a subfolder.
 *
 * Only Chromium-family browsers expose File System Access. Elsewhere this
 * offers multi-file selection instead of hiding, so the feature degrades to
 * something usable rather than disappearing.
 */
export function FolderBatch({ extensions, outputFolder, process, onFilesPicked, label }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [progress, setProgress] = useState<BatchProgress | null>(null)
  const [summary, setSummary] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const showFailures = (failed: { name: string; reason: string }[]) => {
    if (failed.length) setError(failed.map((f) => `${f.name}: ${plainError(f.reason, language)}`).join('\n'))
  }
  const countFailures = (failed: unknown[]) =>
    failed.length ? L(` ${failed.length} could not be processed.`, ` ${failed.length} नहीं हो सकीं।`) : ''

  /** The same work for a browser that can only hand over files. */
  const runToZip = async (files: File[]) => {
    setError(null)
    setSummary(null)
    setRunning(true)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const used = new Set<string>()
      const entries: ZipEntry[] = []
      const result = await runBatch(
        files.map((file) => ({ file, relativePath: file.name })),
        async (file) => {
          const output = await process(file)
          entries.push({ name: uniqueName(output.name, used), data: new Uint8Array(await output.blob.arrayBuffer()) })
          return { name: output.name, blob: new Blob() }
        },
        setProgress,
        controller.signal,
      )
      if (entries.length) {
        const zip = zipStore(entries)
        triggerDownload(
          new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
          `${outputFolder}.zip`,
        )
      }
      setSummary(
        L(
          `Put ${entries.length} ${entries.length === 1 ? 'file' : 'files'} into ${outputFolder}.zip.`,
          `${outputFolder}.zip में ${entries.length} फ़ाइलें डाली गईं।`,
        ) + countFailures(result.failed),
      )
      showFailures(result.failed)
    } catch (err) {
      setError(err instanceof Error ? err.message : L('That did not work.', 'यह नहीं हो सका।'))
    } finally {
      setRunning(false)
      setProgress(null)
      abortRef.current = null
    }
  }

  const run = async () => {
    setError(null)
    setSummary(null)
    try {
      const dir = await pickDirectory('readwrite')
      if (!dir) return
      if (!(await ensurePermission(dir, 'readwrite'))) {
        setError(
          L(
            'The browser was not allowed to write there, so nothing was changed.',
            'ब्राउज़र को वहाँ लिखने की अनुमति नहीं मिली, इसलिए कुछ नहीं बदला।',
          ),
        )
        return
      }

      const files = await readDirectory(dir, { extensions })
      if (!files.length) {
        setError(
          L(
            `No matching files in that folder (looking for ${extensions.join(', ')}).`,
            `उस फ़ोल्डर में सही फ़ाइलें नहीं मिलीं (चाहिए: ${extensions.join(', ')})।`,
          ),
        )
        return
      }

      setRunning(true)
      const controller = new AbortController()
      abortRef.current = controller

      const out = await ensureSubfolder(dir, outputFolder)
      // Written as they finish, so a folder of any size fits in memory. a.png and a.jpg may both become a.webp.
      const used = new Set<string>()
      const result = await runBatch(
        files,
        async (file) => {
          const output = await process(file)
          const name = uniqueName(output.name, used)
          await writeFile(out, name, output.blob)
          return { name, blob: new Blob() }
        },
        setProgress,
        controller.signal,
      )

      setSummary(
        L(
          `Wrote ${result.outputs.length} ${result.outputs.length === 1 ? 'file' : 'files'} into ${dir.name}/${outputFolder}.`,
          `${dir.name}/${outputFolder} में ${result.outputs.length} फ़ाइलें लिखी गईं।`,
        ) + countFailures(result.failed),
      )
      showFailures(result.failed)
    } catch (err) {
      setError(err instanceof Error ? err.message : L('That did not work.', 'यह नहीं हो सका।'))
    } finally {
      setRunning(false)
      setProgress(null)
      abortRef.current = null
    }
  }

  const bar =
    running && progress ? (
      <JobProgress
        label={
          L(`${progress.done} of ${progress.total}`, `${progress.total} में से ${progress.done}`) +
          (progress.current ? ` · ${progress.current}` : '')
        }
        value={progress.total ? progress.done / progress.total : undefined}
        onStop={() => abortRef.current?.abort()}
      />
    ) : null

  return (
    <div className="batch-row">
      {FOLDER_SUPPORTED ? (
        <>
          <button type="button" className="btn" disabled={running} onClick={() => void run()}>
            {running
              ? L('Working through the folder…', 'फ़ोल्डर पर काम चल रहा है…')
              : (label ?? L('Do a whole folder', 'पूरा फ़ोल्डर एक साथ करें'))}
          </button>
          {bar ?? (
            <span className="hint">
              {L(
                `Results go into a new “${outputFolder}” folder inside it. Your originals stay as they are, and folders inside it are left out.`,
                `नतीजे उसी के अंदर नए “${outputFolder}” फ़ोल्डर में जाते हैं। मूल फ़ाइलें वैसी ही रहती हैं, और अंदर के फ़ोल्डर छोड़ दिए जाते हैं।`,
              )}
            </span>
          )}
        </>
      ) : (
        <>
          <button type="button" className="btn" disabled={running} onClick={() => fileInput.current?.click()}>
            {L('Choose many files', 'कई फ़ाइलें चुनें')}
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            aria-label={L('Choose many files', 'कई फ़ाइलें चुनें')}
            accept={extensions.map((e) => `.${e}`).join(',')}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              if (files.length) void (onFilesPicked ? onFilesPicked(files) : runToZip(files))
              event.target.value = ''
            }}
          />
          {bar ?? (
            <span className="hint">
              {onFilesPicked
                ? L(
                    'This browser cannot write into a folder. Pick the files here and download the results.',
                    'यह ब्राउज़र फ़ोल्डर में नहीं लिख सकता। फ़ाइलें यहाँ चुनें और नतीजे डाउनलोड करें।',
                  )
                : L(
                    'This browser cannot write into a folder. The results come back as one ZIP.',
                    'यह ब्राउज़र फ़ोल्डर में नहीं लिख सकता। नतीजे एक ZIP में मिलेंगे।',
                  )}
            </span>
          )}
        </>
      )}

      <StatusText>{summary}</StatusText>
      <ErrorText className="batch-errors">{error}</ErrorText>
    </div>
  )
}
