import { useRef, useState, type KeyboardEvent } from 'react'
import { ArrowDown, ArrowUp, IndentDecrease, IndentIncrease, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { PdfGate } from '../../components/PdfGate'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { endOf, move, newRow, pageOf, rowsOf, shift, takeOut, treeOf, type Row } from '../../lib/bookmarkRows'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import type { CarryNotes } from '../../lib/pdfCarry'
import { carryCaution } from '../../lib/pdfCautions'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfGate } from '../../lib/usePdfGate'
import { useRemoval } from '../../lib/useRemoval'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { PagePreview } from './PagePreview'
import { PasteList } from './PasteList'
import './pdfbookmarks.css'

type Open = { file: File; bytes: Uint8Array; pages: number }

export default function PdfBookmarksTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const gate = usePdfGate()
  const takeOutWithUndo = useRemoval()
  const [open, setOpen] = useState<Open | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [loaded, setLoaded] = useState<Row[]>([])
  const [current, setCurrent] = useState<string | null>(null)
  const [first, setFirst] = useState(true)
  const [page, setPage] = useState(1)
  const [pasting, setPasting] = useState(false)
  const [reading, setReading] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [caution, setCaution] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [damaged, setDamaged] = useState(false)
  const [output, setOutput] = useState<File | null>(null)
  const stop = useRef<AbortController | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const turn = useRef(0)
  useWarmEngine(warmPdfEngines)
  useUnsavedWork(rows === loaded ? null : rows)

  const index = rows.findIndex((row) => row.id === current)
  const wrong = open ? rows.filter((row) => pageOf(row, open.pages) === undefined).length : 0

  const change = (next: (rows: Row[]) => Row[]) => {
    setOutput(null)
    setStatus(null)
    setCaution(null)
    setRows(next)
  }

  const load = async (files: File[]) => {
    const mine = (turn.current += 1)
    const opened = (await gate.open(files.slice(0, 1)))?.[0]
    if (!opened || mine !== turn.current) return
    stop.current?.abort()
    setError(null)
    setDamaged(false)
    setStatus(null)
    setCaution(null)
    setOutput(null)
    try {
      const { readBookmarks } = await import('../../lib/pdfOutline')
      const found = await readBookmarks(opened.bytes)
      if (mine !== turn.current) return
      const start = rowsOf(found.list)
      if (open && rows !== loaded) {
        takeOutWithUndo(rows, setRows, start, {
          label: L(`Changes to ${open.file.name} closed`, `${open.file.name} के बदलाव बंद हुए`),
          restore: () => {
            setOpen(open)
            setLoaded(loaded)
            setFirst(first)
            setPage(1)
            setCurrent(null)
            setStatus(null)
            setCaution(null)
            setOutput(null)
          },
        })
      } else setRows(start)
      setOpen({ file: opened.file, bytes: opened.bytes, pages: found.pages })
      setLoaded(start)
      setFirst(found.first || !start.length)
      setCurrent(null)
      setPage(1)
      setStatus(
        start.length
          ? L(`This PDF has ${start.length} bookmarks.`, `इस PDF में ${start.length} बुकमार्क हैं।`)
          : L('This PDF has no bookmarks yet.', 'इस PDF में अभी कोई बुकमार्क नहीं है।'),
      )
    } catch {
      // The file that was open, with its changes, stays.
      if (mine === turn.current) setDamaged(true)
    }
  }
  useHandoff((payload) => {
    if (payload.files?.length) void load(payload.files)
  })

  /** Goes to a row and puts the cursor in its name, once it is drawn. */
  const focusRow = (id: string) => {
    setCurrent(id)
    requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>(`[data-row="${id}"] input`)?.focus())
  }

  const select = (row: Row) => {
    setCurrent(row.id)
    const target = open ? pageOf(row, open.pages) : null
    if (typeof target === 'number') setPage(target + 1)
  }

  const add = () => {
    const row = newRow('', String(page), index < 0 ? 0 : rows[index].depth)
    const at = index < 0 ? rows.length : endOf(rows, index)
    change((all) => [...all.slice(0, at), row, ...all.slice(at)])
    focusRow(row.id)
  }

  const act = (next: Row[]) => {
    if (next !== rows) change(() => next)
  }

  const remove = () => {
    if (index < 0) return
    const { title } = rows[index]
    setOutput(null)
    setStatus(null)
    setCaution(null)
    takeOutWithUndo(rows, setRows, takeOut(rows, index), {
      label: title ? L(`Removed ${title}`, `${title} हटाया गया`) : L('Removed 1 bookmark', '1 बुकमार्क हटाया गया'),
    })
    const next = rows[index + 1] ?? rows[index - 1]
    if (next) focusRow(next.id)
    else setCurrent(null)
  }

  const onKey = (event: KeyboardEvent) => {
    if (index < 0 || event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      add()
      return
    }
    if (!event.altKey) return
    const done: Record<string, () => Row[]> = {
      ArrowUp: () => move(rows, index, -1),
      ArrowDown: () => move(rows, index, 1),
      ArrowLeft: () => shift(rows, index, -1),
      ArrowRight: () => shift(rows, index, 1),
    }
    if (!done[event.key]) return
    event.preventDefault()
    act(done[event.key]())
  }

  const replace = (next: Row[], label: string) => {
    if (rows.length) takeOutWithUndo(rows, setRows, next, { label })
    else change(() => next)
    setOutput(null)
    setCurrent(null)
  }

  const findThem = async () => {
    if (!open) return
    const work = new AbortController()
    stop.current = work
    setError(null)
    setStatus(null)
    setCaution(null)
    setReading(0)
    let doc: Awaited<ReturnType<typeof openPdf>> | null = null
    try {
      const { findHeadings, readLines } = await import('../../lib/pdfHeadings')
      doc = await openPdf(open.bytes)
      const lines = await readLines(doc, {
        signal: work.signal,
        progress: (done, total) => setReading(done / total),
      })
      const found = rowsOf(findHeadings(lines))
      if (work.signal.aborted) return
      if (found.length) {
        replace(found, L('The old bookmarks were replaced', 'पुराने बुकमार्क बदल दिए गए'))
        setStatus(
          L(
            `Found ${found.length} headings. Check them, some may need a new name.`,
            `${found.length} शीर्षक मिले। देख लें, कुछ के नाम बदलने पड़ सकते हैं।`,
          ),
        )
      } else if (!lines.flat().length)
        setError(
          L(
            'The pages of this PDF are pictures, so there is no text to find headings in. Make it searchable with the OCR tool first, or add bookmarks yourself.',
            'इस PDF के पेज तस्वीरें हैं, इसलिए शीर्षक खोजने को टेक्स्ट नहीं है। पहले OCR टूल से टेक्स्ट बनाएँ, या बुकमार्क ख़ुद जोड़ें।',
          ),
        )
      else
        setError(
          L(
            'No headings were found: all the text has the same size. You can add bookmarks yourself or paste a list.',
            'कोई शीर्षक नहीं मिला: सारा टेक्स्ट एक ही आकार का है। बुकमार्क ख़ुद जोड़ें या सूची पेस्ट करें।',
          ),
        )
    } catch {
      if (!work.signal.aborted) setDamaged(true)
    } finally {
      if (doc) await destroyPdfJs(doc)
      if (stop.current === work) setReading(null)
    }
  }

  const save = async () => {
    if (!open || wrong) return
    setSaving(true)
    setError(null)
    try {
      const { saveBookmarks } = await import('../../lib/pdfOutline')
      const notes: CarryNotes = { signatures: 0, xfa: false }
      const bytes = await saveBookmarks(open.bytes, treeOf(rows, open.pages, L('Untitled', 'बिना नाम')), first, notes)
      setCaution(carryCaution(notes, language))
      const name = `${open.file.name.replace(/\.pdf$/i, '')}-bookmarks.pdf`
      const file = new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' })
      setOutput(file)
      setStatus(
        rows.length
          ? L(
              `Done. The new PDF has ${rows.length === 1 ? '1 bookmark' : `${rows.length} bookmarks`}.`,
              `हो गया। नई PDF में ${rows.length} बुकमार्क हैं।`,
            )
          : L('Done. The new PDF has no bookmarks.', 'हो गया। नई PDF में कोई बुकमार्क नहीं है।'),
      )
      await downloadNamed(file, name)
    } catch {
      setDamaged(true)
    } finally {
      setSaving(false)
    }
  }

  const row = rows[index]
  return (
    <ToolLayout
      title={L('PDF bookmark editor', 'PDF बुकमार्क एडिटर')}
      lede={L(
        'Add, rename, move and nest the bookmarks of a PDF, or make them from its headings.',
        'PDF के बुकमार्क जोड़ें, नाम बदलें, आगे-पीछे करें, या उसके शीर्षकों से बनाएँ।',
      )}
    >
      <div className="split">
        <section className="panel stack">
          <DropZone
            compact={Boolean(open)}
            accept="application/pdf,.pdf"
            label={open ? L('Use another PDF', 'दूसरी PDF लें') : L('Drop a PDF.', 'PDF डालें।')}
            onFiles={(files) => void load(files)}
          />
          <PdfGate gate={gate} />
          {damaged ? (
            <p className="status-bad" role="alert">
              {L('This PDF could not be read. It may be damaged.', 'यह PDF पढ़ी नहीं जा सकी। शायद ख़राब है।')}{' '}
              <Link to="/repair-pdf">{L('Try Repair PDF', 'PDF ठीक करके देखें')}</Link>
            </p>
          ) : null}
          <ErrorText>{error}</ErrorText>
          <StatusText>{status}</StatusText>
          {caution ? (
            <p className="banner warn" role="status">
              {caution}
            </p>
          ) : null}
          {open ? (
            <>
              <h2 className="pbm-name">{open.file.name}</h2>
              <div className="row">
                <button type="button" className="btn" onClick={add}>
                  <Plus aria-hidden="true" />
                  {L(`Add page ${page}`, `पेज ${page} जोड़ें`)}
                </button>
                <button type="button" className="btn" disabled={reading !== null} onClick={() => void findThem()}>
                  {L('Make from headings', 'शीर्षकों से बनाएँ')}
                </button>
                <button type="button" className="btn" onClick={() => setPasting(true)}>
                  {L('Paste a list', 'सूची पेस्ट करें')}
                </button>
                {rows.length ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => replace([], L('Bookmarks cleared', 'बुकमार्क साफ़ किए गए'))}
                  >
                    {L('Clear all', 'सब हटाएँ')}
                  </button>
                ) : null}
              </div>
              {reading !== null ? (
                <JobProgress
                  label={L('Looking for headings', 'शीर्षक खोजे जा रहे हैं')}
                  value={reading}
                  onStop={() => {
                    stop.current?.abort()
                    setReading(null)
                  }}
                />
              ) : null}
              {rows.length ? (
                <>
                  <div className="pbm-tools" role="toolbar" aria-label={L('Chosen bookmark', 'चुना हुआ बुकमार्क')}>
                    {(
                      [
                        [ArrowUp, L('Move up', 'ऊपर ले जाएँ'), () => move(rows, index, -1)],
                        [ArrowDown, L('Move down', 'नीचे ले जाएँ'), () => move(rows, index, 1)],
                        [IndentDecrease, L('One level up', 'एक स्तर ऊपर'), () => shift(rows, index, -1)],
                        [
                          IndentIncrease,
                          L('Put under the one above', 'ऊपर वाले के नीचे रखें'),
                          () => shift(rows, index, 1),
                        ],
                      ] as const
                    ).map(([Icon, name, next]) => (
                      <button
                        key={name}
                        type="button"
                        className="icon-btn"
                        aria-label={name}
                        title={name}
                        disabled={!row || next() === rows}
                        onClick={() => act(next())}
                      >
                        <Icon aria-hidden="true" />
                      </button>
                    ))}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={L('Remove', 'हटाएँ')}
                      title={L('Remove', 'हटाएँ')}
                      disabled={!row}
                      onClick={remove}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>
                  <ol className="pbm-list" ref={list} onKeyDown={onKey}>
                    {rows.map((item, i) => {
                      const target = pageOf(item, open.pages)
                      const url = target === null ? item.origin?.url : undefined
                      return (
                        <li
                          key={item.id}
                          data-row={item.id}
                          data-current={item.id === current || undefined}
                          style={{ '--depth': item.depth } as React.CSSProperties}
                          onFocus={() => item.id !== current && select(item)}
                        >
                          <input
                            className="text-input"
                            value={item.title}
                            placeholder={L('Name', 'नाम')}
                            aria-label={L(
                              `Name of bookmark ${i + 1}, level ${item.depth + 1}`,
                              `बुकमार्क ${i + 1} का नाम, स्तर ${item.depth + 1}`,
                            )}
                            title={url}
                            onChange={(event) => {
                              const title = event.target.value
                              change((all) => all.map((one) => (one.id === item.id ? { ...one, title } : one)))
                            }}
                          />
                          <input
                            className="text-input pbm-number"
                            inputMode="numeric"
                            value={item.page}
                            placeholder={url ? L('web', 'वेब') : L('page', 'पेज')}
                            aria-label={L(`Page of bookmark ${i + 1}`, `बुकमार्क ${i + 1} का पेज`)}
                            aria-invalid={target === undefined || undefined}
                            onChange={(event) => {
                              const next = { ...item, page: event.target.value }
                              change((all) => all.map((one) => (one.id === item.id ? next : one)))
                              const to = pageOf(next, open.pages)
                              if (typeof to === 'number') setPage(to + 1)
                            }}
                          />
                        </li>
                      )
                    })}
                  </ol>
                  <p className="hint">
                    {L(
                      'Enter adds one below. Alt with the arrow keys moves the chosen one.',
                      'Enter से नीचे एक और जुड़ता है। Alt के साथ तीर वाले बटन चुने हुए को खिसकाते हैं।',
                    )}
                  </p>
                </>
              ) : null}
            </>
          ) : null}
        </section>
        <aside className="panel stack">
          <h2>{L('Page', 'पेज')}</h2>
          {open ? (
            <>
              <PagePreview bytes={open.bytes} page={page} pages={open.pages} onPage={setPage} />
              {row && pageOf(row, open.pages) !== page - 1 ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    change((all) => all.map((one) => (one.id === row.id ? { ...one, page: String(page) } : one)))
                  }
                >
                  {L(
                    `Make “${row.title || L('Untitled', 'बिना नाम')}” lead to page ${page}`,
                    `“${row.title || 'बिना नाम'}” को पेज ${page} पर ले जाएँ`,
                  )}
                </button>
              ) : null}
            </>
          ) : (
            <p className="hint">{L('The pages show here once you add a PDF.', 'PDF डालने पर पेज यहाँ दिखेंगे।')}</p>
          )}
          <label className="row">
            <input
              type="checkbox"
              checked={first}
              onChange={(event) => {
                setFirst(event.target.checked)
                setOutput(null)
              }}
            />
            {L('Show the bookmarks when the PDF opens', 'PDF खुलते ही बुकमार्क दिखाएँ')}
          </label>
          {wrong && open ? (
            <p className="status-bad" role="alert">
              {L(
                `${wrong === 1 ? 'One bookmark has' : `${wrong} bookmarks have`} a page that is not in this PDF. Use 1 to ${open.pages}, or leave it empty for a heading without a page.`,
                `${wrong} बुकमार्क का पेज इस PDF में नहीं है। 1 से ${open.pages} तक लिखें, या बिना पेज के शीर्षक के लिए ख़ाली छोड़ें।`,
              )}
            </p>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!open || wrong > 0 || saving || (!rows.length && !loaded.length)}
            onClick={() => void save()}
          >
            {L('Save the PDF', 'PDF सेव करें')}
          </button>
          {!open ? (
            <p className="hint">{L('Add a PDF first.', 'पहले PDF डालें।')}</p>
          ) : !rows.length && !loaded.length ? (
            <p className="hint">{L('Add a bookmark first.', 'पहले एक बुकमार्क जोड़ें।')}</p>
          ) : null}
          {output ? <SendTo from="pdfbookmarks" files={[output]} /> : null}
          <p className="hint">
            {L('Joining files?', 'फ़ाइलें जोड़नी हैं?')}{' '}
            <Link to="/pages">
              {L('PDF merge adds a bookmark for each file', 'PDF मर्ज हर फ़ाइल के लिए बुकमार्क जोड़ता है')}
            </Link>
          </p>
        </aside>
      </div>
      {pasting ? (
        <PasteList onClose={() => setPasting(false)} onAdd={(more) => change((all) => [...all, ...more])} />
      ) : null}
    </ToolLayout>
  )
}
