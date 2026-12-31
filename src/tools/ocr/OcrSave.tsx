import { useEffect, useRef, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { Segmented } from '../../components/Segmented'
import { downloadNamed } from '../../lib/download'
import { uniqueName } from '../../lib/folder'
import { useI18n } from '../../lib/i18n'
import { zipBlob } from '../../lib/imagePixels'
import { searchablePdf, textBlocks, type OcrPage } from '../../lib/ocrPages'
import type { CarryNotes } from '../../lib/pdfCarry'
import { carryCaution } from '../../lib/pdfCautions'
import type { OcrPages, OcrSettings } from './useOcrPages'

type Props = {
  ocr: OcrPages
  settings: OcrSettings
  text: string
  made: File[]
  onMade: (files: File[]) => void
}

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** The files the read pages can be saved as. */
export function OcrSave({ ocr, settings, text, onMade }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { sources, slots, pages } = ocr
  const [together, setTogether] = useState<'one' | 'each'>('one')
  const [at, setAt] = useState<{ done: number; of: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [caution, setCaution] = useState<string | null>(null)
  const run = useRef<AbortController | null>(null)
  useEffect(() => () => run.current?.abort(), [])
  useEffect(() => {
    run.current?.abort()
    setCaution(null)
    setError(null)
  }, [slots, pages])

  const read = slots.filter(({ key }) => pages[key])
  const files = sources.filter(({ id }) => read.some(({ source }) => source.id === id))
  const base = (sources[0]?.file.name ?? 'ocr').replace(/\.[^.]+$/, '') || 'ocr'

  const saveWord = async () => {
    setError(null)
    try {
      const { buildDocx } = await import('../../lib/docx')
      const texts = read.length ? read.map(({ key }) => pages[key].text) : [text]
      const bytes = buildDocx(textBlocks(texts, settings.layout))
      await downloadNamed(new Blob([bytes.slice().buffer as ArrayBuffer], { type: WORD }), `${base}.docx`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const savePdf = async () => {
    const control = new AbortController()
    run.current = control
    const { signal } = control
    setError(null)
    setCaution(null)
    setAt({ done: 0, of: read.length })
    try {
      const used = new Set<string>()
      const results: File[] = []
      const lost: CarryNotes = { signatures: 0, xfa: false }
      for (const source of files) {
        const own = new Map<number, OcrPage>(
          read.filter((slot) => slot.source.id === source.id).map(({ index, key }) => [index, pages[key]]),
        )
        const result = await searchablePdf(
          { source, pages: own },
          settings.language,
          () => setAt((now) => now && { ...now, done: now.done + 1 }),
          signal,
        )
        signal.throwIfAborted()
        lost.signatures += result.notes.signatures
        lost.xfa ||= result.notes.xfa
        const name = uniqueName(`${source.file.name.replace(/\.[^.]+$/, '')}-searchable.pdf`, used)
        results.push(new File([result.bytes.slice().buffer as ArrayBuffer], name, { type: 'application/pdf' }))
      }
      let out = results
      if (together === 'one' && results.length > 1) {
        const { mergePdfs } = await import('../../lib/pdfPages')
        const all = await Promise.all(results.map(async (file) => new Uint8Array(await file.arrayBuffer())))
        const bytes = await mergePdfs(all)
        out = [new File([bytes.slice().buffer as ArrayBuffer], `${base}-searchable.pdf`, { type: 'application/pdf' })]
      }
      signal.throwIfAborted()
      onMade(out)
      setCaution(carryCaution(lost, language))
      setAt(null)
      if (out.length === 1) await downloadNamed(out[0], out[0].name)
      else {
        const entries = await Promise.all(
          out.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })),
        )
        await downloadNamed(zipBlob(entries), `${base}-searchable.zip`)
      }
    } catch (err) {
      if (!signal.aborted) setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (run.current === control) {
        run.current = null
        setAt(null)
      }
    }
  }

  return (
    <div className="ocr-save">
      {files.length > 1 ? (
        <Segmented
          label={L('Searchable PDF', 'खोजी जा सकने वाली PDF')}
          value={together}
          options={[
            { value: 'one', label: L('One PDF for everything', 'सबकी एक PDF') },
            { value: 'each', label: L('One for each file', 'हर फ़ाइल की अलग') },
          ]}
          onChange={setTogether}
        />
      ) : null}
      <div className="row">
        {files.length ? (
          <button type="button" className="btn" disabled={!!at || !!ocr.now} onClick={() => void savePdf()}>
            {L('Save searchable PDF', 'खोजी जा सकने वाली PDF सेव करें')}
          </button>
        ) : null}
        <button type="button" className="btn" onClick={() => void saveWord()}>
          {L('Save for Word', 'Word के लिए सेव करें')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => void downloadNamed(new Blob([text], { type: 'text/plain' }), `${base}.txt`)}
        >
          {L('Save .txt', '.txt सेव करें')}
        </button>
      </div>
      {files.some(
        ({ id, pdf, pages: total }) => pdf && read.filter(({ source }) => source.id === id).length < total,
      ) ? (
        <p className="hint">
          {L(
            'Pages of a PDF that were not read stay in the searchable PDF as they are.',
            'PDF के जो पेज पढ़े नहीं गए, वे खोजी जा सकने वाली PDF में वैसे ही रहते हैं।',
          )}
        </p>
      ) : null}
      {at ? (
        <JobProgress
          label={L('Making the PDF', 'PDF बन रही है')}
          value={at.done / Math.max(1, at.of)}
          onStop={() => run.current?.abort()}
        />
      ) : null}
      {caution ? <p className="banner warn">{caution}</p> : null}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
