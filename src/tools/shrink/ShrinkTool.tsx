import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { PdfGate } from '../../components/PdfGate'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { useToolPreset } from '../../lib/actions'
import { plainDigits } from '../../lib/digits'
import { downloadNamed } from '../../lib/download'
import { uniqueName } from '../../lib/folder'
import { formatBytes, parseByteLimit } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { isLoadFailure } from '../../lib/loadFailure'
import { carryCaution } from '../../lib/pdfCautions'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import { isPageDrawError, pageProblemMessage } from '../../lib/pdfPageCheck'
import { compactPdf, PRESET_DPI, type CompactResult, type CompactWay, type ShrinkPreset } from '../../lib/pdfShrink'
import { shrinkStateFromPreset } from '../../lib/toolPresets'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfGate, type OpenedPdf } from '../../lib/usePdfGate'
import { useQueryMode } from '../../lib/useQueryMode'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { zipStore } from '../../lib/zip'
import { BeforeAfter } from './BeforeAfter'
import './shrink.css'

const WAYS = ['keep', 'pages', 'lossless'] as const
const TARGETS = ['100kb', '200kb', '500kb', '1mb', '2mb']

type Item = OpenedPdf & { id: string }
type Made = { item: Item; file: File; result: CompactResult; limit?: number; way: CompactWay }
type Trouble = { id: string; name: string; message: string | null }

/** "200kb" as people write it. */
const showLimit = (limit: string) =>
  limit
    .trim()
    .toUpperCase()
    .replace(/^([\d.]+)\s*([KMG]?B)$/, '$1 $2')

export default function ShrinkTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [items, setItems] = useState<Item[]>([])
  const [way, setWay] = useQueryMode<CompactWay>(WAYS, 'keep')
  const [preset, setPreset] = useState<ShrinkPreset>('ebook')
  const [limit, setLimit] = useState('')
  const [grayscale, setGrayscale] = useState(false)
  const [strip, setStrip] = useState(true)
  const [running, setRunning] = useState<{ name: string; at: number; of: number; part?: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [troubles, setTroubles] = useState<Trouble[]>([])
  /** Files that are not PDFs, given together with some that are. */
  const [foreign, setForeign] = useState<string[]>([])
  const [made, setMade] = useState<Made[]>([])
  const [looking, setLooking] = useState<string | null>(null)
  const job = useRef<AbortController | null>(null)
  const gate = usePdfGate()
  useUnsavedWork(made)
  useEffect(() => () => job.current?.abort(), [])

  /** A result only fits the settings it was made with. */
  const forget = () => {
    job.current?.abort()
    job.current = null
    setRunning(null)
    setMade([])
    setTroubles([])
    setError(null)
    setLooking(null)
  }
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      forget()
      set(value)
    }

  const take = async (files: File[]) => {
    const pdfs = files.filter((file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name))
    forget()
    if (!pdfs.length) {
      setForeign([])
      setError(L('That is not a PDF. Choose a PDF file.', 'यह PDF नहीं है। PDF फ़ाइल चुनें।'))
      return
    }
    setItems([])
    setForeign(files.filter((file) => !pdfs.includes(file)).map(({ name }) => name))
    const opened = await gate.open(pdfs)
    if (opened) setItems(opened.map((pdf) => ({ ...pdf, id: crypto.randomUUID() })))
  }

  useWarmEngine(warmPdfEngines)
  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })
  const applyLimit = useCallback((saved: { limit?: unknown }) => {
    const next = shrinkStateFromPreset(saved)
    if (next.limit) setLimit(next.limit)
  }, [])
  useToolPreset('shrink', applyLimit)

  const maxBytes = parseByteLimit(plainDigits(limit).replace(',', '.'))
  const badLimit = way !== 'lossless' && limit.trim() !== '' && !maxBytes

  /** What went wrong with one file, or null when the file itself seems broken. */
  const explain = (err: unknown): string | null =>
    isPageDrawError(err)
      ? pageProblemMessage(err.problem, err.pages, language)
      : isLoadFailure(err)
        ? err.message
        : null

  const run = async (chosen: Item[], how: CompactWay) => {
    job.current?.abort()
    const control = new AbortController()
    job.current = control
    const { signal } = control
    setError(null)
    setLooking(null)
    const ids = new Set(chosen.map((item) => item.id))
    const kept = made.filter(({ item }) => !ids.has(item.id))
    const used = new Set(kept.map(({ file }) => file.name))
    const bad = troubles.filter(({ id }) => !ids.has(id))
    const fresh: Made[] = []
    const ceiling = how === 'lossless' ? undefined : maxBytes
    for (const [index, item] of chosen.entries()) {
      const { name } = item.file
      const place = { name, at: index + 1, of: chosen.length }
      setRunning(place)
      // Lets the page draw the label before the work takes the thread.
      await new Promise((resolve) => setTimeout(resolve, 20))
      if (signal.aborted) return
      try {
        const result = await compactPdf(item.bytes, {
          way: how,
          preset,
          maxBytes: ceiling,
          grayscale: grayscale && how !== 'lossless',
          strip,
          open: openPdf,
          close: destroyPdfJs,
          signal,
          progress: (part) => {
            if (!signal.aborted) setRunning({ ...place, part })
          },
        })
        if (signal.aborted) return
        // A second go that misses the limit as well is only worth it when it is smaller.
        const earlier = made.find((entry) => entry.item.id === item.id)
        if (earlier && !result.withinLimit && earlier.file.size <= result.bytes.length) {
          fresh.push({ ...earlier, way: how })
          continue
        }
        const base = name.replace(/\.pdf$/i, '') || 'document'
        const wanted = result.did === 'original' ? `${base}.pdf` : `${base}-smaller.pdf`
        const file = new File([result.bytes as BlobPart], uniqueName(wanted, used), { type: 'application/pdf' })
        fresh.push({ item, file, result, limit: ceiling, way: how })
      } catch (err) {
        if (signal.aborted) return
        console.warn(`Could not shrink ${name}`, err)
        bad.push({ id: item.id, name, message: explain(err) })
      }
    }
    if (signal.aborted) return
    const all = [...kept, ...fresh]
    setRunning(null)
    setTroubles(bad)
    // In the order the files were given, also after some were done again.
    setMade(items.flatMap(({ id }) => all.find(({ item }) => item.id === id) ?? []))
    if (chosen.length === 1 && fresh.length === 1 && fresh[0].result.did !== 'original') setLooking(fresh[0].item.id)
  }

  const zip = useMemo(
    () =>
      made.length > 1
        ? () =>
            new File(
              [zipStore(made.map(({ file, result }) => ({ name: file.name, data: result.bytes }))) as BlobPart],
              'smaller-pdfs.zip',
              { type: 'application/zip' },
            )
        : null,
    [made],
  )

  const missed = made.filter(({ result }) => !result.withinLimit)
  const canGoOn = missed.filter(({ way: used }) => used === 'keep')
  const before = made.reduce((sum, { item }) => sum + item.file.size, 0)
  const after = made.reduce((sum, { file }) => sum + file.size, 0)
  const damaged = troubles.filter(({ message }) => !message)
  const files = useMemo(() => made.map(({ file }) => file), [made])

  const about = ({ item, file, result, limit: ceiling }: Made): string[] => {
    const lines: string[] = []
    const limited = ceiling ? showLimit(limit) : ''
    if (!result.withinLimit)
      lines.push(
        L(
          `Still over ${limited}. This is the smallest it gets this way.`,
          `अब भी ${limited} से बड़ी है। इस तरीके से इससे छोटी नहीं होती।`,
        ),
      )
    if (result.did === 'original')
      lines.push(
        L(
          'It could not be made smaller, so this is your original file.',
          'यह और छोटी नहीं हो सकी, इसलिए यह आपकी मूल फ़ाइल ही है।',
        ),
      )
    else if (result.did === 'rewritten' && file.size > item.file.size)
      lines.push(
        L(
          'The hidden details are out, which made this small file a little larger. There was nothing else to save.',
          'छिपी जानकारी हट गई, जिससे यह छोटी फ़ाइल थोड़ी बड़ी हो गई। इसमें और कुछ घटाने को नहीं था।',
        ),
      )
    else if (ceiling && result.did === 'rewritten' && result.withinLimit)
      lines.push(
        item.file.size <= ceiling
          ? L(
              `It was already under ${limited}, so the quality was not touched.`,
              `यह पहले से ${limited} से कम थी, इसलिए क्वालिटी नहीं बदली गई।`,
            )
          : L('It fits without any loss of quality.', 'क्वालिटी घटाए बिना ही यह सीमा में आ गई।'),
      )
    else if (result.did === 'rewritten' && way !== 'lossless')
      lines.push(
        L(
          'No picture in it could be made much smaller, so there is little to save.',
          'इसमें कोई तस्वीर नहीं है जो और छोटी हो सके, इसलिए ज़्यादा जगह नहीं बच सकती।',
        ),
      )
    else if (result.did === 'rewritten' && file.size > item.file.size * 0.99)
      lines.push(
        L(
          'It was already packed well, so almost nothing was saved.',
          'यह पहले से अच्छी तरह पैक थी, इसलिए लगभग कुछ नहीं बचा।',
        ),
      )
    if (result.did === 'pictures')
      lines.push(
        L(
          `${result.pictures} ${result.pictures === 1 ? 'picture is' : 'pictures are'} smaller now. The text can still be selected.`,
          `${result.pictures} तस्वीरें छोटी की गईं। टेक्स्ट अब भी चुना जा सकता है।`,
        ),
      )
    if (result.did === 'pages')
      lines.push(
        L(
          'Every page is a picture now. Its words can still be searched and copied.',
          'अब हर पेज एक तस्वीर है। उसके शब्द अब भी खोजे और कॉपी किए जा सकते हैं।',
        ),
      )
    if (result.unreadable)
      lines.push(
        L(
          `${result.unreadable} ${result.unreadable === 1 ? 'picture' : 'pictures'} could not be read and stayed as they were.`,
          `${result.unreadable} तस्वीरें पढ़ी नहीं जा सकीं और वैसी ही रहीं।`,
        ),
      )
    if (result.keptPages.length)
      lines.push(
        L(
          `Kept as they were, because a picture on them could not be read: page ${result.keptPages.join(', ')}.`,
          `ये पेज वैसे ही रखे गए, क्योंकि उनकी एक तस्वीर पढ़ी नहीं जा सकी: पेज ${result.keptPages.join(', ')}।`,
        ),
      )
    const caution = file ? carryCaution(result.notes, language) : null
    if (caution) lines.push(caution)
    return lines
  }

  const hints: Record<CompactWay, string> = {
    keep: L(
      'Makes the pictures inside the PDF smaller. Text stays sharp and can be selected.',
      'PDF के अंदर की तस्वीरें छोटी होती हैं। टेक्स्ट साफ़ रहता है और चुना जा सकता है।',
    ),
    pages: L(
      'Turns every page into one picture. Best for scans and strict limits, but text gets a little soft and forms can no longer be filled in.',
      'हर पेज एक तस्वीर बन जाता है। स्कैन और सख़्त सीमा के लिए सबसे अच्छा, पर टेक्स्ट थोड़ा धुंधला होता है और फ़ॉर्म नहीं भरे जा सकते।',
    ),
    lossless: L(
      'Only packs the file better. Nothing on the pages changes, and it saves the least.',
      'फ़ाइल बस बेहतर ढंग से पैक होती है। पेजों पर कुछ नहीं बदलता, और जगह सबसे कम बचती है।',
    ),
  }
  const dpi = (value: ShrinkPreset) => `${PRESET_DPI[value]}\u00a0dpi`

  return (
    <ToolLayout
      title={L('Compress PDF', 'PDF छोटी करें')}
      lede={L(
        'Get a PDF under an upload limit. The text stays text, and you see the page before and after.',
        'PDF को अपलोड सीमा के अंदर लाएँ। टेक्स्ट वैसा ही रहता है, और पेज पहले और बाद में दिखता है।',
      )}
    >
      <DropZone
        accept="application/pdf,.pdf"
        label={items.length ? L('Use other PDFs', 'दूसरी PDF लें') : L('Drop a PDF here', 'PDF यहाँ डालें')}
        hint={L('One, or several at once.', 'एक, या एक साथ कई।')}
        compact={items.length > 0}
        multiple
        onFiles={(list) => void take(list)}
      />
      <PdfGate gate={gate} />
      <ErrorText>{error}</ErrorText>
      <ErrorText>
        {foreign.length
          ? L(
              `Left out, because only PDFs work here: ${foreign.map((name) => `“${name}”`).join(', ')}.`,
              `छोड़ दिया, क्योंकि यहाँ सिर्फ़ PDF चलती है: ${foreign.map((name) => `“${name}”`).join(', ')}।`,
            )
          : null}
      </ErrorText>

      {items.length ? (
        <div className="panel">
          <ul className="file-list">
            {items.map((item) => (
              <li key={item.id} className="file-row">
                <span className="file-row-name" title={item.file.name}>
                  {item.file.name}
                </span>
                <span className="file-row-meta">{formatBytes(item.file.size)}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={L(`Remove ${item.file.name}`, `${item.file.name} हटाएँ`)}
                  onClick={() => {
                    if (running) forget()
                    setItems((list) => list.filter(({ id }) => id !== item.id))
                    setMade((list) => list.filter((entry) => entry.item.id !== item.id))
                    setTroubles((list) => list.filter(({ id }) => id !== item.id))
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          <div className="shr-settings">
            <div className="doc-seg">
              <Segmented
                label={L('How', 'कैसे')}
                value={way}
                onChange={change(setWay)}
                options={[
                  { value: 'keep', label: L('Keep the text', 'टेक्स्ट बना रहे') },
                  { value: 'pages', label: L('Pages as pictures', 'पेज तस्वीर बनें') },
                  { value: 'lossless', label: L('No quality loss', 'क्वालिटी वही रहे') },
                ]}
              />
              <p className="hint">{hints[way]}</p>
            </div>

            {way !== 'lossless' ? (
              <>
                <div className="shr-limit">
                  <div className="field">
                    <span id="shr-limit-label">{L('Largest size allowed', 'ज़्यादा से ज़्यादा कितनी बड़ी')}</span>
                    <div className="chip-row" role="group" aria-labelledby="shr-limit-label">
                      {['', ...TARGETS].map((target) => {
                        const on = target ? parseByteLimit(target) === maxBytes : !limit.trim()
                        return (
                          <button
                            key={target}
                            type="button"
                            className={on ? 'chip chip-on' : 'chip'}
                            aria-pressed={on}
                            onClick={() => change(setLimit)(target)}
                          >
                            {target ? showLimit(target) : L('No limit', 'कोई सीमा नहीं')}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <label className="field">
                    <span>{L('Or another size', 'या कोई और आकार')}</span>
                    <input
                      className="text-input"
                      value={limit}
                      placeholder={L('such as 350 KB', 'जैसे 350 KB')}
                      autoCapitalize="none"
                      aria-invalid={badLimit || undefined}
                      onChange={(event) => change(setLimit)(event.target.value)}
                    />
                  </label>
                  {badLimit ? (
                    <ErrorText report={false}>
                      {L('Write a size such as 350 KB or 1.5 MB.', 'आकार ऐसे लिखें: 350 KB या 1.5 MB।')}
                    </ErrorText>
                  ) : null}
                </div>
                <div className="doc-seg doc-seg-sm">
                  <Segmented
                    label={L('Sharpness of pictures', 'तस्वीरों की बारीकी')}
                    value={preset}
                    onChange={change(setPreset)}
                    options={[
                      { value: 'screen', label: `${L('Screen', 'स्क्रीन')} · ${dpi('screen')}` },
                      { value: 'ebook', label: `${L('Reading', 'पढ़ना')} · ${dpi('ebook')}` },
                      { value: 'print', label: `${L('Print', 'प्रिंट')} · ${dpi('print')}` },
                    ]}
                  />
                  {maxBytes ? (
                    <p className="hint">
                      {L(
                        'It starts with this and goes lower only if the limit asks for it.',
                        'शुरुआत इसी से होती है, और सीमा के लिए ज़रूरी हो तभी घटती है।',
                      )}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}

            <div className="shr-ticks">
              {way !== 'lossless' ? (
                <label className="shr-tick">
                  <input
                    type="checkbox"
                    checked={grayscale}
                    onChange={(event) => change(setGrayscale)(event.target.checked)}
                  />
                  {way === 'pages'
                    ? L('No colour, for even smaller scans', 'बिना रंग, स्कैन और छोटे करने के लिए')
                    : L('Pictures without colour', 'तस्वीरें बिना रंग की')}
                </label>
              ) : null}
              <label className="shr-tick">
                <input type="checkbox" checked={strip} onChange={(event) => change(setStrip)(event.target.checked)} />
                {L(
                  'Take out hidden details, such as the author and where photos were taken',
                  'छिपी जानकारी हटाएँ, जैसे लेखक का नाम और फ़ोटो कहाँ ली गई',
                )}
              </label>
            </div>

            {running ? (
              <JobProgress
                label={L(
                  `Shrinking ${running.name}${running.of > 1 ? ` (${running.at} of ${running.of})` : ''}`,
                  `${running.name} छोटी हो रही है${running.of > 1 ? ` (${running.of} में से ${running.at})` : ''}`,
                )}
                value={running.part}
                onStop={() => {
                  job.current?.abort()
                  setRunning(null)
                }}
              />
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={badLimit}
                onClick={() => {
                  setMade([])
                  setTroubles([])
                  void run(items, way)
                }}
              >
                {items.length > 1
                  ? L(`Shrink ${items.length} PDFs`, `${items.length} PDF छोटी करें`)
                  : L('Shrink PDF', 'PDF छोटी करें')}
              </button>
            )}
          </div>

          <StatusText>
            {made.length && !running
              ? made.length > 1
                ? L(
                    `Done. ${made.length} PDFs went from ${formatBytes(before)} to ${formatBytes(after)}.`,
                    `हो गया। ${made.length} PDF ${formatBytes(before)} से ${formatBytes(after)} की हो गईं।`,
                  )
                : L(
                    `Done. ${formatBytes(before)} is now ${formatBytes(after)}. Ready to save.`,
                    `हो गया। ${formatBytes(before)} से ${formatBytes(after)}। सहेजने के लिए तैयार।`,
                  )
              : null}
          </StatusText>
          {damaged.length ? (
            <ErrorText as="div">
              <span>
                {L(
                  `Left out, because it could not be read: ${damaged.map(({ name }) => `“${name}”`).join(', ')}. It may be damaged.`,
                  `छोड़ दी गई, क्योंकि पढ़ी नहीं जा सकी: ${damaged.map(({ name }) => `“${name}”`).join(', ')}। शायद फ़ाइल ख़राब है।`,
                )}{' '}
                <Link to="/repair-pdf">{L('Try to repair it', 'इसे ठीक करके देखें')}</Link>
              </span>
            </ErrorText>
          ) : null}
          {troubles
            .filter(({ message }) => message)
            .map(({ id, name, message }) => (
              <ErrorText key={id}>{items.length > 1 ? `${name}: ${message}` : message}</ErrorText>
            ))}

          {made.length && !running ? (
            <div className="shr-results">
              {made.map((entry) => {
                const { item, file, result } = entry
                const share = Math.min(99, Math.round((1 - file.size / item.file.size) * 100))
                const open = looking === item.id
                return (
                  <section key={item.id} className="shr-result" aria-label={item.file.name}>
                    <div className="shr-result-text">
                      <p className="shr-result-name">{item.file.name}</p>
                      <p className="shr-result-size">
                        {formatBytes(item.file.size)} → {formatBytes(file.size)}{' '}
                        {share > 0 ? <strong>−{share}%</strong> : null}
                      </p>
                      {about(entry).map((line) => (
                        <p key={line} className="hint">
                          {line}
                        </p>
                      ))}
                    </div>
                    <div className="shr-actions">
                      {result.did !== 'original' ? (
                        <button
                          type="button"
                          className="btn"
                          aria-expanded={open}
                          onClick={() => setLooking(open ? null : item.id)}
                        >
                          {open ? L('Hide preview', 'झलक छिपाएँ') : L('Before and after', 'पहले और बाद में')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={made.length === 1 ? 'btn btn-primary' : 'btn'}
                        aria-label={L(`Save ${file.name}`, `${file.name} सेव करें`)}
                        onClick={() => void downloadNamed(file, file.name)}
                      >
                        {result.withinLimit ? L('Save PDF', 'PDF सेव करें') : L('Save anyway', 'फिर भी सेव करें')}
                      </button>
                    </div>
                    {open ? <BeforeAfter before={item.bytes} after={result.bytes} /> : null}
                  </section>
                )
              })}
              {missed.length ? (
                <div className="banner warn" role="status">
                  <p>
                    {canGoOn.length
                      ? L(
                          `${missed.length === 1 ? `“${missed[0].item.file.name}” is` : `${missed.length} files are`} still over ${showLimit(limit)}. Turning whole pages into pictures can get smaller.`,
                          `${missed.length === 1 ? `“${missed[0].item.file.name}”` : `${missed.length} फ़ाइलें`} अब भी ${showLimit(limit)} से ऊपर ${missed.length === 1 ? 'है' : 'हैं'}। पूरे पेज को तस्वीर बनाने से और छोटी हो सकती है।`,
                        )
                      : L(
                          `Could not get below ${showLimit(limit)}. Try it without colour, or split the file first.`,
                          `${showLimit(limit)} से कम नहीं हो सकी। बिना रंग के आज़माएँ, या पहले फ़ाइल को बाँट लें।`,
                        )}
                  </p>
                  {canGoOn.length ? (
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        void run(
                          canGoOn.map(({ item }) => item),
                          'pages',
                        )
                      }
                    >
                      {L('Use pages as pictures', 'पेज को तस्वीर बनाएँ')}
                    </button>
                  ) : (
                    <Link to="/split-pdf">{L('Split the PDF', 'PDF बाँटें')}</Link>
                  )}
                </div>
              ) : null}
              {zip ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const file = zip()
                    void downloadNamed(file, file.name)
                  }}
                >
                  {L(`Save all ${made.length} as ZIP`, `सभी ${made.length} ZIP में सेव करें`)}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {made.length && !running ? <SendTo from="shrink" files={files} /> : null}
    </ToolLayout>
  )
}
