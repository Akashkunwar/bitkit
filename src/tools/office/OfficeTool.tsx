import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Eye, FileText, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { SendTo } from '../../components/SendTo'
import { Segmented } from '../../components/Segmented'
import { SaveBar } from '../../components/SaveBar'
import { JobProgress } from '../../components/JobProgress'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { uniqueName } from '../../lib/folder'
import { zipStore } from '../../lib/zip'
import { handoffFiles } from '../../lib/handoff'
import { useHandoff } from '../../lib/useHandoff'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { useStacked } from '../../lib/useMedia'
import { useRemoval } from '../../lib/useRemoval'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import {
  blocksToHtml,
  blocksToMarkdown,
  blocksToText,
  countWords,
  documentTitle,
  type DocBlock,
  type ImageBlock,
} from '../../lib/docBlocks'
import { documentToPdf, nonLatinWarning } from '../../lib/docPdf'
import type { ExactPages } from '../../lib/exactPages'
import { fileToBlocks, OFFICE_ACCEPT, SOURCE_LABEL, SOURCE_LABEL_HI, type ReadFile } from '../../lib/office'
import { lostNotes } from '../../lib/officeNotes'
import { OfficeError, type LostKind } from '../../lib/officeXml'
import { ExactPreview } from './ExactPreview'
import './office.css'

const DEFAULTS = { pageSize: 'a4', direction: 'auto', wide: 'fit', marginMm: 18 } as {
  pageSize: 'a4' | 'letter'
  direction: 'auto' | 'portrait' | 'landscape'
  wide: 'fit' | 'split'
  marginMm: number
}
const RULES: SettingRules<typeof DEFAULTS> = {
  pageSize: ['a4', 'letter'],
  direction: ['auto', 'portrait', 'landscape'],
  wide: ['fit', 'split'],
  marginMm: { min: 8, max: 40 },
}

const WORD_LOOKS = ['text', 'exact'] as const
const SLIDE_LOOKS = ['slides', 'outline'] as const

/** A preview this long is quick to draw and to scroll. */
const MOST_ROWS = 150
const MOST_BLOCKS = 300

type Item = {
  id: number
  file: File
  read?: ReadFile
  /** Why it could not be read or converted. */
  problem?: Error
}

class Stopped extends Error {}

/** The first sheet is often called just “Sheet1”, so a workbook goes by its file name. */
const titleOf = (file: File, read: ReadFile) =>
  /^(xlsx|ods|csv|tsv)$/.test(read.kind) ? baseName(file.name) : documentTitle(read.blocks, baseName(file.name))

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'document'

function problemWords(error: Error, language: 'en' | 'hi'): string {
  return language === 'hi' && 'hi' in error && typeof error.hi === 'string' ? error.hi : error.message
}

/** The first part of a long document. Null when all of it is short enough. */
function shorten(blocks: DocBlock[]): DocBlock[] | null {
  let rows = MOST_ROWS
  let cut = blocks.length > MOST_BLOCKS
  const out: DocBlock[] = []
  for (const block of blocks.slice(0, MOST_BLOCKS)) {
    if (block.kind !== 'table' || block.rows.length <= rows) {
      if (block.kind === 'table') rows -= block.rows.length
      out.push(block)
      continue
    }
    cut = true
    if (rows > 1) out.push({ ...block, rows: block.rows.slice(0, rows) })
    break
  }
  return cut ? out : null
}

export default function OfficeTool() {
  const { language } = useI18n()
  const L = useCallback((en: string, hi: string) => (language === 'hi' ? hi : en), [language])
  const [items, setItems] = useState<Item[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const { settings, update } = useToolSettings('office', DEFAULTS, RULES)
  const [margin, setMargin] = useState<string | null>(null)
  const [wordLook, setWordLook] = useQueryMode<(typeof WORD_LOOKS)[number]>(WORD_LOOKS, 'text', 'word')
  const [slideLook, setSlideLook] = useQueryMode<(typeof SLIDE_LOOKS)[number]>(SLIDE_LOOKS, 'slides', 'slides')
  const [header, setHeader] = useState('')
  const [footer, setFooter] = useState('')
  const [work, setWork] = useState<{ label: string; value?: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [outputs, setOutputs] = useState<File[]>([])
  const [done, setDone] = useState<string | null>(null)
  const [whole, setWhole] = useState(false)
  const [missing, setMissing] = useState(0)
  const preview = useRef<HTMLElement>(null)
  const stacked = useStacked()
  const takeOut = useRemoval()
  const nextId = useRef(1)
  const stop = useRef(false)
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      stop.current = true
    }
  }, [])

  const spoken = useRef(language)

  const readOne = useCallback(async (item: Item, tongue: 'en' | 'hi') => {
    let result: Pick<Item, 'read' | 'problem'>
    try {
      const read = await fileToBlocks(item.file, tongue)
      if (!read.blocks.length) {
        const { name } = item.file
        throw new Error(tongue === 'hi' ? `“${name}” में पढ़ने लायक कुछ नहीं मिला।` : `Nothing to read in “${name}”.`)
      }
      result = { read, problem: undefined }
    } catch (reason) {
      result = { read: undefined, problem: reason instanceof Error ? reason : new Error(String(reason)) }
    }
    if (gone.current) return
    setItems((list) => list.map((one) => (one.id === item.id ? { ...one, ...result } : one)))
  }, [])

  const add = async (files: File[]) => {
    if (!files.length) return
    const fresh = files.map((file): Item => ({ id: nextId.current++, file }))
    setItems((list) => [...list, ...fresh])
    setError(null)
    setOutputs([])
    setDone(null)
    // One after the other, so that a stack of large files does not fill the memory at once.
    for (const item of fresh) {
      if (gone.current) return
      await readOne(item, language)
    }
  }

  // Words such as "Notes" and "Slide 2" are part of what was read.
  useEffect(() => {
    if (spoken.current === language) return
    spoken.current = language
    void (async () => {
      for (const item of items) if (item.read) await readOne(item, language)
    })()
  }, [language, items, readOne])

  useHandoff((payload) => {
    const files = handoffFiles(payload)
    if (files.length) void add(files)
  })

  const remove = (item: Item) => {
    const rest = items.filter((one) => one !== item)
    takeOut(items, setItems, rest, { name: item.file.name })
    if (item.id === selectedId) {
      const at = items.indexOf(item)
      setSelectedId((rest[at] ?? rest[at - 1])?.id ?? null)
    }
    setOutputs([])
    setDone(null)
  }

  const isExact = (read: ReadFile) =>
    read.deck ? slideLook === 'slides' : read.kind === 'docx' && wordLook === 'exact'

  const selected =
    items.find((item) => item.id === selectedId) ?? items.find((item) => !item.problem) ?? items[0] ?? null
  const read = selected?.read ?? null
  const exact = !!read && isExact(read)
  const ready = items.filter((item) => item.read)
  const reading = items.some((item) => !item.read && !item.problem)
  const hasWord = ready.some((item) => item.read!.kind === 'docx')
  const hasSlides = ready.some((item) => item.read!.deck)
  const paged = ready.some((item) => !isExact(item.read!))
  const hasTables = ready.some(
    (item) => !isExact(item.read!) && item.read!.blocks.some((block) => block.kind === 'table'),
  )

  const title = selected && read ? titleOf(selected.file, read) : ''
  const short = useMemo(() => (read && !whole ? shorten(read.blocks) : null), [read, whole])
  const html = useMemo(() => (read && !exact ? blocksToHtml(short ?? read.blocks) : ''), [read, exact, short])
  const words = useMemo(() => (read ? countWords(read.blocks) : 0), [read])
  const markdown = useMemo(() => (read ? blocksToMarkdown(read.blocks) : ''), [read])
  const fontWarning = useMemo(
    () =>
      read && !exact
        ? nonLatinWarning([header || title, footer, blocksToText(read.blocks)].join('\n'), language)
        : null,
    [read, exact, header, footer, title, language],
  )
  const notes = useMemo(() => {
    if (!read) return []
    const there: LostKind[] = read.kind === 'docx' && exact ? ['headers'] : read.deck && !exact ? ['shapes'] : []
    return lostNotes(read.lost, language, there)
  }, [read, exact, language])

  useEffect(() => {
    setWhole(false)
    setMissing(0)
  }, [selected?.id, exact])

  const openExact = useCallback(async (file: File, source: ReadFile): Promise<ExactPages> => {
    const { openSlidePages, openWordPages } = await import('../../lib/exactPages')
    return source.deck ? openSlidePages(source.deck) : openWordPages(new Uint8Array(await file.arrayBuffer()))
  }, [])
  const file = selected?.file
  const openSelected = useCallback(() => openExact(file!, read!), [openExact, file, read])

  const makePdf = async (item: Item, onPage: (page: number, total: number) => void): Promise<Blob> => {
    const source = item.read!
    const name = titleOf(item.file, source)
    if (!isExact(source)) {
      return documentToPdf(source.blocks, { ...settings, header, footer, title: name }, onPage)
    }
    const pages = await openExact(item.file, source)
    try {
      const { exactPdf } = await import('../../lib/exactPages')
      return await exactPdf(pages, { title: name, onProgress: onPage })
    } finally {
      pages.close()
    }
  }

  const savePdfs = async () => {
    const list = ready
    if (!list.length) return
    stop.current = false
    setError(null)
    setOutputs([])
    setDone(null)
    setItems((all) => all.map((item) => (item.read && item.problem ? { ...item, problem: undefined } : item)))
    const made: File[] = []
    const taken = new Set<string>()
    let failed = 0
    let halted = false
    for (const [n, item] of list.entries()) {
      const { name } = item.file
      const label = (page?: number, total?: number) => {
        const which = list.length > 1 ? L(`File ${n + 1} of ${list.length}: `, `फ़ाइल ${n + 1}/${list.length}: `) : ''
        return (
          which +
          (page
            ? L(`${name}, page ${page} of ${total}`, `${name}, पन्ना ${page}/${total}`)
            : L(`Making the PDF of ${name}`, `${name} का PDF बन रहा है`))
        )
      }
      setWork({ label: label(), value: n / list.length })
      // Lets the label show before a long stretch of work.
      await new Promise((resolve) => setTimeout(resolve))
      try {
        const blob = await makePdf(item, (page, total) => {
          if (stop.current) throw new Stopped()
          setWork({ label: label(page, total), value: (n + (page - 1) / total) / list.length })
        })
        if (stop.current) throw new Stopped()
        made.push(new File([blob], uniqueName(`${baseName(name)}.pdf`, taken), { type: 'application/pdf' }))
      } catch (reason) {
        if (reason instanceof Stopped) {
          halted = true
          break
        }
        failed += 1
        const problem = reason instanceof Error ? reason : new Error(String(reason))
        if (list.length === 1) setError(problemWords(problem, language))
        else setItems((all) => all.map((one) => (one.id === item.id ? { ...one, problem } : one)))
      }
    }
    if (gone.current) return
    setWork(null)
    if (halted) {
      setDone(L('Stopped. Nothing was saved.', 'रोक दिया। कुछ सेव नहीं हुआ।'))
      return
    }
    if (!made.length) return
    const missed = failed
      ? L(
          ` ${failed} could not be converted. The reason is beside ${failed === 1 ? 'it' : 'each'} in the list.`,
          ` ${failed} फ़ाइल नहीं बदली जा सकी। वजह सूची में उसके साथ लिखी है।`,
        )
      : ''
    if (made.length === 1) {
      const saved = await downloadNamed(made[0], made[0].name)
      const result = saved ? new File([made[0]], saved, { type: 'application/pdf' }) : made[0]
      setOutputs([result])
      setDone(
        saved
          ? L(
              `Made ${result.name}, ${formatBytes(result.size)}.`,
              `${result.name} तैयार है, ${formatBytes(result.size)}।`,
            ) + missed
          : missed.trim() || null,
      )
      return
    }
    const entries = await Promise.all(
      made.map(async (one) => ({ name: one.name, data: new Uint8Array(await one.arrayBuffer()) })),
    )
    const zip = new Blob([zipStore(entries).slice()], { type: 'application/zip' })
    setOutputs(made)
    setDone(
      L(
        `Made ${made.length} PDFs, ${formatBytes(zip.size)} together.`,
        `${made.length} PDF तैयार हैं, कुल ${formatBytes(zip.size)}।`,
      ) + missed,
    )
    await downloadNamed(zip, 'documents.zip')
  }

  const saveOther = async (kind: 'docx' | 'md' | 'txt') => {
    if (!selected || !read) return
    const base = baseName(selected.file.name)
    setError(null)
    try {
      if (kind === 'docx') {
        const [{ buildDocx }, { drawablePictures }] = await Promise.all([
          import('../../lib/docx'),
          import('../../lib/docPicture'),
        ])
        const landscape = !exact && settings.direction === 'landscape'
        const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        const bytes = buildDocx(await drawablePictures(read.blocks), { landscape })
        await downloadNamed(new Blob([bytes.slice()], { type }), `${base}.docx`)
        return
      }
      const pictures = read.blocks.filter((block): block is ImageBlock => block.kind === 'image')
      if (kind === 'txt' || !pictures.length) {
        const body = kind === 'md' ? markdown : blocksToText(read.blocks)
        await downloadNamed(new Blob([body], { type: 'text/plain;charset=utf-8' }), `${base}.${kind}`)
        return
      }
      // Markdown only points to its pictures, so they travel beside it.
      const { addressBytes, pictureKind } = await import('../../lib/docPicture')
      const names = new Map<string, string>()
      const entries: { name: string; data: Uint8Array }[] = []
      const body = blocksToMarkdown(read.blocks, ({ src }) => {
        const known = names.get(src)
        if (known) return known
        const data = addressBytes(src) ?? new Uint8Array()
        const name = `pictures/${names.size + 1}.${(pictureKind(data) ?? 'png').replace('jpeg', 'jpg')}`
        names.set(src, name)
        entries.push({ name, data })
        return name
      })
      const zip = zipStore([{ name: `${base}.md`, data: new TextEncoder().encode(body) }, ...entries])
      await downloadNamed(new Blob([zip.slice()], { type: 'application/zip' }), `${base}-markdown.zip`)
    } catch (reason) {
      setError(reason instanceof Error ? problemWords(reason, language) : String(reason))
    }
  }

  const printDoc = () => {
    flushSync(() => setWhole(true))
    document.body.classList.add('printing-md')
    window.print()
    document.body.classList.remove('printing-md')
  }

  const labels = language === 'hi' ? SOURCE_LABEL_HI : SOURCE_LABEL
  const saveArea = (
    <>
      {work ? (
        <JobProgress label={work.label} value={work.value} onStop={() => (stop.current = true)} />
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={!ready.length || reading}
          onClick={() => void savePdfs()}
        >
          {reading ? <span className="spinner" aria-hidden="true" /> : null}
          {reading
            ? L('Reading…', 'पढ़ रहे हैं…')
            : ready.length > 1
              ? L(`Download ${ready.length} PDFs (ZIP)`, `${ready.length} PDF डाउनलोड करें (ZIP)`)
              : L('Download PDF', 'PDF डाउनलोड करें')}
        </button>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <StatusText>{done}</StatusText>
    </>
  )

  return (
    <ToolLayout
      title={L('Office to PDF', 'Office से PDF')}
      lede={L(
        'Word, PowerPoint, Excel, OpenDocument, e-books, e-mail and plain text, turned into a PDF or another format.',
        'Word, PowerPoint, Excel, OpenDocument, ई-बुक, ई-मेल और सादा टेक्स्ट से PDF या दूसरा रूप बनाएँ।',
      )}
    >
      {!items.length ? (
        <DropZone
          accept={OFFICE_ACCEPT}
          multiple
          label={L('Drop one or more documents', 'एक या ज़्यादा दस्तावेज़ डालें')}
          hint={L(
            'Word, PowerPoint, Excel, .odt, .ods, .odp, .epub, .eml, .rtf, .csv, .md, .html or .txt',
            'Word, PowerPoint, Excel, .odt, .ods, .odp, .epub, .eml, .rtf, .csv, .md, .html या .txt',
          )}
          onFiles={(files) => void add(files)}
        />
      ) : (
        <>
          <div className="split office-split">
            <section className="panel office-files no-print">
              <ul className="file-list" aria-label={L('Files', 'फ़ाइलें')}>
                {items.map((item) => {
                  const current = item === selected
                  const { name } = item.file
                  return (
                    <li key={item.id} className="file-row office-file" data-current={current || undefined}>
                      <button
                        type="button"
                        className="office-pick"
                        aria-pressed={current}
                        title={name}
                        onClick={() => setSelectedId(item.id)}
                      >
                        <FileText size={18} aria-hidden="true" />
                        <span className="office-name">{name}</span>
                        <span className="file-row-meta">
                          {item.read
                            ? labels[item.read.kind]
                            : item.problem
                              ? L('Not readable', 'पढ़ी नहीं गई')
                              : L('Reading…', 'पढ़ रहे हैं…')}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost office-remove"
                        aria-label={L(`Remove ${name}`, `${name} हटाएँ`)}
                        disabled={!!work}
                        onClick={() => remove(item)}
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                      {item.problem ? (
                        <ErrorText
                          as="span"
                          className="file-row-meta"
                          report={item.problem instanceof OfficeError ? false : undefined}
                        >
                          {problemWords(item.problem, language)}
                        </ErrorText>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              <DropZone
                compact
                accept={OFFICE_ACCEPT}
                multiple
                label={L('Add more files', 'और फ़ाइलें जोड़ें')}
                onFiles={(files) => void add(files)}
              />

              {read ? (
                <>
                  <p className="hint">
                    {read.deck
                      ? L(`${read.deck.slides.length} slides`, `${read.deck.slides.length} स्लाइड`)
                      : L(`${words} words`, `${words} शब्द`)}
                    {read.deck ? ` · ${L(`${words} words`, `${words} शब्द`)}` : ''}
                  </p>
                  {notes.length || missing ? (
                    <div className="banner office-notes">
                      <p>{L('Not everything came along:', 'सब कुछ नहीं आ सका:')}</p>
                      <ul>
                        {missing ? (
                          <li>
                            {L(
                              `${missing === 1 ? 'One word does' : `About ${missing} words do`} not show in this look. Choose “Clean text” to have them all.`,
                              `करीब ${missing} शब्द इस रूप में नहीं दिखते। सब पाने के लिए “साफ़ टेक्स्ट” चुनें।`,
                            )}
                          </li>
                        ) : null}
                        {notes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {fontWarning ? <p className="banner">{fontWarning}</p> : null}
                  {stacked ? (
                    <button
                      type="button"
                      className="btn btn-sm office-look"
                      onClick={() => preview.current?.scrollIntoView({ block: 'start' })}
                    >
                      <Eye size={16} aria-hidden="true" /> {L('See the preview', 'झलक देखें')}
                    </button>
                  ) : null}
                  <div className="row office-other">
                    <span className="hint">{L('Other formats:', 'दूसरे रूप:')}</span>
                    <button type="button" className="btn btn-sm" onClick={() => void saveOther('docx')}>
                      {L('Word (.docx)', 'Word (.docx)')}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => void saveOther('md')}>
                      Markdown
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => void saveOther('txt')}>
                      {L('Plain text', 'सादा टेक्स्ट')}
                    </button>
                    {!exact ? (
                      <button type="button" className="btn btn-sm" onClick={printDoc}>
                        {L('Print', 'प्रिंट')}
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}
            </section>

            <aside className="panel no-print">
              {hasWord ? (
                <>
                  <Segmented
                    label={L('How Word files look', 'Word फ़ाइलें कैसी दिखें')}
                    value={wordLook}
                    onChange={setWordLook}
                    block
                    options={[
                      { value: 'text', label: L('Clean text', 'साफ़ टेक्स्ट') },
                      { value: 'exact', label: L('Like the original', 'मूल जैसी') },
                    ]}
                  />
                  <p className="hint">
                    {wordLook === 'exact'
                      ? L(
                          'Fonts, colours, columns, headers and page size of the file. Bigger, and lines may break a little differently where this device does not have the font. Some drawn shapes may be missing.',
                          'फ़ाइल के ही फ़ॉन्ट, रंग, कॉलम, हेडर और पन्ने का आकार। फ़ाइल बड़ी बनेगी, और जो फ़ॉन्ट इस डिवाइस पर नहीं है वहाँ लाइनें थोड़ी अलग टूट सकती हैं। कुछ बनाई हुई आकृतियाँ छूट सकती हैं।',
                        )
                      : L(
                          'Text, headings, lists, tables, pictures, links and footnotes in one tidy style. A small file.',
                          'टेक्स्ट, शीर्षक, सूचियाँ, टेबल, तस्वीरें, लिंक और फ़ुटनोट एक साफ़ शैली में। छोटी फ़ाइल।',
                        )}
                  </p>
                </>
              ) : null}
              {hasSlides ? (
                <>
                  <Segmented
                    label={L('How presentations look', 'प्रेज़ेंटेशन कैसी दिखे')}
                    value={slideLook}
                    onChange={setSlideLook}
                    block
                    options={[
                      { value: 'slides', label: L('Slides', 'स्लाइड') },
                      { value: 'outline', label: L('Outline', 'रूपरेखा') },
                    ]}
                  />
                  <p className="hint">
                    {slideLook === 'slides'
                      ? L(
                          'One page for each slide. Animations, shadows and other effects are not in a PDF.',
                          'हर स्लाइड का एक पन्ना। ऐनिमेशन, परछाईं और दूसरे असर PDF में नहीं आते।',
                        )
                      : L(
                          'The words, tables and pictures of each slide, without its design.',
                          'हर स्लाइड के शब्द, टेबल और तस्वीरें, बिना डिज़ाइन के।',
                        )}
                  </p>
                </>
              ) : null}
              {paged ? (
                <>
                  <label className="field">
                    <span>{L('Page', 'पन्ना')}</span>
                    <select
                      value={settings.pageSize}
                      onChange={(e) => update({ pageSize: e.target.value as typeof settings.pageSize })}
                    >
                      <option value="a4">A4</option>
                      <option value="letter">{L('US Letter', 'US लेटर')}</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>{L('Direction', 'दिशा')}</span>
                    <select
                      value={settings.direction}
                      onChange={(e) => update({ direction: e.target.value as typeof settings.direction })}
                    >
                      <option value="auto">{L('Sideways for wide tables', 'चौड़ी टेबल के लिए आड़ा')}</option>
                      <option value="portrait">{L('Always upright', 'हमेशा खड़ा')}</option>
                      <option value="landscape">{L('Always sideways', 'हमेशा आड़ा')}</option>
                    </select>
                  </label>
                  {hasTables ? (
                    <label className="field">
                      <span>{L('Wide tables', 'चौड़ी टेबल')}</span>
                      <select
                        value={settings.wide}
                        onChange={(e) => update({ wide: e.target.value as typeof settings.wide })}
                      >
                        <option value="fit">{L('Smaller letters to fit', 'छोटे अक्षर, एक ही पन्ने पर')}</option>
                        <option value="split">{L('More columns on next pages', 'बाकी कॉलम अगले पन्नों पर')}</option>
                      </select>
                    </label>
                  ) : null}
                  <label className="field">
                    <span>{L('Margin (mm)', 'हाशिया (mm)')}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={8}
                      max={40}
                      value={margin ?? settings.marginMm}
                      onChange={(e) => {
                        const value = Number(e.target.value)
                        setMargin(e.target.value)
                        if (value >= 8 && value <= 40) update({ marginMm: value })
                      }}
                      onBlur={() => {
                        const value = Number(margin)
                        if (margin?.trim() && Number.isFinite(value))
                          update({ marginMm: Math.min(40, Math.max(8, value)) })
                        setMargin(null)
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>{L('Top of each page', 'हर पन्ने के ऊपर')}</span>
                    <input
                      value={header}
                      onChange={(e) => setHeader(e.target.value)}
                      placeholder={ready.length > 1 ? L('Title of each file', 'हर फ़ाइल का शीर्षक') : title}
                    />
                  </label>
                  <label className="field">
                    <span>{L('Foot of each page', 'हर पन्ने के नीचे')}</span>
                    <input
                      value={footer}
                      onChange={(e) => setFooter(e.target.value)}
                      placeholder={L('Page numbers only', 'सिर्फ़ पन्ना नंबर')}
                    />
                  </label>
                </>
              ) : null}
              {read ? <SendTo from="office" files={outputs} text={markdown} share={!!outputs.length} /> : null}
              <SaveBar panel>{saveArea}</SaveBar>
            </aside>
            {selected && read ? (
              <section
                ref={preview}
                className="panel print-root md-preview office-preview"
                aria-label={L('Preview', 'झलक')}
                data-exact={exact || undefined}
                tabIndex={0}
              >
                {exact ? (
                  <ExactPreview
                    open={openSelected}
                    slides={!!read.deck}
                    onReady={(pages) => {
                      if (read.deck) return
                      void import('../../lib/exactPages').then(({ missingWords }) =>
                        setMissing(missingWords(blocksToText(read.blocks), `${pages.text} Notes टिप्पणियाँ`)),
                      )
                    }}
                  />
                ) : (
                  <article dangerouslySetInnerHTML={{ __html: html }} />
                )}
                {!exact && short ? (
                  <div className="office-more no-print">
                    <p className="hint">
                      {L('This is the beginning. The PDF has all of it.', 'यह सिर्फ़ शुरुआत है। PDF में सब कुछ होगा।')}
                    </p>
                    <button type="button" className="btn btn-sm" onClick={() => setWhole(true)}>
                      {L('Show everything', 'सब दिखाएँ')}
                    </button>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
          <SaveBar>{saveArea}</SaveBar>
        </>
      )}
    </ToolLayout>
  )
}
