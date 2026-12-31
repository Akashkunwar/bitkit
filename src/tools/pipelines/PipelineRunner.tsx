import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowUp, Download, X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { PdfGate } from '../../components/PdfGate'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { payloadFor } from '../../lib/fileRoutes'
import { formatBytes } from '../../lib/format'
import { setHandoff } from '../../lib/handoff'
import { useI18n } from '../../lib/i18n'
import { zipBlob } from '../../lib/imagePixels'
import { brokenLinks, stepTool } from '../../lib/pipelineFlow'
import { jobFor } from '../../lib/pipelineJobs'
import { runSteps, StepFailure, zipOf, type RunResult } from '../../lib/pipelineSteps'
import { countRun, missingSteps, runsByItself, startRun, titleForStep, type Pipeline } from '../../lib/pipelines'
import { plainError } from '../../lib/plainError'
import { useRemoval } from '../../lib/useRemoval'
import { useUnsavedWork } from '../../lib/unsaved'
import { usePdfGate } from '../../lib/usePdfGate'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { StepList } from './StepList'

type Props = { pipeline: Pipeline; onEdit: () => void }

const ACCEPT = { image: 'image/*,.heic,.heif', pdf: 'application/pdf,.pdf', any: '*/*' }

export function PipelineRunner({ pipeline, onEdit }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const navigate = useNavigate()
  const takeOut = useRemoval()
  const { steps } = pipeline
  const auto = runsByItself(pipeline)
  const first = jobFor(steps[0]?.toolId ?? '')
  const takes = first?.takes ?? 'any'
  const [files, setFiles] = useState<File[]>([])
  const [secrets, setSecrets] = useState<Record<number, string>>({})
  const [visible, setVisible] = useState(false)
  const [at, setAt] = useState<{ step: number; part: number } | null>(null)
  const [result, setResult] = useState<RunResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  const running = useRef<AbortController | null>(null)
  const resultHead = useRef<HTMLHeadingElement>(null)
  const headId = useId()

  useUnsavedWork(result)
  useEffect(() => () => running.current?.abort(), [])
  useEffect(() => {
    if (result) resultHead.current?.focus()
  }, [result])

  /** A result belongs to the files and settings it was made from. */
  const reset = () => {
    running.current?.abort()
    running.current = null
    setAt(null)
    setResult(null)
    setError(null)
    setStopped(false)
  }
  // The list is read anew after every run and every change in another tab, so only different steps count.
  const route = JSON.stringify(steps)
  useEffect(reset, [route])

  const gate = usePdfGate()
  const add = async (more: File[]) => {
    reset()
    // Only a run that begins with a PDF step has to look inside. Every other file goes on as it is.
    const opened = takes === 'pdf' ? await gate.open(more, { add: true }) : more.map((file) => ({ file }))
    if (opened) setFiles((list) => [...list, ...opened.map(({ file }) => file)])
  }
  usePasteFiles((pasted) => {
    if (auto && takes !== 'pdf') void add(pasted)
  })

  const asks = steps.flatMap(({ toolId }, step) =>
    (jobFor(toolId)?.fields ?? []).flatMap((field) => (field.kind === 'secret' ? [{ step, field }] : [])),
  )
  const missing = missingSteps(pipeline)
  const broken = brokenLinks(steps)
  const blocked = missing.length > 0
  const nameOf = (step: number) => titleForStep(steps[step], language)

  const run = async () => {
    const empty = asks.find(({ step }) => !secrets[step])
    if (!files.length) return setError(L('Choose a file first.', 'पहले फ़ाइल चुनें।'))
    if (empty) return setError(L('Type the password first.', 'पहले पासवर्ड लिखें।'))
    reset()
    const control = new AbortController()
    running.current = control
    setAt({ step: 0, part: 0 })
    try {
      const made = await runSteps(steps, files, {
        signal: control.signal,
        secrets,
        onProgress: (step, part) => {
          if (running.current === control) setAt({ step, part })
        },
      })
      if (running.current !== control) return undefined
      setResult(made)
      void countRun(pipeline.id).catch(() => undefined)
    } catch (err) {
      if (running.current !== control) return undefined
      if (err instanceof StepFailure) {
        const where = L(`Step ${err.step + 1}, ${nameOf(err.step)}`, `चरण ${err.step + 1}, ${nameOf(err.step)}`)
        const why = err.copy?.[language] ?? plainError(err.message, language)
        setError(`${where}${err.file ? ` (${err.file})` : ''}: ${why}`)
      } else setError(L('The pipeline could not finish. Try again.', 'पाइपलाइन पूरी नहीं हो सकी। दोबारा कोशिश करें।'))
    } finally {
      if (running.current === control) {
        running.current = null
        setAt(null)
      }
    }
    return undefined
  }

  const stop = () => {
    reset()
    setStopped(true)
  }

  const byHand = async () => {
    const tool = stepTool(steps[0].toolId)
    if (!tool) return
    startRun(pipeline)
    void countRun(pipeline.id).catch(() => undefined)
    if (files.length) setHandoff({ ...(await payloadFor(tool, files)), from: 'pipeline' })
    navigate(tool.path, { state: { handoff: Date.now() } })
  }

  const move = (index: number, by: -1 | 1) => {
    reset()
    setFiles((list) => {
      const next = [...list]
      ;[next[index], next[index + by]] = [next[index + by], next[index]]
      return next
    })
  }

  const downloadAll = async () => {
    if (!result) return
    const zip = await zipOf(result.files, zipBlob)
    await downloadNamed(zip, `${pipeline.name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'pipeline'}.zip`)
  }

  const size = (list: File[]) => formatBytes(list.reduce((sum, file) => sum + file.size, 0))
  const joins = steps[0]?.toolId === 'pages' && steps[0].settings?.what === 'merge'

  return (
    <>
      <section className="panel pl-panel" aria-labelledby={headId}>
        <div className="pl-run-head">
          <h2 id={headId}>{pipeline.name}</h2>
          <button type="button" className="btn btn-sm" onClick={onEdit}>
            {L('Edit', 'बदलें')}
          </button>
        </div>
        <StepList steps={steps} at={at?.step ?? null} />

        {auto ? (
          <>
            <DropZone
              accept={ACCEPT[takes]}
              multiple
              compact={files.length > 0}
              sample={files.length ? undefined : joins ? 'pdf-pair' : undefined}
              label={
                files.length
                  ? L('Add more files', 'और फ़ाइलें जोड़ें')
                  : takes === 'image'
                    ? L('Drop your pictures here.', 'अपनी तस्वीरें यहाँ छोड़ें।')
                    : takes === 'pdf'
                      ? L('Drop your PDFs here.', 'अपनी PDF यहाँ छोड़ें।')
                      : L('Drop your files here.', 'अपनी फ़ाइलें यहाँ छोड़ें।')
              }
              onFiles={(more) => void add(more)}
            />
            <PdfGate gate={gate} />
            {files.length ? (
              <ul className="file-list pl-files">
                {files.map((file, index) => (
                  <li key={`${index}-${file.name}`} className="file-row">
                    <span className="file-row-name" title={file.name}>
                      {file.name}
                    </span>
                    <span className="file-row-meta">{formatBytes(file.size)}</span>
                    {files.length > 1 ? (
                      <>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={index === 0}
                          aria-label={L(`Move ${file.name} up`, `${file.name} को ऊपर ले जाएँ`)}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUp size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={index === files.length - 1}
                          aria-label={L(`Move ${file.name} down`, `${file.name} को नीचे ले जाएँ`)}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDown size={16} aria-hidden="true" />
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={L(`Remove ${file.name}`, `${file.name} हटाएँ`)}
                      onClick={() => {
                        reset()
                        takeOut(
                          files,
                          setFiles,
                          files.filter((item) => item !== file),
                          { name: file.name },
                        )
                      }}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {asks.map(({ step, field }) => (
              <label key={step} className="field pl-name">
                <span>{field.label[language]}</span>
                <input
                  type={visible ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={secrets[step] ?? ''}
                  onChange={(event) => {
                    reset()
                    setSecrets((all) => ({ ...all, [step]: event.target.value }))
                  }}
                />
                <span className="hint">
                  {L(
                    'Write it down. A PDF cannot be opened if its password is lost.',
                    'इसे लिखकर रखें। पासवर्ड खो जाए तो PDF नहीं खुल सकती।',
                  )}
                </span>
              </label>
            ))}
            {asks.length ? (
              <label className="pl-check">
                <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
                <span>{L('Show the password', 'पासवर्ड दिखाएँ')}</span>
              </label>
            ) : null}
            {at ? (
              <JobProgress
                label={L(
                  `Step ${at.step + 1} of ${steps.length}: ${nameOf(at.step)}`,
                  `${steps.length} में से चरण ${at.step + 1}: ${nameOf(at.step)}`,
                )}
                value={(at.step + at.part) / steps.length}
                onStop={stop}
              />
            ) : (
              <div className="row">
                <button type="button" className="btn btn-primary" disabled={!files.length} onClick={() => void run()}>
                  {files.length > 1
                    ? L(`Run on ${files.length} files`, `${files.length} फ़ाइलों पर चलाएँ`)
                    : L('Run', 'चलाएँ')}
                </button>
                <button type="button" className="btn" onClick={() => void byHand()}>
                  {L('Do it step by step', 'एक-एक चरण करके करें')}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <p>
              {blocked
                ? L(
                    'This pipeline cannot run until the step with the missing tool is changed.',
                    'जब तक ग़ायब उपकरण वाला चरण नहीं बदलता, यह पाइपलाइन नहीं चल सकती।',
                  )
                : broken.length
                  ? L(
                      'You can still walk through it, but one step cannot take over the result of the step before it.',
                      'आप इसे फिर भी एक-एक करके कर सकते हैं, पर एक चरण पिछले चरण का नतीजा नहीं ले सकता।',
                    )
                  : L(
                      'You do this one step by step. Each tool opens with the last result in it, and a bar at the top takes you on.',
                      'इसे आप एक-एक चरण करके करते हैं। हर उपकरण पिछले नतीजे के साथ खुलता है, और ऊपर की पट्टी आपको आगे ले जाती है।',
                    )}
            </p>
            <div className="row">
              <button type="button" className="btn btn-primary" disabled={blocked} onClick={() => void byHand()}>
                {L('Start', 'शुरू करें')}
              </button>
            </div>
          </>
        )}
        <ErrorText>{error}</ErrorText>
        <StatusText tone={result ? 'ok' : 'quiet'}>
          {stopped
            ? L('Stopped. Nothing was made.', 'रोक दिया। कुछ नहीं बना।')
            : result
              ? L(
                  `Done. ${result.files.length} ${result.files.length === 1 ? 'file is' : 'files are'} ready to save.`,
                  `हो गया। ${result.files.length} ${result.files.length === 1 ? 'फ़ाइल' : 'फ़ाइलें'} सेव करने के लिए तैयार।`,
                )
              : null}
        </StatusText>
      </section>

      {result ? (
        <section className="panel pl-panel">
          <h2 ref={resultHead} tabIndex={-1} className="pl-result-head">
            {L('Result', 'नतीजा')}
          </h2>
          <p className="hint">
            {L(`Was ${size(files)}, now ${size(result.files)}.`, `पहले ${size(files)}, अब ${size(result.files)}।`)}
          </p>
          {result.notes.length ? (
            <ul className="banner warn pl-notes">
              {result.notes.map((note, index) => (
                <li key={index}>
                  {note.file ? <strong>{note.file}: </strong> : null}
                  {note.copy[language]}
                </li>
              ))}
            </ul>
          ) : null}
          <ul className="file-list pl-files">
            {result.files.map((file) => (
              <li key={file.name} className="file-row">
                <span className="file-row-name" title={file.name}>
                  {file.name}
                </span>
                <span className="file-row-meta">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={L(`Download ${file.name}`, `${file.name} डाउनलोड करें`)}
                  onClick={() => void downloadNamed(file, file.name)}
                >
                  <Download size={15} aria-hidden="true" />
                  {L('Download', 'डाउनलोड')}
                </button>
              </li>
            ))}
          </ul>
          {result.files.length > 1 ? (
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => void downloadAll()}>
                {L('Download all in one ZIP', 'सब एक ZIP में डाउनलोड करें')}
              </button>
            </div>
          ) : null}
          <SendTo from="pipelines" files={result.files} />
        </section>
      ) : null}
    </>
  )
}
