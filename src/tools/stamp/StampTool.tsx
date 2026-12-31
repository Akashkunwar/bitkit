import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Download, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PresetBar } from '../../components/PresetBar'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { NumberSlider } from '../../components/NumberSlider'
import { SaveBar } from '../../components/SaveBar'
import { SendTo } from '../../components/SendTo'
import { PdfGate } from '../../components/PdfGate'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { uniqueName } from '../../lib/folder'
import { formatBytes } from '../../lib/format'
import { zipStore } from '../../lib/zip'
import { useHandoff } from '../../lib/useHandoff'
import { useToolPreset } from '../../lib/actions'
import { useStacked } from '../../lib/useMedia'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { inspectPdf } from '../../lib/pdfPages'
import { moveItem } from '../../lib/pageLayout'
import { warmPdfEngines } from '../../lib/pdfJs'
import type { CarryNotes } from '../../lib/pdfCarry'
import { carryCaution } from '../../lib/pdfCautions'
import { usePdfGate } from '../../lib/usePdfGate'
import type { OpenedMark } from '../../lib/markPicture'
import {
  DEFAULT_NUMBERS,
  DEFAULT_WATERMARK,
  MARK_PLACES,
  NUMBER_FORMATS,
  PLACEMENTS,
  deletePages,
  numberRuns,
  rotatePages,
  stampPdf,
  type LineSide,
  type NumberFormat,
  type Placement,
  type StampOptions,
} from '../../lib/stamp'
import { useI18n } from '../../lib/i18n'
import { MarkPanel } from './MarkPanel'
import { StampPreview } from './StampPreview'
import { DEFAULT_LOOK, PLACE_WORDS, type MarkBase, type MarkLook, type NumberBase, type NumberWords } from './marks'
import './stamp.css'

const FORMAT_HI: Partial<Record<NumberFormat, string>> = {
  'page-n': 'Page 1 (अंग्रेज़ी में)',
  'page-n-of-m': 'Page 1 of 10 (अंग्रेज़ी में)',
  custom: 'मेरे अपने शब्द',
}

const SIDES: LineSide[] = ['left', 'center', 'right']

type Item = { id: string; file: File; bytes: Uint8Array; pages: number }
type Made = { file: File; what: string }

const stemOf = (name: string) => name.replace(/\.pdf$/i, '') || 'document'

export default function StampTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const stacked = useStacked()
  const [items, setItems] = useState<Item[]>([])
  const [mark, setMark] = useState<MarkBase>(DEFAULT_WATERMARK)
  const [look, setLook] = useState<MarkLook>(DEFAULT_LOOK)
  const [picture, setPicture] = useState<OpenedMark | null>(null)
  const [useWatermark, setUseWatermark] = useState(true)
  const [numbers, setNumbers] = useState<NumberBase>(DEFAULT_NUMBERS)
  const [words, setWords] = useState<NumberWords>({ suffix: '', words: L('Page {n} of {total}', 'पेज {n} / {total}') })
  const [useNumbers, setUseNumbers] = useState(true)
  /** Null until the visitor decides: Bates numbers go on, others start again. */
  const [goOnChoice, setGoOn] = useState<boolean | null>(null)
  const [header, setHeader] = useState('')
  const [footer, setFooter] = useState('')
  const [headerSide, setHeaderSide] = useState<LineSide>('left')
  const [footerSide, setFooterSide] = useState<LineSide>('left')
  const [margin, setMargin] = useState(28)
  const [range, setRange] = useState('')
  const [deleteRange, setDeleteRange] = useState('')
  const [reading, setReading] = useState(false)
  const [running, setRunning] = useState<{ name: string; at: number; of: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [broken, setBroken] = useState<string[]>([])
  const [made, setMade] = useState<Made | null>(null)
  const [caution, setCaution] = useState<string | null>(null)
  const gate = usePdfGate()
  const arrival = useRef(0)
  const stopped = useRef(false)

  // /watermark-pdf and /add-page-numbers-to-pdf each start with the other one off.
  useToolPreset('stamp', (preset) => {
    if (typeof preset.watermark === 'boolean') setUseWatermark(preset.watermark)
    if (typeof preset.numbers === 'boolean') setUseNumbers(preset.numbers)
  })

  useWarmEngine(warmPdfEngines)

  const forget = () => {
    setMade(null)
    setCaution(null)
    setError(null)
  }

  const take = async (files: File[]) => {
    const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (!pdfs.length) {
      setError(L('That is not a PDF. Choose a PDF file.', 'यह PDF नहीं है। PDF फ़ाइल चुनें।'))
      return
    }
    const mine = (arrival.current += 1)
    forget()
    setReading(false)
    setItems([])
    setBroken([])
    const opened = await gate.open(pdfs)
    if (!opened?.length || mine !== arrival.current) return
    setReading(true)
    const good: Item[] = []
    const bad: string[] = []
    let last: unknown = null
    for (const { file, bytes } of opened) {
      try {
        const { pages } = await inspectPdf(bytes)
        if (!pages) throw new Error('Invalid PDF structure.')
        good.push({ id: crypto.randomUUID(), file, bytes, pages })
      } catch (err) {
        last = err
        bad.push(file.name)
      }
      if (mine !== arrival.current) return
    }
    setReading(false)
    setItems(good)
    const { isLoadFailure } = await import('../../lib/loadFailure')
    // The part of BitKit that reads PDFs did not arrive: the file is not to blame.
    if (isLoadFailure(last)) setError((last as Error).message)
    else setBroken(bad)
  }

  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })

  const goOn = goOnChoice ?? numbers.format === 'bates'
  const spec = useMemo(() => (useNumbers ? { ...numbers, ...words } : null), [useNumbers, numbers, words])
  const runs = useMemo(
    () =>
      spec && items.length
        ? numberRuns(
            spec,
            items.map(({ pages }) => pages),
            items.length > 1 && goOn,
            range,
          )
        : null,
    [spec, items, goOn, range],
  )
  const pictureMissing = useWatermark && look.kind === 'picture' && !picture

  const jobs = useMemo(
    () =>
      items.map(({ id, file, bytes, pages }, at) => {
        const run = runs?.[at]
        const options: StampOptions = {
          watermark:
            useWatermark && (look.kind === 'text' || picture)
              ? { ...mark, ...look, width: look.width / 100, picture: look.kind === 'picture' ? picture : null }
              : null,
          numbers: spec && run ? { ...spec, startAt: run.startAt } : null,
          countTo: run?.countTo,
          header,
          footer,
          headerSide,
          footerSide,
          margin,
          range,
          filename: file.name,
        }
        return { id, name: file.name, bytes, pages, options }
      }),
    [items, runs, useWatermark, mark, look, picture, spec, header, footer, headerSide, footerSide, margin, range],
  )

  // What was made no longer fits once a setting changes.
  useEffect(() => {
    setMade(null)
    setCaution(null)
    setError(null)
  }, [jobs])

  const finish = async (file: File, what: string, notes: CarryNotes) => {
    setCaution(carryCaution(notes, language))
    setMade({ file, what })
    const name = await downloadNamed(file, file.name)
    if (name && name !== file.name) setMade({ file: new File([file], name, { type: file.type }), what })
  }

  const pdfOf = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: 'application/pdf' })

  const apply = async () => {
    if (!jobs.length || running) return
    forget()
    if (pictureMissing) {
      setError(L('Choose a picture for the watermark first.', 'पहले वॉटरमार्क के लिए तस्वीर चुनें।'))
      return
    }
    if (!(useWatermark && (look.kind === 'picture' || mark.text.trim())) && !spec && !header.trim() && !footer.trim()) {
      setError(
        L(
          'There is nothing to put on the pages yet. Turn on the watermark or the page numbers, or write a header.',
          'पेजों पर लगाने के लिए अभी कुछ नहीं है। वॉटरमार्क या पेज नंबर चालू करें, या हेडर लिखें।',
        ),
      )
      return
    }
    stopped.current = false
    const mine = arrival.current
    const notes: CarryNotes = { signatures: 0, xfa: false }
    const entries: { name: string; data: Uint8Array }[] = []
    const used = new Set<string>()
    try {
      for (const [at, job] of jobs.entries()) {
        setRunning({ name: job.name, at: at + 1, of: jobs.length })
        // Lets the page draw the label before the work takes the thread.
        await new Promise((resolve) => setTimeout(resolve, 20))
        if (stopped.current || mine !== arrival.current) return
        try {
          const data = await stampPdf(job.bytes, job.options, notes)
          entries.push({ name: uniqueName(`${stemOf(job.name)}-stamped.pdf`, used), data })
        } catch (err) {
          const why = err instanceof Error ? err.message : String(err)
          // With several files the numbers of the rest depend on this one, so none is saved.
          throw jobs.length > 1
            ? new Error(L(`${job.name}: ${why} No file was saved.`, `${job.name}: ${why} कोई फ़ाइल सेव नहीं हुई।`))
            : err
        }
      }
      setRunning(null)
      if (stopped.current || mine !== arrival.current) return
      if (entries.length === 1)
        await finish(
          pdfOf(entries[0].data, entries[0].name),
          L('The new PDF is ready to save.', 'नई PDF सहेजने के लिए तैयार है।'),
          notes,
        )
      else
        await finish(
          new File([zipStore(entries) as BlobPart], 'stamped-pdfs.zip', { type: 'application/zip' }),
          L(
            `Marked ${entries.length} PDFs. They are in one ZIP file.`,
            `${entries.length} PDF पर निशान लगे। सब एक ZIP फ़ाइल में हैं।`,
          ),
          notes,
        )
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Could not mark that PDF.', 'इस PDF पर निशान नहीं लग सका।'))
    } finally {
      setRunning(null)
    }
  }

  /** The two small jobs below work on one file and leave the marks out. */
  const change = async (work: (bytes: Uint8Array, notes: CarryNotes) => Promise<Uint8Array>, suffix: string) => {
    const [item] = items
    if (!item || running) return
    forget()
    setRunning({ name: item.file.name, at: 1, of: 1 })
    const notes: CarryNotes = { signatures: 0, xfa: false }
    try {
      const bytes = await work(item.bytes, notes)
      setRunning(null)
      await finish(
        pdfOf(bytes, `${stemOf(item.file.name)}-${suffix}.pdf`),
        L('The new PDF is ready to save.', 'नई PDF सहेजने के लिए तैयार है।'),
        notes,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Could not change that PDF.', 'यह PDF बदली नहीं जा सकी।'))
    } finally {
      setRunning(null)
    }
  }

  const single = items.length === 1 ? items[0] : null
  const busy = running !== null
  const preview = jobs.length ? <StampPreview key={items[0].id} files={jobs} /> : null

  const buttons = (
    <>
      {running ? (
        <JobProgress
          label={L(
            `Working on ${running.name} (${running.at}/${running.of})`,
            `${running.name} पर काम चल रहा है (${running.at}/${running.of})`,
          )}
          value={running.of > 1 ? (running.at - 1) / running.of : undefined}
          onStop={
            running.of > 1
              ? () => {
                  stopped.current = true
                  setRunning(null)
                }
              : undefined
          }
        />
      ) : null}
      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={!items.length || busy}
        onClick={() => void apply()}
      >
        {busy
          ? L('Working…', 'काम चल रहा है…')
          : items.length > 1
            ? L(`Mark ${items.length} PDFs, save as ZIP`, `${items.length} PDF पर लगाएँ, ZIP में सेव करें`)
            : L('Apply & download', 'लगाएँ और डाउनलोड करें')}
      </button>
      <StatusText>{made?.what}</StatusText>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </>
  )

  const sideField = (label: string, value: LineSide, set: (side: LineSide) => void) => (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => set(e.target.value as LineSide)}>
        <option value="left">{L('Left', 'बाएँ')}</option>
        <option value="center">{L('Centre', 'बीच में')}</option>
        <option value="right">{L('Right', 'दाएँ')}</option>
      </select>
    </label>
  )

  return (
    <ToolLayout
      title={L('Watermark & page numbers', 'वॉटरमार्क और पेज नंबर')}
      lede={L(
        'Put words or your logo, page numbers, Bates numbers, a header or a footer on a PDF, and see each page before you save.',
        'PDF पर शब्द या अपना लोगो, पेज नंबर, Bates नंबर, हेडर या फ़ुटर लगाएँ, और सेव करने से पहले हर पेज देखें।',
      )}
    >
      <DropZone
        accept="application/pdf,.pdf"
        multiple
        compact={items.length > 0}
        label={
          items.length ? L('Use other PDFs', 'दूसरी PDF लें') : L('Drop one or more PDFs.', 'एक या कई PDF यहाँ डालें।')
        }
        hint={L(
          'The marks are drawn over the pages, so the text in them can still be selected.',
          'निशान पेज के ऊपर बनते हैं, इसलिए उनका टेक्स्ट अब भी चुना जा सकता है।',
        )}
        onFiles={(files) => void take(files)}
      />

      <PdfGate gate={gate} />
      <StatusText busy={reading && L('Reading the PDF…', 'PDF पढ़ी जा रही है…')} />
      {!items.length && error ? <ErrorText>{error}</ErrorText> : null}
      {broken.length ? (
        <ErrorText as="div">
          <span>
            {L(
              `Could not be read: ${broken.map((name) => `“${name}”`).join(', ')}. ${broken.length > 1 ? 'They' : 'It'} may be damaged.`,
              `पढ़ी नहीं जा सकी: ${broken.map((name) => `“${name}”`).join(', ')}। शायद ${broken.length > 1 ? 'ये फ़ाइलें ख़राब हैं' : 'फ़ाइल ख़राब है'}।`,
            )}{' '}
            <Link to="/repair-pdf">
              {broken.length > 1
                ? L('Try to repair them', 'इन्हें ठीक करके देखें')
                : L('Try to repair it', 'इसे ठीक करके देखें')}
            </Link>
          </span>
        </ErrorText>
      ) : null}
      {caution ? (
        <p className="banner warn" role="status">
          {caution}
        </p>
      ) : null}
      {items.length ? (
        <section className="stp-files" aria-label={L('Files', 'फ़ाइलें')}>
          <ol className="file-list">
            {items.map((item, at) => {
              const run = runs?.[at]
              return (
                <li key={item.id} className="file-row stp-file">
                  <span className="file-row-name" title={item.file.name}>
                    {item.file.name}
                  </span>
                  <span className="file-row-meta">
                    {L(item.pages === 1 ? '1 page' : `${item.pages} pages`, `${item.pages} पेज`)}
                    {run && items.length > 1
                      ? ` · ${run.first ? (run.first === run.last ? run.first : `${run.first} – ${run.last}`) : L('no number', 'नंबर नहीं')}`
                      : ''}
                  </span>
                  {items.length > 1 ? (
                    <span className="stp-file-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={at === 0 || busy}
                        aria-label={L(`Move ${item.file.name} up`, `${item.file.name} ऊपर करें`)}
                        onClick={() => setItems(moveItem(items, at, at - 1))}
                      >
                        <ArrowUp size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={at === items.length - 1 || busy}
                        aria-label={L(`Move ${item.file.name} down`, `${item.file.name} नीचे करें`)}
                        onClick={() => setItems(moveItem(items, at, at + 1))}
                      >
                        <ArrowDown size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={busy}
                        aria-label={L(`Remove ${item.file.name}`, `${item.file.name} हटाएँ`)}
                        onClick={() => setItems(items.filter(({ id }) => id !== item.id))}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ol>
          {items.length > 1 && useNumbers ? (
            <label className="row stp-check">
              <input type="checkbox" checked={goOn} onChange={(e) => setGoOn(e.target.checked)} />
              {L('Carry the numbers on from one file to the next', 'नंबर एक फ़ाइल से अगली फ़ाइल में आगे बढ़ते जाएँ')}
            </label>
          ) : null}
        </section>
      ) : null}

      {stacked && preview ? <section className="panel">{preview}</section> : null}

      <div className="split">
        <div className="stack">
          <section className="panel">
            <label className="stp-toggle">
              <input type="checkbox" checked={useWatermark} onChange={(e) => setUseWatermark(e.target.checked)} />
              <strong>{L('Watermark', 'वॉटरमार्क')}</strong>
            </label>
            {useWatermark ? (
              <MarkPanel
                mark={mark}
                setMark={setMark}
                look={look}
                setLook={setLook}
                picture={picture}
                setPicture={setPicture}
              />
            ) : null}
          </section>

          <section className="panel">
            <label className="stp-toggle">
              <input type="checkbox" checked={useNumbers} onChange={(e) => setUseNumbers(e.target.checked)} />
              <strong>{L('Page numbers', 'पेज नंबर')}</strong>
            </label>
            {useNumbers ? (
              <>
                <div className="grid-2">
                  <label className="field">
                    <span>{L('Format', 'ढंग')}</span>
                    <select
                      value={numbers.format}
                      onChange={(e) => setNumbers({ ...numbers, format: e.target.value as NumberFormat })}
                    >
                      {NUMBER_FORMATS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {FORMAT_HI[option.value] && language === 'hi' ? FORMAT_HI[option.value] : option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{L('Position', 'जगह')}</span>
                    <select
                      value={numbers.placement}
                      onChange={(e) => setNumbers({ ...numbers, placement: e.target.value as Placement })}
                    >
                      {PLACEMENTS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {language === 'hi' ? PLACE_WORDS[option.value][1] : option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {numbers.format === 'custom' ? (
                    <label className="field stp-wide">
                      <span>{L('Words, with {n} and {total}', 'शब्द, जिनमें {n} और {total} हों')}</span>
                      <input value={words.words} onChange={(e) => setWords({ ...words, words: e.target.value })} />
                    </label>
                  ) : null}
                  {numbers.format === 'bates' ? (
                    <>
                      <label className="field">
                        <span>{L('Before the number', 'नंबर से पहले')}</span>
                        <input
                          value={numbers.prefix}
                          onChange={(e) => setNumbers({ ...numbers, prefix: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>{L('After the number', 'नंबर के बाद')}</span>
                        <input
                          value={words.suffix}
                          placeholder={L('Can stay empty', 'ख़ाली रह सकता है')}
                          onChange={(e) => setWords({ ...words, suffix: e.target.value })}
                        />
                      </label>
                      <NumberSlider
                        label={L('Digits', 'अंक')}
                        min={1}
                        max={12}
                        value={numbers.digits}
                        onChange={(digits) => setNumbers({ ...numbers, digits: Math.round(digits) })}
                      />
                    </>
                  ) : null}
                  <NumberSlider
                    label={L('Size', 'आकार')}
                    suffix="pt"
                    min={6}
                    max={36}
                    typedMax={200}
                    value={numbers.size}
                    onChange={(size) => setNumbers({ ...numbers, size })}
                  />
                  <label className="field">
                    <span>{L('Start at', 'यहाँ से शुरू')}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={numbers.startAt}
                      onChange={(e) =>
                        setNumbers({ ...numbers, startAt: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                      }
                    />
                  </label>
                </div>
                <label className="row stp-check">
                  <input
                    type="checkbox"
                    checked={numbers.skipFirst}
                    onChange={(e) => setNumbers({ ...numbers, skipFirst: e.target.checked })}
                  />
                  {L('Leave the cover page unnumbered', 'कवर पेज पर नंबर न लगाएँ')}
                </label>
              </>
            ) : null}
          </section>

          <section className="panel">
            <h3>{L('Header and footer', 'हेडर और फ़ुटर')}</h3>
            <div className="stp-line">
              <label className="field">
                <span>{L('Header', 'हेडर')}</span>
                <input
                  value={header}
                  onChange={(e) => setHeader(e.target.value)}
                  placeholder={L('Confidential, {file}', 'गोपनीय, {file}')}
                />
              </label>
              {sideField(L('Header side', 'हेडर की जगह'), headerSide, setHeaderSide)}
              <label className="field">
                <span>{L('Footer', 'फ़ुटर')}</span>
                <input value={footer} onChange={(e) => setFooter(e.target.value)} placeholder="{date}" />
              </label>
              {sideField(L('Footer side', 'फ़ुटर की जगह'), footerSide, setFooterSide)}
            </div>
            <p className="hint">
              {L('These are filled in on each page:', 'ये हर पेज पर अपने आप भर जाते हैं:')} <code>{'{n}'}</code>{' '}
              {L('page number', 'पेज नंबर')}, <code>{'{total}'}</code> {L('number of pages', 'कुल पेज')},{' '}
              <code>{'{file}'}</code> {L('file name', 'फ़ाइल का नाम')}, <code>{'{date}'}</code>{' '}
              {L('today’s date', 'आज की तारीख़')}.
            </p>
          </section>
        </div>

        <aside className="panel">
          {stacked ? null : preview}
          <div className="panel-section">
            <NumberSlider
              label={L('Distance from the edge', 'किनारे से दूरी')}
              suffix="pt"
              min={8}
              max={120}
              value={margin}
              onChange={setMargin}
            />
            <label className="field">
              <span>{L('Pages', 'पेज')}</span>
              <input
                value={range}
                onChange={(e) => setRange(e.target.value)}
                placeholder={L('All, or 1-3,7', 'सभी, या 1-3,7')}
              />
            </label>
            <SaveBar panel>{buttons}</SaveBar>
            {!items.length ? (
              <p className="hint">
                {L('Add a PDF to see the marks on its pages.', 'PDF डालें, फिर उसके पेजों पर निशान यहाँ दिखेंगे।')}
              </p>
            ) : null}
            {made ? (
              <div className="result-card">
                <div>
                  <strong>{made.file.name}</strong>
                  <span>{formatBytes(made.file.size)}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void downloadNamed(made.file, made.file.name)}
                >
                  <Download size={15} aria-hidden="true" />
                  {L('Download again', 'फिर से डाउनलोड करें')}
                </button>
              </div>
            ) : null}
          </div>

          {items.length < 2 ? (
            <div className="panel-section">
              <h3>{L('Page tools', 'पेज के काम')}</h3>
              <p className="hint">
                {L(
                  'Turning uses the pages chosen above. Each button downloads a new copy, without the marks.',
                  'घुमाना ऊपर चुने गए पेजों पर होता है। हर बटन बिना निशान वाली नई कॉपी डाउनलोड करता है।',
                )}
              </p>
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  disabled={!single || busy}
                  onClick={() => void change((bytes, notes) => rotatePages(bytes, range, -1, notes), 'rotated')}
                >
                  {L('Rotate left ↺', 'बाएँ घुमाएँ ↺')}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={!single || busy}
                  onClick={() => void change((bytes, notes) => rotatePages(bytes, range, 1, notes), 'rotated')}
                >
                  {L('Rotate right ↻', 'दाएँ घुमाएँ ↻')}
                </button>
              </div>
              <div className="stp-remove">
                <label className="field">
                  <span>{L('Remove pages', 'पेज हटाएँ')}</span>
                  <input value={deleteRange} onChange={(e) => setDeleteRange(e.target.value)} placeholder="2,5-6" />
                </label>
                <button
                  type="button"
                  className="btn"
                  disabled={!single || busy || !deleteRange.trim()}
                  onClick={() =>
                    void change((bytes, notes) => deletePages(bytes, deleteRange.trim(), notes), 'trimmed')
                  }
                >
                  {L('Delete', 'हटाएँ')}
                </button>
              </div>
            </div>
          ) : null}

          <PresetBar
            toolId="stamp"
            example={L('Confidential, every page', 'गोपनीय, हर पेज पर')}
            note={L('A picture is not saved with them.', 'तस्वीर इनके साथ सेव नहीं होती।')}
            fields={{
              useWatermark: [useWatermark, setUseWatermark],
              watermark: [
                {
                  text: mark.text,
                  size: mark.size,
                  angle: mark.angle,
                  opacity: mark.opacity,
                  color: mark.color,
                  tile: mark.tile,
                },
                setMark,
              ],
              look: [
                look,
                setLook,
                (value) =>
                  ['text', 'picture'].includes(value.kind) &&
                  MARK_PLACES.includes(value.place) &&
                  ['sans', 'serif', 'mono'].includes(value.face),
              ],
              useNumbers: [useNumbers, setUseNumbers],
              numbers: [
                {
                  format: numbers.format,
                  placement: numbers.placement,
                  startAt: numbers.startAt,
                  skipFirst: numbers.skipFirst,
                  size: numbers.size,
                  prefix: numbers.prefix,
                  digits: numbers.digits,
                },
                setNumbers,
                (value) =>
                  NUMBER_FORMATS.some((one) => one.value === value.format) &&
                  PLACEMENTS.some((one) => one.value === value.placement),
              ],
              words: [words, setWords],
              header: [header, setHeader],
              footer: [footer, setFooter],
              headerSide: [headerSide, setHeaderSide, SIDES],
              footerSide: [footerSide, setFooterSide, SIDES],
              margin: [margin, setMargin],
              range: [range, setRange],
            }}
          />
          <SendTo from="stamp" share={!!made} files={made ? [made.file] : single ? [single.file] : []} />
        </aside>
      </div>
      <SaveBar>{buttons}</SaveBar>
    </ToolLayout>
  )
}
