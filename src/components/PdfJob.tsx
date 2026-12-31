import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatBytes } from '../lib/format'
import { useI18n } from '../lib/i18n'
import type { PdfJob, PdfMade } from '../lib/usePdfJob'
import { DropZone } from './DropZone'
import { ErrorText } from './ErrorText'
import { JobProgress } from './JobProgress'
import { PdfGate } from './PdfGate'
import { SendTo } from './SendTo'
import { StatusText } from './StatusText'
import './pdfGate.css'

type FilesProps<Info, Note> = {
  job: PdfJob<Info, Note>
  label: string
  hint?: string
  multiple?: boolean
  /** A few words on what was found in a file, shown beside its size. */
  about?: (info: Info) => string
  /** False where an example makes no sense. */
  sample?: false
  /** False on the page of Repair PDF itself. */
  repairLink?: boolean
}

/** The file box, the question for a password, what went wrong, and the list of files. */
export function PdfJobFiles<Info, Note>({
  job,
  label,
  hint,
  multiple = true,
  about,
  sample,
  repairLink = true,
}: FilesProps<Info, Note>) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const names = job.broken.map((name) => `“${name}”`).join(', ')
  return (
    <>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={multiple}
        compact={job.items.length > 0}
        label={job.items.length ? L('Use another PDF', 'दूसरी PDF लें') : label}
        hint={hint}
        sample={sample}
        onFiles={(files) => void job.take(multiple ? files : files.slice(0, 1))}
      />
      <PdfGate gate={job.gate} />
      <ErrorText>{job.error}</ErrorText>
      {names ? (
        <ErrorText as="div">
          <span>
            {L(`Could not be read: ${names}. It may be damaged.`, `पढ़ी नहीं जा सकी: ${names}। शायद फ़ाइल ख़राब है।`)}{' '}
            {repairLink ? <Link to="/repair-pdf">{L('Try to repair it', 'इसे ठीक करके देखें')}</Link> : null}
          </span>
        </ErrorText>
      ) : null}
      <StatusText busy={job.reading && L('Reading the PDF…', 'PDF पढ़ी जा रही है…')} />
      {job.items.length ? (
        <ul className="file-list">
          {job.items.map((item) => (
            <li key={item.id} className="file-row">
              <span className="file-row-name" title={item.file.name}>
                {item.file.name}
              </span>
              <span className="file-row-meta">
                {[about?.(item.info), formatBytes(item.file.size)].filter(Boolean).join(' · ')}
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={L(`Remove ${item.file.name}`, `${item.file.name} हटाएँ`)}
                onClick={() => job.remove(item.id)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}

type ResultProps<Info, Note> = {
  job: PdfJob<Info, Note>
  /** The tool's id. */
  from: string
  /** What happened to one file. Shown under its name. */
  report: (made: PdfMade<Note>) => ReactNode
}

/** Progress while it works, then what was done, with Save, Share and Send to. */
export function PdfJobResult<Info, Note>({ job, from, report }: ResultProps<Info, Note>) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { running, made, output } = job
  if (running) {
    const count = running.of > 1 ? ` (${running.at}/${running.of})` : ''
    return (
      <JobProgress
        label={L(`Working on ${running.name}${count}`, `${running.name} पर काम चल रहा है${count}`)}
        value={running.part}
        onStop={job.stop}
      />
    )
  }
  return (
    <>
      <StatusText>
        {output
          ? made.length === 1
            ? L(
                `Done. The new PDF is ${formatBytes(made[0].after)}, it was ${formatBytes(made[0].before)}.`,
                `हो गया। नई PDF ${formatBytes(made[0].after)} की है, पहले ${formatBytes(made[0].before)} की थी।`,
              )
            : L(`Done. ${made.length} PDFs are in one ZIP file.`, `हो गया। ${made.length} PDF एक ZIP फ़ाइल में हैं।`)
          : null}
      </StatusText>
      {output ? (
        <div className="pdf-made">
          {made.map((item) => (
            <div key={item.name}>
              {made.length > 1 ? <strong>{item.name}</strong> : null}
              {report(item)}
            </div>
          ))}
          <div className="row">
            <button type="button" className="btn" onClick={() => void job.save()}>
              {made.length === 1
                ? L('Save the PDF again', 'PDF फिर से सेव करें')
                : L('Save the ZIP again', 'ZIP फिर से सेव करें')}
            </button>
          </div>
          <SendTo from={from} files={[output]} />
        </div>
      ) : null}
    </>
  )
}
