import { useEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { CheckSquare, Download, FileImage, Square, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { PdfPassword } from '../../components/PdfPassword'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { JobProgress } from '../../components/JobProgress'
import { triggerDownload } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { uniqueName } from '../../lib/folder'
import { useHandoff } from '../../lib/useHandoff'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { oneOf, useToolSettings, type SettingRules } from '../../lib/prefs'
import { useI18n } from '../../lib/i18n'
import { isLoadFailure } from '../../lib/loadFailure'
import { zipStore } from '../../lib/zip'
import { parsePageRange } from '../../lib/pdfPages'
import { destroyPdfJs, isPdfPasswordError, openPdf, warmPdfJs } from '../../lib/pdfJs'
import { isPageDrawError, pageProblemMessage } from '../../lib/pdfPageCheck'
import type { Layout, PictureOptions } from '../../lib/pdfPictures'
import { CannotSave, renderPageThumb, type PictureFormat } from '../../lib/pdfRaster'
import type { TiffInk } from '../../lib/tiffWrite'
import './pdfImages.css'

const DEFAULTS = {
  format: 'png' as PictureFormat,
  dpi: 150,
  quality: 0.9,
  layout: 'pages' as 'pages' | 'long',
  /** A TIFF can hold every page, and that is what offices and courts ask for. */
  book: true,
  ink: 'colour' as TiffInk,
}

const RULES: SettingRules<typeof DEFAULTS> = {
  format: oneOf<PictureFormat>({ png: 1, jpeg: 1, webp: 1, tiff: 1, svg: 1 }),
  dpi: { min: 36, max: 600 },
  quality: { min: 0.1, max: 1 },
  layout: oneOf({ pages: 1, long: 1 }),
  ink: oneOf<TiffInk>({ colour: 1, grey: 1, black: 1 }),
}

type Source = {
  id: string
  name: string
  base: string
  bytes: Uint8Array
  password?: string
  pages: number
  selected: ReadonlySet<number>
}
type Output = { files: File[]; zip: File | null }
type Job = { kind: 'convert' | 'extract'; name: string; at: number; of: number; part: number }
/** Finished files, each with the PDF it came from. */
type Made = { base: string; file: File }[]

const isPdf = (file: File) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')

const allPages = (count: number) => new Set(Array.from({ length: count }, (_, i) => i + 1))

export default function PdfImagesTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings('pdf-images', DEFAULTS, RULES)
  const [sources, setSources] = useState<Source[]>([])
  const [activeId, setActiveId] = useState('')
  const [locked, setLocked] = useState<File[]>([])
  const [password, setPassword] = useState('')
  const [wrongPassword, setWrongPassword] = useState(false)
  const [reading, setReading] = useState(false)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [range, setRange] = useState('')
  const [job, setJob] = useState<Job | null>(null)
  const busy = job !== null
  const [error, setError] = useState<string | null>(null)
  const [output, setOutput] = useState<Output | null>(null)
  const [notices, setNotices] = useState<string[]>([])
  const [noPreview, setNoPreview] = useState<number | null>(null)
  /** Page previews by file and page. */
  const thumbUrls = useRef(new Map<string, string>())
  const arrival = useRef(0)
  const jobControl = useRef<AbortController | null>(null)

  const active = sources.find((source) => source.id === activeId) ?? sources[0]
  const activeSource = useRef(active)
  activeSource.current = active
  const shownId = active?.id

  useEffect(() => {
    const urls = thumbUrls.current
    return () => {
      arrival.current += 1
      // Leaving the tool must not end in a download nobody is waiting for.
      jobControl.current?.abort()
      for (const url of urls.values()) URL.revokeObjectURL(url)
      urls.clear()
    }
  }, [])

  // Previews of the file that is shown, first page first. Only that file is kept
  // open, because each open one holds a worker and a second copy of itself.
  useEffect(() => {
    const source = activeSource.current
    if (!source || source.id !== shownId) return
    let live = true
    let doc: PDFDocumentProxy | null = null
    setNoPreview(null)
    void (async () => {
      const wanted = [...allPages(source.pages)].filter((n) => !thumbUrls.current.has(`${source.id}:${n}`))
      if (!wanted.length) return
      doc = await openPdf(source.bytes, source.password)
      let noted = false
      for (const n of wanted) {
        if (!live) break
        try {
          const url = await renderPageThumb(doc, n)
          if (!live) {
            URL.revokeObjectURL(url)
            break
          }
          thumbUrls.current.set(`${source.id}:${n}`, url)
          setThumbs((current) => ({ ...current, [`${source.id}:${n}`]: url }))
        } catch (err) {
          // A page that fails to preview can still be exported.
          if (!live) break
          console.warn(`Preview of page ${n} failed`, err)
          if (!noted) setNoPreview(n)
          noted = true
        }
      }
    })()
      .catch((err: unknown) => console.warn('The previews could not be drawn', err))
      .finally(() => void destroyPdfJs(doc))
    return () => {
      live = false
    }
  }, [shownId])

  const clearResult = () => {
    setOutput(null)
    setNotices([])
  }

  const cancelJob = () => {
    jobControl.current?.abort()
    jobControl.current = null
    setJob(null)
  }

  const quoted = (names: string[]) => names.map((name) => `“${name}”`).join(', ')

  /** Adds the files that open. Those that ask for a password wait, and those that are broken are named. */
  const read = async (files: File[], pass?: string) => {
    const mine = arrival.current
    cancelJob()
    clearResult()
    setError(null)
    setReading(true)
    const ready: Source[] = []
    const waiting: File[] = []
    const broken: string[] = []
    let missing: string | null = null
    for (const file of files) {
      let doc: PDFDocumentProxy | null = null
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        doc = await openPdf(bytes, pass)
        const base = file.name.replace(/\.pdf$/i, '') || 'document'
        const pages = doc.numPages
        ready.push({
          ...{ id: crypto.randomUUID(), name: file.name, base, bytes, password: pass },
          ...{ pages, selected: allPages(pages) },
        })
      } catch (err) {
        if (isPdfPasswordError(err)) waiting.push(file)
        else if (isLoadFailure(err)) missing = err.message
        else {
          console.warn(`Could not open ${file.name}`, err)
          broken.push(file.name)
        }
      } finally {
        void destroyPdfJs(doc)
      }
      if (mine !== arrival.current) return
    }
    setReading(false)
    setSources((current) => {
      const used = new Set<string>(current.map((source) => source.base.toLowerCase()))
      return [...current, ...ready.map((source) => ({ ...source, base: uniqueName(source.base, used) }))]
    })
    if (ready.length && !activeSource.current) setActiveId(ready[0].id)
    setLocked((current) => (pass === undefined ? [...current, ...waiting] : waiting))
    setWrongPassword(pass !== undefined && !ready.length && waiting.length > 0)
    setPassword('')
    if (missing) setError(missing)
    else if (broken.length)
      setError(
        L(
          `Could not open ${quoted(broken)}. The file may be damaged.`,
          `${quoted(broken)} नहीं खुल सकी। फ़ाइल खराब हो सकती है।`,
        ),
      )
  }

  const take = (files: File[]) => {
    const pdfs = files.filter(isPdf)
    if (!pdfs.length) {
      setError(L('That is not a PDF. Choose a PDF file.', 'यह PDF नहीं है। PDF फ़ाइल चुनें।'))
      return
    }
    void read(pdfs)
  }

  useWarmEngine(warmPdfJs)

  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })

  const remove = (id: string) => {
    cancelJob()
    clearResult()
    setError(null)
    for (const [key, url] of thumbUrls.current) {
      if (!key.startsWith(`${id}:`)) continue
      URL.revokeObjectURL(url)
      thumbUrls.current.delete(key)
    }
    setThumbs(Object.fromEntries(thumbUrls.current))
    setSources((current) => current.filter((source) => source.id !== id))
  }

  const pageList = useMemo(() => [...allPages(active?.pages ?? 0)], [active?.pages])
  const chosen = sources.reduce((sum, source) => sum + source.selected.size, 0)

  const select = (id: string, change: (source: Source) => ReadonlySet<number>) => {
    setSources((current) =>
      current.map((source) => (source.id === id || id === '*' ? { ...source, selected: change(source) } : source)),
    )
    clearResult()
  }

  const toggle = (n: number) =>
    select(active.id, ({ selected }) => {
      const next = new Set(selected)
      if (!next.delete(n)) next.add(n)
      return next
    })

  /** Picks the typed pages, in the file on show or in each one. Shorter files just have fewer of them. */
  const applyRange = (everywhere: boolean) => {
    try {
      const most = everywhere ? Math.max(...sources.map((source) => source.pages)) : active.pages
      const wanted = parsePageRange(range, most).map((index) => index + 1)
      select(everywhere ? '*' : active.id, ({ pages }) => new Set(wanted.filter((n) => n <= pages)))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  /** Runs one job at a time, and drops its result if the visitor cancels or closes the PDF. */
  const runJob = async (
    kind: Job['kind'],
    list: Source[],
    fallback: string,
    work: (source: Source, signal: AbortSignal, progress: (done: number, total: number) => void) => Promise<Made>,
    zipName: string,
    finish: (made: Made) => string[],
  ) => {
    const control = new AbortController()
    const { signal } = control
    jobControl.current = control
    setError(null)
    clearResult()
    try {
      const made: Made = []
      for (const [index, source] of list.entries()) {
        const place = { kind, name: source.name, at: index + 1, of: list.length }
        const show = (part: number) => {
          if (!signal.aborted) setJob({ ...place, part: (index + part) / list.length })
        }
        show(0)
        made.push(...(await work(source, signal, (done, total) => show(done / total))))
        signal.throwIfAborted()
      }
      const notes = finish(made)
      if (!made.length) return
      const files = made.map(({ file }) => file)
      let zip: File | null = null
      if (files.length > 1) {
        // One file from each PDF needs no folders. Many from each would be a heap.
        const names = new Set(files.map((file) => file.name))
        const folders =
          new Set(made.map(({ base }) => base)).size > 1 && (files.length > list.length || names.size < files.length)
        const entries = await Promise.all(
          made.map(async ({ base, file }) => ({
            name: folders ? `${base}/${file.name}` : file.name,
            data: new Uint8Array(await file.arrayBuffer()),
          })),
        )
        signal.throwIfAborted()
        zip = new File([zipStore(entries).slice().buffer as ArrayBuffer], zipName, { type: 'application/zip' })
      }
      const saved = zip ?? files[0]
      triggerDownload(saved, saved.name)
      setOutput({ files, zip })
      setNotices(notes)
    } catch (err) {
      if (signal.aborted) return
      console.warn('The job failed', err)
      if (err instanceof CannotSave)
        setError(
          L(
            `This browser cannot save ${err.format === 'webp' ? 'WebP' : 'this kind of'} pictures. Choose PNG or JPEG.`,
            `यह ब्राउज़र ${err.format === 'webp' ? 'WebP' : 'ऐसी'} तस्वीरें सेव नहीं कर सकता। PNG या JPEG चुनें।`,
          ),
        )
      else if (isPageDrawError(err)) setError(pageProblemMessage(err.problem, err.pages, language))
      else setError(isLoadFailure(err) ? err.message : fallback)
    } finally {
      if (jobControl.current === control) {
        jobControl.current = null
        setJob(null)
      }
    }
  }

  const layout: Layout =
    settings.layout === 'long' ? 'long' : settings.format === 'tiff' && settings.book ? 'book' : 'pages'

  /** Names pages, with the file in front when there are several. */
  const listed = (source: Source, pages: number[]) =>
    sources.length > 1 ? `${source.name}: ${pages.join(', ')}` : pages.join(', ')

  const exportPages = async (list: Source[], shape: Layout) => {
    const picked = list.filter((source) => source.selected.size)
    if (!picked.length) return
    const { format, dpi, quality, ink } = settings
    const options: PictureOptions = { format, dpi, quality, ink, layout: shape }
    const unreadable: string[] = []
    const asPicture: string[] = []
    const lowered: number[] = []
    const lost: number[] = []
    const { pdfPictures } = await import('../../lib/pdfPictures')
    await runJob(
      'convert',
      picked,
      L('Could not turn these pages into pictures.', 'ये पेज तस्वीर में नहीं बदल सके।'),
      async (source, signal, onProgress) => {
        const pages = [...source.selected].sort((a, b) => a - b)
        const result = await pdfPictures(source, pages, options, { signal, onProgress })
        if (result.unreadable.length) unreadable.push(listed(source, result.unreadable))
        lost.push(...result.unreadable)
        if (result.asPicture.length) asPicture.push(listed(source, result.asPicture))
        if (result.lowered) lowered.push(result.lowered)
        return result.files.map((file) => ({ base: source.base, file }))
      },
      picked.length > 1 ? 'pdf-images.zip' : `${picked[0].base}-images.zip`,
      (made) => {
        if (!made.length) setError(pageProblemMessage('unreadable', lost, language))
        const notes: string[] = []
        if (unreadable.length)
          notes.push(
            L(
              `Left out because a picture on it could not be read: page ${unreadable.join('; ')}.`,
              `तस्वीर पढ़ी नहीं जा सकी, इसलिए यह शामिल नहीं है: पेज ${unreadable.join('; ')}।`,
            ),
          )
        if (asPicture.length)
          notes.push(
            L(
              `SVG cannot show everything on page ${asPicture.join('; ')}, so it is inside as a sharp picture.`,
              `पेज ${asPicture.join('; ')} की हर चीज़ SVG में नहीं दिख सकती, इसलिए वह साफ़ तस्वीर के रूप में रखा गया है।`,
            ),
          )
        if (lowered.length) {
          const least = Math.min(...lowered)
          notes.push(
            L(
              `So many pages fit in one picture only at ${least} DPI. For a sharper one, choose fewer pages.`,
              `इतने पेज एक तस्वीर में सिर्फ़ ${least} DPI पर आते हैं। ज़्यादा साफ़ तस्वीर के लिए कम पेज चुनें।`,
            ),
          )
        }
        return notes
      },
    )
  }

  const extractImages = async () => {
    let incomplete = false
    const { extractEmbeddedImages } = await import('../../lib/pdfExtract')
    await runJob(
      'extract',
      sources,
      L('Could not take out the pictures inside.', 'PDF के अंदर की तस्वीरें नहीं निकल सकीं।'),
      async (source, signal, onProgress) => {
        const found = await extractEmbeddedImages(source.bytes, { password: source.password, signal, onProgress })
        incomplete ||= found.incomplete
        return found.files.map((file) => ({ base: source.base, file }))
      },
      sources.length > 1 ? 'pdf-embedded.zip' : `${sources[0].base}-embedded.zip`,
      ({ length }) => {
        if (!length) {
          setError(
            incomplete
              ? L(
                  'There are pictures inside, but they could not be read. The file may be damaged. If you are offline, go online and try again.',
                  'अंदर तस्वीरें हैं, पर वे पढ़ी नहीं जा सकीं। फ़ाइल खराब हो सकती है। अगर आप ऑफ़लाइन हैं, तो इंटरनेट से जुड़कर फिर कोशिश करें।',
                )
              : L(
                  'No separate pictures were found inside. Converting the pages still works.',
                  'अंदर अलग से रखी कोई तस्वीर नहीं मिली। पेजों को तस्वीर में बदलना फिर भी काम करेगा।',
                ),
          )
          return []
        }
        const notes = [
          length === 1
            ? L('Found 1 picture.', '1 तस्वीर मिली।')
            : L(`Found ${length} pictures.`, `${length} तस्वीरें मिलीं।`),
        ]
        if (incomplete)
          notes.push(
            L(
              'Some others could not be read and were left out.',
              'कुछ और तस्वीरें पढ़ी नहीं जा सकीं, इसलिए छोड़ दी गईं।',
            ),
          )
        return notes
      },
    )
  }

  const kindName = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP', tiff: 'TIFF', svg: 'SVG' }[settings.format]
  const picked = sources.filter((source) => source.selected.size).length
  const willMake = layout === 'pages' ? chosen : picked
  const outputSize = output ? (output.zip?.size ?? output.files.reduce((sum, file) => sum + file.size, 0)) : 0
  const pagesText = (count: number) => L(`${count} ${count === 1 ? 'page' : 'pages'}`, `${count} पेज`)

  return (
    <ToolLayout
      title={L('PDF to images', 'PDF से तस्वीरें')}
      lede={L(
        'Turn the pages of one PDF or many into PNG, JPEG, WebP, TIFF or SVG. Every page, or only those you pick.',
        'एक या कई PDF के पेज PNG, JPEG, WebP, TIFF या SVG में बदलें। हर पेज, या सिर्फ़ चुने हुए।',
      )}
    >
      <DropZone
        accept="application/pdf,.pdf"
        multiple
        compact={sources.length > 0}
        label={sources.length ? L('Add more PDFs', 'और PDF जोड़ें') : L('Drop PDFs here', 'PDF यहाँ डालें')}
        hint={
          sources.length
            ? undefined
            : L(
                'One or several. A PDF with a password works if you know the password.',
                'एक या कई। पासवर्ड पता हो, तो पासवर्ड वाली PDF भी चलती है।',
              )
        }
        buttonLabel={L('Choose PDFs', 'PDF चुनें')}
        onFiles={take}
      />
      {locked.length ? (
        <section className="panel">
          <p className="banner">
            {locked.length === 1
              ? L(`“${locked[0].name}” has a password.`, `“${locked[0].name}” पर पासवर्ड लगा है।`)
              : L(
                  `These have a password: ${quoted(locked.map((file) => file.name))}. Those that share one open together.`,
                  `इन पर पासवर्ड लगा है: ${quoted(locked.map((file) => file.name))}। एक ही पासवर्ड वाली साथ खुल जाएँगी।`,
                )}
          </p>
          <PdfPassword
            value={password}
            onChange={setPassword}
            busy={reading}
            error={
              wrongPassword
                ? L('That password is not right. Try again.', 'यह पासवर्ड सही नहीं है। फिर कोशिश करें।')
                : null
            }
            onUnlock={() => void read(locked, password)}
          />
          <button type="button" className="btn btn-sm" onClick={() => setLocked([])}>
            {locked.length === 1 ? L('Leave it out', 'इसे छोड़ दें') : L('Leave them out', 'इन्हें छोड़ दें')}
          </button>
        </section>
      ) : null}
      <StatusText busy={reading && L('Opening…', 'खुल रही है…')} />
      {!sources.length ? <ErrorText>{error}</ErrorText> : null}

      {active ? (
        <div className="split">
          <section className="panel">
            {sources.length > 1 ? (
              <ul className="file-list pi-files" aria-label={L('Your PDFs', 'आपकी PDF')}>
                {sources.map((source) => (
                  <li key={source.id} className="file-row" data-on={source.id === active.id}>
                    <button
                      type="button"
                      className="pi-file-pick"
                      aria-pressed={source.id === active.id}
                      onClick={() => setActiveId(source.id)}
                    >
                      <FileImage size={17} aria-hidden="true" />
                      <span className="file-row-name">{source.name}</span>
                      <span className="file-row-meta">
                        {source.selected.size === source.pages
                          ? pagesText(source.pages)
                          : L(
                              `${source.selected.size} of ${source.pages} pages`,
                              `${source.pages} में से ${source.selected.size} पेज`,
                            )}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={L(`Remove ${source.name}`, `${source.name} हटाएँ`)}
                      onClick={() => remove(source.id)}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="toolbar">
              <div className="toolbar-group" style={{ minWidth: 0 }}>
                <FileImage size={17} aria-hidden="true" />
                <strong className="thumb-name pi-name">{active.name}</strong>
                <span className="muted">· {pagesText(active.pages)}</span>
              </div>
              <div className="toolbar-group">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => select(active.id, (s) => allPages(s.pages))}
                >
                  <CheckSquare size={15} aria-hidden="true" />
                  {L('All', 'सब')}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => select(active.id, () => new Set())}>
                  <Square size={15} aria-hidden="true" />
                  {L('None', 'कोई नहीं')}
                </button>
                {sources.length === 1 ? (
                  <button type="button" className="btn btn-sm" onClick={() => remove(active.id)}>
                    <X size={15} aria-hidden="true" />
                    {L('Close', 'बंद करें')}
                  </button>
                ) : null}
              </div>
            </div>

            <form
              className="row pi-range"
              onSubmit={(event) => {
                event.preventDefault()
                applyRange(false)
              }}
            >
              <label className="visually-hidden" htmlFor="pdf-img-range">
                {L('Pages to select', 'कौन से पेज चुनने हैं')}
              </label>
              <input
                id="pdf-img-range"
                className="text-input"
                placeholder={L('Pages, e.g. 1-3, 5', 'पेज, जैसे 1-3, 5')}
                value={range}
                onChange={(event) => setRange(event.target.value)}
              />
              <button type="submit" className="btn" disabled={!range.trim()}>
                {L('Select', 'चुनें')}
              </button>
              {sources.length > 1 ? (
                <button type="button" className="btn" disabled={!range.trim()} onClick={() => applyRange(true)}>
                  {L('Select in every PDF', 'हर PDF में चुनें')}
                </button>
              ) : null}
            </form>

            {noPreview ? (
              <p className="hint">
                {L(`Page ${noPreview} could not be previewed.`, `पेज ${noPreview} की झलक नहीं बन सकी।`)}
              </p>
            ) : null}

            <ul className="thumb-grid doc-thumbs" aria-label={L('Pages', 'पेज')}>
              {pageList.map((n) => {
                const isOn = active.selected.has(n)
                const thumb = thumbs[`${active.id}:${n}`]
                return (
                  <li key={n} className="thumb-card" data-selected={isOn} data-excluded={!isOn}>
                    <button
                      type="button"
                      className="thumb-media thumb-toggle"
                      aria-pressed={isOn}
                      aria-label={L(`Page ${n}`, `पेज ${n}`)}
                      onClick={() => toggle(n)}
                    >
                      {thumb ? <img src={thumb} alt="" /> : <span className="spinner" aria-hidden="true" />}
                    </button>
                    <span className="thumb-index" aria-hidden="true">
                      {n}
                    </span>
                    <span className="thumb-check" aria-hidden="true">
                      {isOn ? <CheckSquare size={20} /> : <Square size={20} />}
                    </span>
                    <div className="thumb-foot">
                      <span className="thumb-name">{L(`Page ${n}`, `पेज ${n}`)}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`Download page ${n}`, `पेज ${n} डाउनलोड करें`)}
                        title={L('Download this page', 'यह पेज डाउनलोड करें')}
                        disabled={busy}
                        onClick={() => void exportPages([{ ...active, selected: new Set([n]) }], 'pages')}
                      >
                        <Download size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>

          <aside className="panel">
            <div className="panel-title">
              <h2>{L('Save as', 'सेव करें')}</h2>
            </div>
            <Segmented
              label={L('Format', 'फ़ॉर्मेट')}
              value={settings.format}
              onChange={(format) => {
                clearResult()
                update({ format })
              }}
              block
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'jpeg', label: 'JPEG' },
                { value: 'webp', label: 'WebP' },
                { value: 'tiff', label: 'TIFF' },
                { value: 'svg', label: 'SVG' },
              ]}
            />
            <p className="hint">
              {
                {
                  png: L('Sharp text and lines.', 'अक्षर और रेखाएँ साफ़ रहती हैं।'),
                  jpeg: L('Small files. Good for photos and scans.', 'छोटी फ़ाइलें। फ़ोटो और स्कैन के लिए ठीक।'),
                  webp: L('The smallest files.', 'सबसे छोटी फ़ाइलें।'),
                  tiff: L('For printers, offices and court filings.', 'प्रिंटर, दफ़्तर और अदालत की फ़ाइलिंग के लिए।'),
                  svg: L(
                    'Text and lines stay sharp at any size. The text becomes shapes.',
                    'अक्षर और रेखाएँ हर आकार पर साफ़ रहती हैं। अक्षर आकृतियाँ बन जाते हैं।',
                  ),
                }[settings.format]
              }
            </p>
            <Segmented
              label={L('Pages become', 'पेज ऐसे मिलें')}
              value={layout}
              onChange={(next) => {
                clearResult()
                update(next === 'long' ? { layout: 'long' } : { layout: 'pages', book: next === 'book' })
              }}
              block
              options={[
                ...(settings.format === 'tiff'
                  ? [{ value: 'book' as Layout, label: L('One file, many pages', 'एक फ़ाइल, कई पेज') }]
                  : []),
                { value: 'pages', label: L('One picture each', 'हर पेज अलग') },
                { value: 'long', label: L('One long picture', 'एक लंबी तस्वीर') },
              ]}
            />
            {settings.format === 'tiff' ? (
              <Segmented
                label={L('Colours', 'रंग')}
                value={settings.ink}
                onChange={(ink) => {
                  clearResult()
                  update({ ink })
                }}
                block
                options={[
                  { value: 'colour', label: L('Colour', 'रंगीन') },
                  { value: 'grey', label: L('Grey', 'स्लेटी') },
                  { value: 'black', label: L('Black and white', 'काला-सफ़ेद') },
                ]}
              />
            ) : null}
            {settings.format !== 'svg' ? (
              <Segmented
                label={L('Sharpness (DPI)', 'बारीकी (DPI)')}
                value={String(settings.dpi)}
                onChange={(dpi) => {
                  clearResult()
                  update({ dpi: Number(dpi) })
                }}
                block
                options={[
                  {
                    value: '72',
                    label: '72',
                    title: L('For a screen, smallest files', 'स्क्रीन के लिए, सबसे छोटी फ़ाइलें'),
                  },
                  { value: '150', label: '150', title: L('Sharp on a screen', 'स्क्रीन पर साफ़') },
                  { value: '220', label: '220', title: L('Good for zooming in', 'बड़ा करके देखने के लिए') },
                  { value: '300', label: '300', title: L('For printing', 'छापने के लिए') },
                ]}
              />
            ) : null}
            {settings.format === 'jpeg' || settings.format === 'webp' ? (
              <label className="field">
                <span>
                  {L('Quality', 'क्वालिटी')} · {Math.round(settings.quality * 100)}%
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={1}
                  step={0.05}
                  value={settings.quality}
                  onChange={(event) => update({ quality: Number(event.target.value) })}
                />
              </label>
            ) : null}
            {willMake > 1 ? (
              <p className="hint">
                {L(
                  `${willMake} ${kindName} files, together in one ZIP.`,
                  `${willMake} ${kindName} फ़ाइलें, एक ZIP में।`,
                )}
              </p>
            ) : null}

            <div className="stack">
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                disabled={!chosen || busy}
                onClick={() => void exportPages(sources, layout)}
              >
                <Download size={18} aria-hidden="true" />
                {chosen
                  ? L(`Convert ${pagesText(chosen)}`, `${pagesText(chosen)} बदलें`)
                  : L('Pick some pages first', 'पहले कुछ पेज चुनें')}
              </button>
              <button type="button" className="btn btn-block" disabled={busy} onClick={() => void extractImages()}>
                {L('Take out the pictures inside', 'अंदर की तस्वीरें निकालें')}
              </button>
            </div>
            <p className="hint">
              {L(
                'The second button saves the photos and logos stored inside the PDF, not whole pages.',
                'दूसरा बटन PDF के अंदर रखी फ़ोटो और लोगो सेव करता है, पूरे पेज नहीं।',
              )}
            </p>
            {job ? (
              <JobProgress
                label={
                  (job.kind === 'extract'
                    ? L('Looking for pictures', 'तस्वीरें ढूँढ रहे हैं')
                    : L('Drawing the pages', 'पेज बनाए जा रहे हैं')) +
                  (job.of > 1 ? ` · ${job.name} (${job.at}/${job.of})` : '')
                }
                value={job.part}
                onStop={cancelJob}
              />
            ) : null}
            <ErrorText>{error}</ErrorText>

            <StatusText tone={notices.length ? 'quiet' : 'ok'}>
              {output && !busy
                ? notices.join(' ') ||
                  L(
                    `${output.files.length} ${output.files.length === 1 ? 'file' : 'files'} ready.`,
                    `${output.files.length} ${output.files.length === 1 ? 'फ़ाइल' : 'फ़ाइलें'} तैयार।`,
                  )
                : null}
            </StatusText>

            {output ? (
              <div className="result-card">
                <div>
                  <strong>{output.zip?.name ?? output.files[0]?.name}</strong>
                  <span>{formatBytes(outputSize)}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const file = output.zip ?? output.files[0]
                    if (file) triggerDownload(file, file.name)
                  }}
                >
                  <Download size={15} aria-hidden="true" />
                  {L('Download again', 'फिर डाउनलोड करें')}
                </button>
                {output.files.length === 1 && output.files[0].type !== 'image/tiff' ? (
                  <CopyImageButton className="btn btn-sm" image={output.files[0]} />
                ) : null}
              </div>
            ) : null}
            <SendTo from="pdf-images" files={output?.files ?? []} />
          </aside>
        </div>
      ) : null}
    </ToolLayout>
  )
}
