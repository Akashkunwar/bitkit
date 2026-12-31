import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, RotateCcw, RotateCw, X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { PdfGate } from '../../components/PdfGate'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { plainDigits } from '../../lib/digits'
import { downloadNamed } from '../../lib/download'
import { formatBytes, parseByteLimit } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { isLoadFailure } from '../../lib/loadFailure'
import { chunk, readParts, readRange, toggleCut, writeParts, writeRange } from '../../lib/pageRanges'
import { carryCaution } from '../../lib/pdfCautions'
import { warmPdfEngines } from '../../lib/pdfJs'
import type { Bookmark } from '../../lib/pdfOutline'
import type { Share } from '../../lib/pdfPagePlace'
import { renderPageCanvas } from '../../lib/pdfRaster'
import { chapterParts, chaptersOf, outlineDepth, usefulLevel } from '../../lib/pdfSplit'
import { around, printedArea } from '../../lib/pdfTrim'
import { useUndo } from '../../lib/undo'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfGate } from '../../lib/usePdfGate'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemoval } from '../../lib/useRemoval'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { zipStore } from '../../lib/zip'
import { CropFrame, CropNumbers, type Unit } from './CropFrame'
import {
  mergeSheets,
  pieceNames,
  splitSheets,
  writeEach,
  type Made,
  type Order,
  type PicturePaper,
  type Plan,
  type Tools,
} from './makePages'
import { PageGrid, type Cut } from './PageGrid'
import { RangeField } from './RangeField'
import { SplitSettings } from './SplitSettings'
import {
  baseOf,
  groupBy,
  isWholeFrame,
  isMixed,
  moveBefore,
  orderPages,
  partName,
  sheetsFor,
  shownSize,
  SPLIT_KINDS,
  turnShare,
  turnSheets,
  WHOLE,
  type Sheet,
  type Source,
  type SplitKind,
} from './sheets'
import { useThumbs } from './useThumbs'
import './pages.css'

/** Each has its own address: /pages?mode=rotate, and pages such as /rotate-pdf open on it. */
const MODES = ['merge', 'extract', 'split', 'delete', 'rotate', 'crop'] as const
type Mode = (typeof MODES)[number]

/** Whether every page is ticked before anything was pressed. */
const ALL_AT_FIRST: Record<Mode, boolean> = {
  merge: true,
  extract: false,
  split: true,
  delete: false,
  rotate: true,
  crop: true,
}
const NOTHING: Record<Mode, ReadonlySet<string>> = {
  merge: new Set(),
  extract: new Set(),
  split: new Set(),
  delete: new Set(),
  rotate: new Set(),
  crop: new Set(),
}

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
const isPicture = (file: File) =>
  file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name)

type Result = Made & { line: string }

export default function PagesTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const { push } = useUndo()
  const gate = usePdfGate()
  const [mode, setMode] = useQueryMode<Mode>(MODES, 'merge')
  const [items, setItems] = useState<Source[]>([])
  /** Also holds the pages of a file that was removed, so that undo brings them back in their places. */
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [edited, setEdited] = useState(false)
  /** Pages that differ from what is ticked at first. */
  const [flipped, setFlipped] = useState(NOTHING)
  const [byFile, setByFile] = useState(true)
  const [paper, setPaper] = useState<PicturePaper>('match')
  const [kind, setKind] = useQueryMode<SplitKind>(SPLIT_KINDS, 'each', 'by')
  const [parts, setParts] = useState<Record<string, number[][]>>({})
  const [every, setEvery] = useState('2')
  const [limit, setLimit] = useState('5 MB')
  const [outlines, setOutlines] = useState<Record<string, Bookmark[]>>({})
  const [level, setLevel] = useState<number | null>(null)
  const [frame, setFrame] = useState<Share>(WHOLE)
  const [each, setEach] = useState<'same' | 'own'>('same')
  const [unit, setUnit] = useState<Unit>('mm')
  const [lookAt, setLookAt] = useState(0)
  const [reading, setReading] = useState(false)
  const [running, setRunning] = useState<{ label: string; part?: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [broken, setBroken] = useState<string[]>([])
  /** Files of a kind this job cannot use. */
  const [foreign, setForeign] = useState<string[]>([])
  /** Boxes with page numbers that cannot be read. What was typed before them must not be saved by mistake. */
  const [badRanges, setBadRanges] = useState<ReadonlySet<string>>(new Set<string>())
  const markBad = useCallback((id: string, bad: boolean) => {
    setBadRanges((now) => {
      if (now.has(id) === bad) return now
      const next = new Set(now)
      if (bad) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])
  const [result, setResult] = useState<Result | null>(null)
  const job = useRef<AbortController | null>(null)
  const lastPress = useRef<string | null>(null)

  const sources = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])
  const live = useMemo(() => sheets.filter((sheet) => sources.has(sheet.source)), [sheets, sources])
  const thumbs = useThumbs(items)
  useUnsavedWork(items.length > 1 || (edited && items.length) ? live : null)
  const addresses = useRef(new Set<string>())
  useEffect(() => {
    const made = addresses.current
    return () => {
      job.current?.abort()
      for (const url of made) URL.revokeObjectURL(url)
    }
  }, [])
  useWarmEngine(warmPdfEngines)

  // What was made no longer fits once anything changes.
  useEffect(() => {
    job.current?.abort()
    job.current = null
    setRunning(null)
    setResult(null)
    setError(null)
  }, [mode, items, sheets, flipped, byFile, paper, kind, parts, every, limit, level, frame, each])

  const pictures = items.filter((item) => item.kind === 'picture')
  const pdfs = useMemo(() => items.filter((item) => item.kind === 'pdf'), [items])
  const used = mode === 'merge' ? items : pdfs
  const only = used.length === 1 ? used[0] : null

  const ticked = useMemo(
    () => new Set(live.filter(({ id }) => ALL_AT_FIRST[mode] !== flipped[mode].has(id)).map(({ id }) => id)),
    [live, flipped, mode],
  )
  const pagesOf = useCallback(
    (source: Source) => {
      const own = live.filter((sheet) => sheet.source === source.id)
      // Page numbers say where to cut, so the pages stand in their own order there.
      return mode === 'split' ? own.sort((a, b) => a.page - b.page) : own
    },
    [live, mode],
  )

  const tick = (list: readonly Sheet[], on: (sheet: Sheet) => boolean) =>
    setFlipped((now) => {
      const next = new Set(now[mode])
      for (const sheet of list) {
        if (on(sheet) === ALL_AT_FIRST[mode]) next.delete(sheet.id)
        else next.add(sheet.id)
      }
      return { ...now, [mode]: next }
    })

  /** The ticked pages of a file, written out in the order they stand in. */
  const rangeOf = (source: Source) =>
    writeRange(
      pagesOf(source)
        .filter(({ id }) => ticked.has(id))
        .map(({ page }) => page),
    )
  const typeRange = (list: readonly Source[], text: string) => {
    const most = Math.max(...list.map(({ sizes }) => sizes.length))
    const pages = text.trim() ? readRange(text, most) : []
    const chosen = new Set(pages)
    const own = new Set(list.map(({ id }) => id))
    tick(
      live.filter((sheet) => own.has(sheet.source)),
      ({ page }) => chosen.has(page),
    )
    if (mode === 'extract' || mode === 'merge') {
      setSheets((now) => {
        const next = list.reduce((all, { id }) => orderPages(all, id, pages), now)
        return next.some((sheet, i) => sheet !== now[i]) ? next : now
      })
    }
  }

  const add = async (files: File[]) => {
    const wanted = files.filter((file) => isPdf(file) || (mode === 'merge' && isPicture(file)))
    setBroken([])
    setForeign([])
    setError(null)
    if (!wanted.length) {
      setError(
        mode === 'merge'
          ? L('Choose PDF files, or photos such as JPG and PNG.', 'PDF फ़ाइलें चुनें, या JPG और PNG जैसी फ़ोटो।')
          : files.some(isPicture)
            ? L(
                'This works on PDF files. Photos can be added under Merge.',
                'यह PDF फ़ाइलों पर काम करता है। फ़ोटो “जोड़ें” में डाली जा सकती हैं।',
              )
            : L('That is not a PDF. Choose a .pdf file.', 'यह PDF नहीं है। .pdf फ़ाइल चुनें।'),
      )
      return
    }
    setReading(true)
    const bad: string[] = []
    let missing: string | null = null
    const looked = await Promise.all(
      wanted.map(async (given): Promise<Source | null> => {
        try {
          if (!isPdf(given)) {
            const { lookAtPicture } = await import('../../lib/picturePage')
            const { size, thumb } = await lookAtPicture(given)
            const url = URL.createObjectURL(thumb)
            addresses.current.add(url)
            return {
              id: crypto.randomUUID(),
              file: given,
              bytes: new Uint8Array(),
              kind: 'picture',
              sizes: [size],
              thumb: url,
            }
          }
          const opened = (await gate.open([given], { add: true }))?.[0]
          if (!opened) return null
          const [{ loadPdf }, { placeOfPage }] = await Promise.all([
            import('../../lib/pdfLoad'),
            import('../../lib/pdfPagePlace'),
          ])
          const { doc } = await loadPdf(opened.bytes)
          const sizes = doc.getPages().map((page) => {
            const { width, height } = placeOfPage(page)
            return { w: width, h: height }
          })
          if (!sizes.length) throw new Error('No pages.')
          return { id: crypto.randomUUID(), file: opened.file, bytes: opened.bytes, kind: 'pdf', sizes }
        } catch (err) {
          console.warn(`Could not read ${given.name}`, err)
          if (isLoadFailure(err)) missing = err.message
          else bad.push(given.name)
          return null
        }
      }),
    )
    const next = looked.filter((item) => item !== null)
    setReading(false)
    setItems((now) => [...now, ...next])
    setSheets((now) => [...now, ...next.flatMap(sheetsFor)])
    // After the effect that clears old messages.
    window.setTimeout(() => {
      setBroken(bad)
      setForeign(files.filter((file) => !wanted.includes(file)).map(({ name }) => name))
      if (missing) setError(missing)
    })
  }
  useHandoff((payload) => {
    if (payload.files?.length) void add(payload.files)
  })

  const remove = (item: Source) => {
    takeOut(
      items,
      setItems,
      items.filter(({ id }) => id !== item.id),
      { name: item.file.name },
    )
  }

  /** Files in another order, and their pages with them. */
  const moveFile = (index: number, by: number) => {
    const to = index + by
    if (to < 0 || to >= items.length) return
    const next = [...items]
    ;[next[index], next[to]] = [next[to], next[index]]
    const gone = sheets.filter((sheet) => !sources.has(sheet.source))
    if (isMixed(live)) {
      const before = { items, sheets }
      push({
        label: L('Pages sorted by file again', 'पेज फिर से फ़ाइल के हिसाब से लगे'),
        undo: () => {
          setItems(before.items)
          setSheets(before.sheets)
        },
      })
    }
    setItems(next)
    setSheets([...groupBy(live, next), ...gone])
  }

  const turn = (ids: ReadonlySet<string>, by: number) => {
    setEdited(true)
    setSheets((now) => turnSheets(now, ids, by))
  }
  const carry = (id: string, before: string | null, group: readonly Sheet[]) => {
    setEdited(true)
    // At the end of its own file, which is not the end of all files.
    const last = group[group.length - 1]
    setSheets((now) => {
      if (before !== null || !last || last.id === id) return moveBefore(now, id, before)
      const after = now[now.findIndex((sheet) => sheet.id === last.id) + 1]
      return moveBefore(now, id, after?.id === id ? null : (after?.id ?? null))
    })
  }

  const press = (group: readonly Sheet[]) => (id: string, shift: boolean) => {
    if (mode === 'split') {
      const sheet = group.find((entry) => entry.id === id)
      if (!sheet) return
      setParts((now) => ({
        ...now,
        [sheet.source]: toggleCut(now[sheet.source] ?? [group.map(({ page }) => page)], sheet.page),
      }))
      return
    }
    const on = !ticked.has(id)
    const [a, b] = [lastPress.current, id].map((key) => group.findIndex((sheet) => sheet.id === key))
    lastPress.current = id
    const run = shift && a >= 0 ? group.slice(Math.min(a, b), Math.max(a, b) + 1) : [group[b]]
    tick(run, () => on)
  }

  // --- Split ---
  useEffect(() => {
    if (mode !== 'split' || kind !== 'bookmarks') return undefined
    const unread = pdfs.filter(({ id }) => !outlines[id])
    if (!unread.length) return undefined
    let gone = false
    void (async () => {
      const { readBookmarks } = await import('../../lib/pdfOutline')
      const found = await Promise.all(
        unread.map(async ({ id, bytes }) => {
          const list = await readBookmarks(bytes).then(
            (outline) => outline.list,
            () => [],
          )
          return [id, list] as const
        }),
      )
      if (!gone) setOutlines((now) => ({ ...now, ...Object.fromEntries(found) }))
    })()
    return () => {
      gone = true
    }
  }, [mode, kind, pdfs, outlines])

  const everyCount = Number(plainDigits(every))
  const everyFine = Number.isInteger(everyCount) && everyCount >= 1
  const limitBytes = parseByteLimit(plainDigits(limit).replace(',', '.'))
  const read = pdfs.every(({ id }) => outlines[id])
  const depth = read ? Math.max(0, ...pdfs.map(({ id }) => outlineDepth(outlines[id]))) : null
  const usedLevel = level ?? Math.max(1, ...pdfs.map(({ id }) => usefulLevel(outlines[id] ?? [])))
  const plans = useMemo((): Plan[] => {
    if (mode !== 'split') return []
    return pdfs.map((source) => {
      const own = live.filter((sheet) => sheet.source === source.id).sort((a, b) => a.page - b.page)
      const all = own.map(({ page }) => page)
      const cut = (): Plan['pieces'] => {
        if (kind === 'size') return null
        if (kind === 'ranges') return (parts[source.id] ?? [all]).map((pages) => ({ pages }))
        if (kind === 'every') return everyFine ? chunk(all, everyCount).map((pages) => ({ pages })) : []
        if (kind === 'bookmarks') {
          const chapters = chaptersOf(outlines[source.id] ?? [], usedLevel)
          return chapters.length ? chapterParts(chapters, all.length) : []
        }
        return all.map((page) => ({ pages: [page] }))
      }
      return { source, sheets: own, pieces: cut() }
    })
  }, [mode, pdfs, live, kind, parts, everyFine, everyCount, outlines, usedLevel])
  const names = useMemo(() => {
    const taken = new Set<string>()
    return plans.flatMap((plan) => pieceNames(plan, taken))
  }, [plans])
  const cuts = useMemo(() => {
    const found = new Map<string, Cut>()
    if (kind === 'each' || kind === 'size') return found
    for (const { sheets: own, pieces } of plans) {
      for (const { id, page } of own) {
        const part = (pieces ?? []).findIndex(({ pages }) => pages.includes(page))
        found.set(id, { part, start: part >= 0 && pieces![part].pages[0] === page })
      }
    }
    return found
  }, [plans, kind])
  const cutsAnything = plans.some(
    ({ source, pieces }) => pieces && (pieces.length > 1 || (pieces[0]?.pages.length ?? 0) < source.sizes.length),
  )

  // --- Crop ---
  const cropList = useMemo(
    () =>
      mode === 'crop' ? live.filter(({ id, source }) => ticked.has(id) && sources.get(source)?.kind === 'pdf') : [],
    [mode, live, ticked, sources],
  )
  const at = Math.min(lookAt, Math.max(0, cropList.length - 1))
  const onShow = cropList[at]
  const frameOf = (sheet: Sheet): Share => (each === 'own' ? (sheet.crop ?? WHOLE) : frame)
  const putFrame = (next: Share) => {
    setEdited(true)
    if (each === 'same') setFrame(next)
    else if (onShow) setSheets((now) => now.map((sheet) => (sheet.id === onShow.id ? { ...sheet, crop: next } : sheet)))
  }
  const sizesDiffer = cropList.some((sheet) => {
    const [mine, shown] = [sheet, onShow].map((entry) => shownSize(sources.get(entry.source)!, entry))
    return Math.abs(mine.w - shown.w) > 2 || Math.abs(mine.h - shown.h) > 2
  })
  const cropsAnything = cropList.some((sheet) => !isWholeFrame(frameOf(sheet)))

  const start = () => {
    job.current?.abort()
    const control = new AbortController()
    job.current = control
    return control
  }

  /** Finds the print on each ticked page and puts the frame around it. */
  const trim = async () => {
    const control = start()
    const { signal } = control
    const label = L('Looking for empty margins', 'खाली हाशिये ढूँढे जा रहे हैं')
    const areas = new Map<string, Share>()
    setError(null)
    for (const [i, sheet] of cropList.entries()) {
      if (signal.aborted) return
      setRunning({ label, part: i / cropList.length })
      try {
        const doc = await thumbs.open(sheet.source)
        const { width, height } = (await doc.getPage(sheet.page + 1)).getViewport({ scale: 1 })
        const { canvas } = await renderPageCanvas(doc, sheet.page + 1, (500 / Math.max(width, height)) * 72)
        const pixels = canvas
          .getContext('2d', { willReadFrequently: true })
          ?.getImageData(0, 0, canvas.width, canvas.height)
        const area = pixels && printedArea(pixels)
        if (area) areas.set(sheet.id, turnShare(area, sheet.turn))
      } catch (err) {
        console.warn('Could not look at a page', err)
      }
    }
    if (signal.aborted) return
    setRunning(null)
    if (!areas.size) {
      setError(L('These pages look empty, so nothing was trimmed.', 'ये पेज खाली दिखते हैं, इसलिए कुछ नहीं काटा गया।'))
      return
    }
    setEdited(true)
    if (each === 'same') setFrame(around([...areas.values()]) ?? WHOLE)
    else setSheets((now) => now.map((sheet) => (areas.has(sheet.id) ? { ...sheet, crop: areas.get(sheet.id) } : sheet)))
  }

  // --- Making the files ---
  const pageCount = (n: number) => L(`${n} ${n === 1 ? 'page' : 'pages'}`, `${n} पेज`)
  const fileCount = (n: number) => L(`${n} ${n === 1 ? 'file' : 'files'}`, `${n} ${n === 1 ? 'फ़ाइल' : 'फ़ाइलें'}`)
  /** Without the frames that belong to cropping. */
  const plain = (sheet: Sheet): Sheet => ({ ...sheet, crop: undefined })

  const orders = (): Order[] => {
    const all = pdfs.map((source) => ({ source, sheets: pagesOf(source) }))
    const some = all.filter((order) => order.sheets.some(({ id }) => ticked.has(id)))
    if (mode === 'extract')
      return some.map((order) => ({ ...order, sheets: order.sheets.filter(({ id }) => ticked.has(id)).map(plain) }))
    if (mode === 'delete')
      return some.map((order) => ({ ...order, sheets: order.sheets.filter(({ id }) => !ticked.has(id)).map(plain) }))
    if (mode === 'crop')
      return some
        .filter((order) => order.sheets.some((sheet) => ticked.has(sheet.id) && !isWholeFrame(frameOf(sheet))))
        .map((order) => ({
          ...order,
          sheets: order.sheets.map((sheet) =>
            ticked.has(sheet.id) ? { ...sheet, crop: frameOf(sheet) } : plain(sheet),
          ),
        }))
    return all
      .filter((order) => order.sheets.some((sheet) => sheet.turn))
      .map((o) => ({ ...o, sheets: o.sheets.map(plain) }))
  }

  const make = (tools: Tools): Promise<Made> => {
    if (mode === 'merge')
      return mergeSheets(live.filter(({ id }) => ticked.has(id)).map(plain), items, { headings: byFile, paper }, tools)
    if (mode === 'split')
      return splitSheets(
        plans.filter(({ pieces }) => !pieces || pieces.length),
        limitBytes ?? null,
        tools,
      )
    const suffix = { extract: '', delete: 'pages-removed', rotate: 'rotated', crop: 'cropped' }[mode]
    const zip = { extract: 'extracted-pages', delete: 'pages-removed', rotate: 'rotated-pdfs', crop: 'cropped-pdfs' }[
      mode
    ]
    return writeEach(
      orders(),
      ({ source, sheets: own }) =>
        mode === 'extract'
          ? partName(
              baseOf(source.file),
              own.map(({ page }) => page),
              source.sizes.length,
            )
          : `${baseOf(source.file)}-${suffix}`,
      `${zip}.zip`,
      tools,
    )
  }

  const lineFor = ({ files, pages }: Made): string => {
    const n = files.length
    const ready = L('Ready to save.', 'सहेजने के लिए तैयार।')
    if (mode === 'merge') {
      const from = new Set(live.filter(({ id }) => ticked.has(id)).map(({ source }) => source)).size
      return `${L(`Joined ${pageCount(pages)} from ${fileCount(from)}.`, `${fileCount(from)} के ${pageCount(pages)} जुड़ गए।`)} ${ready}`
    }
    if (mode === 'split') return `${L(`Split into ${fileCount(n)}.`, `${fileCount(n)} बन गईं।`)} ${ready}`
    const inFiles = n > 1 ? L(` in ${fileCount(n)}`, `, ${fileCount(n)}`) : ''
    if (mode === 'extract')
      return `${L(`Took out ${pageCount(pages)}${inFiles}.`, `${pageCount(pages)} निकाले गए${inFiles}।`)} ${ready}`
    if (mode === 'delete')
      return `${L(`Pages removed, ${pageCount(pages)} left${inFiles}.`, `पेज हटा दिए गए, ${pageCount(pages)} बचे${inFiles}।`)} ${ready}`
    if (mode === 'rotate') return `${L(`Pages turned${inFiles}.`, `पेज घुमा दिए गए${inFiles}।`)} ${ready}`
    return `${L(`Pages cropped${inFiles}.`, `पेज काट दिए गए${inFiles}।`)} ${ready}`
  }

  const save = async ({ files, zipName }: Made) => {
    if (files.length === 1) return downloadNamed(files[0], files[0].name)
    const entries = await Promise.all(
      files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })),
    )
    return downloadNamed(new Blob([zipStore(entries) as BlobPart], { type: 'application/zip' }), zipName)
  }

  const run = async () => {
    const control = start()
    const { signal } = control
    const label = L('Working on the PDF', 'PDF पर काम चल रहा है')
    setError(null)
    setBroken([])
    setForeign([])
    setResult(null)
    setRunning({ label })
    await new Promise((resolve) => setTimeout(resolve, 20))
    try {
      const made = await make({
        signal,
        progress: (done, total) => {
          if (!signal.aborted) setRunning({ label, part: total ? done / total : undefined })
        },
      })
      if (signal.aborted) return
      setRunning(null)
      const failed = made.troubles.find(({ err }) => isLoadFailure(err))
      if (failed) setError((failed.err as Error).message)
      else setBroken(made.troubles.map(({ name }) => name))
      if (!made.files.length) return
      setResult({ ...made, line: lineFor(made) })
      await save(made)
    } catch (err) {
      if (signal.aborted) return
      setRunning(null)
      setError(
        err instanceof Error ? err.message : L('That did not work on this PDF.', 'इस PDF पर यह काम नहीं हो सका।'),
      )
    }
  }

  // --- What stands in the way, said where the button is ---
  const nothingLeft =
    mode === 'delete' ? pdfs.filter((source) => pagesOf(source).every(({ id }) => ticked.has(id))) : []
  const blocked = ((): string | null => {
    if (!used.length) return ''
    if (badRanges.size) return L('Correct the page numbers first.', 'पहले पेज नंबर ठीक करें।')
    if (mode === 'merge') {
      if (!ticked.size) return L('Tick at least one page.', 'कम से कम एक पेज पर निशान लगाएँ।')
      if (items.length === 1 && !edited && ticked.size === live.length)
        return L(
          'Add another PDF or a photo to join it with this one.',
          'इसके साथ जोड़ने के लिए एक और PDF या फ़ोटो डालें।',
        )
      return null
    }
    if (mode === 'split') {
      if (kind === 'size') return limitBytes && pdfs.some(({ file }) => file.size > limitBytes) ? null : ''
      if (kind === 'ranges' && !cutsAnything) return L('Tap a page to cut before it.', 'जहाँ काटना है उस पेज को छुएँ।')
      if (kind === 'every' && everyFine && !cutsAnything)
        return L(
          'That is all the pages in one file. Choose a smaller number.',
          'इतने में सारे पेज एक ही फ़ाइल में आ जाते हैं। छोटी संख्या चुनें।',
        )
      return names.length && cutsAnything ? null : ''
    }
    if (nothingLeft.length)
      return L(
        `“${nothingLeft[0].file.name}” would have no pages left. Keep at least one.`,
        `“${nothingLeft[0].file.name}” में कोई पेज नहीं बचेगा। कम से कम एक रहने दें।`,
      )
    if (mode === 'rotate')
      return live.some((sheet) => sheet.turn)
        ? null
        : L('Choose which way to turn the ticked pages.', 'चुनें कि निशान वाले पेज किस ओर घूमें।')
    if (!pdfs.some((source) => pagesOf(source).some(({ id }) => ticked.has(id))))
      return mode === 'delete'
        ? L('Tick the pages you want to delete.', 'जो पेज हटाने हैं उन पर निशान लगाएँ।')
        : L('Tick the pages you want.', 'जो पेज चाहिए उन पर निशान लगाएँ।')
    if (mode === 'crop' && !cropsAnything)
      return L('Pull the frame, or trim the empty margins.', 'फ़्रेम खींचें, या खाली हाशिये काटें।')
    return null
  })()

  const tickedPdf = live.filter(({ id, source }) => ticked.has(id) && sources.get(source)?.kind === 'pdf').length
  const goLabel = {
    merge:
      items.length > 1
        ? L(`Merge ${pageCount(ticked.size)}`, `${pageCount(ticked.size)} जोड़ें`)
        : L('Save the PDF', 'PDF सेव करें'),
    extract: tickedPdf
      ? L(`Extract ${pageCount(tickedPdf)}`, `${pageCount(tickedPdf)} निकालें`)
      : L('Extract pages', 'पेज निकालें'),
    split:
      names.length > 1
        ? L(`Split into ${fileCount(names.length)}`, `${fileCount(names.length)} बनाएँ`)
        : L('Split', 'बाँटें'),
    delete: tickedPdf
      ? L(`Delete ${pageCount(tickedPdf)}`, `${pageCount(tickedPdf)} हटाएँ`)
      : L('Delete pages', 'पेज हटाएँ'),
    rotate: L('Save the turned PDF', 'घुमाई हुई PDF सेव करें'),
    crop: L(`Crop ${pageCount(tickedPdf)}`, `${pageCount(tickedPdf)} काटें`),
  }[mode]

  const caution = result ? carryCaution(result.notes, language) : null
  const action = used.length ? (
    running ? (
      <JobProgress
        label={running.label}
        value={running.part}
        onStop={() => {
          job.current?.abort()
          setRunning(null)
        }}
      />
    ) : (
      <>
        {blocked ? <p className="hint">{blocked}</p> : null}
        <StatusText>{result?.line}</StatusText>
        <ErrorText>{error}</ErrorText>
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={blocked !== null}
          onClick={() => void run()}
        >
          {goLabel}
        </button>
      </>
    )
  ) : null

  const rangeLabel = {
    merge: L('Pages', 'पेज'),
    extract: L('Pages to keep', 'कौन से पेज रखने हैं'),
    split: L('Pages of each file', 'हर फ़ाइल के पेज'),
    delete: L('Pages to delete', 'कौन से पेज हटाने हैं'),
    rotate: L('Pages to turn', 'कौन से पेज घुमाने हैं'),
    crop: L('Pages to crop', 'कौन से पेज काटने हैं'),
  }[mode]

  const partsText = (source: Source) => writeParts(parts[source.id] ?? [source.sizes.map((_, page) => page)])
  const typeParts = (source: Source, text: string) => {
    const next = readParts(text, source.sizes.length)
    if (!next.length) throw new Error(L('Write at least one page.', 'कम से कम एक पेज लिखें।'))
    setParts((now) => ({ ...now, [source.id]: next }))
  }

  const tickBar = (group: readonly Sheet[]) => {
    const on = group.filter(({ id }) => ticked.has(id)).length
    return (
      <div className="pgs-tickbar">
        <span className="hint">{L(`${on} of ${group.length} ticked`, `${group.length} में से ${on} पर निशान`)}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => tick(group, () => true)}>
          {L('All', 'सभी')}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => tick(group, () => false)}>
          {L('None', 'कोई नहीं')}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => tick(group, ({ id }) => !ticked.has(id))}>
          {L('Swap', 'उलट दें')}
        </button>
      </div>
    )
  }

  const removeButton = (item: Source) => (
    <button
      type="button"
      className="icon-btn icon-btn-sm"
      aria-label={L(`Remove ${item.file.name}`, `${item.file.name} हटाएँ`)}
      onClick={() => remove(item)}
    >
      <X size={16} aria-hidden="true" />
    </button>
  )
  const given = useMemo(
    () => items.filter((item) => mode === 'merge' || item.kind === 'pdf').map(({ file }) => file),
    [items, mode],
  )
  const badges = useMemo(() => (items.length > 1 ? new Map(items.map(({ id }, i) => [id, i + 1])) : undefined), [items])
  const shared = pdfs.length > 1 && pdfs.every((source) => rangeOf(source) === rangeOf(pdfs[0]))

  return (
    <ToolLayout
      title={L('PDF merge & split', 'PDF जोड़ें और बाँटें')}
      lede={L(
        'Join PDFs and photos, take pages out, turn or crop them, or split a file into several. Tick and drag the pages themselves.',
        'PDF और फ़ोटो जोड़ें, पेज निकालें, घुमाएँ, काटें, या एक फ़ाइल को कई में बाँटें। पेज पर ही निशान लगाएँ और उन्हें खींचें।',
      )}
    >
      <Segmented
        label={L('What do you want to do?', 'आप क्या करना चाहते हैं?')}
        className="pgs-modes"
        value={mode}
        onChange={(next) => {
          setMode(next)
          setBroken([])
          setForeign([])
          lastPress.current = null
        }}
        options={[
          { value: 'merge', label: L('Merge', 'जोड़ें') },
          { value: 'extract', label: L('Extract', 'पेज निकालें') },
          { value: 'split', label: L('Split', 'बाँटें') },
          { value: 'delete', label: L('Delete pages', 'पेज हटाएँ') },
          { value: 'rotate', label: L('Rotate', 'घुमाएँ') },
          { value: 'crop', label: L('Crop', 'काटें') },
        ]}
      />
      <DropZone
        accept={mode === 'merge' ? 'application/pdf,.pdf,image/*,.heic,.heif,.avif' : 'application/pdf,.pdf'}
        multiple
        compact={used.length > 0}
        sample={mode === 'merge' ? 'pdf-pair' : 'pdf'}
        label={
          used.length
            ? L('Add more files', 'और फ़ाइलें डालें')
            : mode === 'merge'
              ? L('Drop your PDFs here', 'अपनी PDF यहाँ डालें')
              : L('Drop a PDF here', 'PDF यहाँ डालें')
        }
        hint={
          mode === 'merge'
            ? L('PDF, JPG and PNG. You can change the order later.', 'PDF, JPG और PNG। क्रम बाद में बदल सकते हैं।')
            : L('One, or several at once.', 'एक, या एक साथ कई।')
        }
        buttonLabel={mode === 'merge' ? L('Choose files', 'फ़ाइलें चुनें') : L('Choose PDF', 'PDF चुनें')}
        onFiles={(files) => void add(files)}
      />
      <PdfGate gate={gate} />
      <StatusText busy={reading && !gate.waiting.length && L('Reading the files…', 'फ़ाइलें पढ़ी जा रही हैं…')} />
      {broken.length ? (
        <ErrorText as="div">
          <span>
            {L(
              `Left out, because ${broken.length === 1 ? 'it' : 'they'} could not be read: ${broken.map((name) => `“${name}”`).join(', ')}. ${broken.length === 1 ? 'The file' : 'The files'} may be damaged.`,
              `${broken.length === 1 ? 'छोड़ दी गई' : 'छोड़ दी गईं'}, क्योंकि पढ़ी नहीं जा ${broken.length === 1 ? 'सकी' : 'सकीं'}: ${broken.map((name) => `“${name}”`).join(', ')}। शायद फ़ाइल ख़राब है।`,
            )}{' '}
            {broken.some((name) => /\.pdf$/i.test(name)) ? (
              <Link to="/repair-pdf">{L('Try to repair it', 'इसे ठीक करके देखें')}</Link>
            ) : null}
          </span>
        </ErrorText>
      ) : null}
      {foreign.length ? (
        <ErrorText>
          {`${
            mode === 'merge'
              ? L(
                  'Left out, because only PDFs and photos can be joined',
                  'छोड़ दिया, क्योंकि सिर्फ़ PDF और फ़ोटो जुड़ सकती हैं',
                )
              : L('Left out, because only PDFs work here', 'छोड़ दिया, क्योंकि यहाँ सिर्फ़ PDF चलती है')
          }: ${foreign.map((name) => `“${name}”`).join(', ')}${L('.', '।')}`}
        </ErrorText>
      ) : null}

      {used.length ? (
        <div className="pgs-layout">
          {mode === 'merge' ? (
            <section className="panel pgs-files" aria-label={L('Files', 'फ़ाइलें')}>
              <ol className="pgs-list">
                {items.map((item, index) => (
                  <li key={item.id} className="pgs-item pgs-row">
                    <span className="pgs-index">{index + 1}</span>
                    <span className="pgs-name" title={item.file.name}>
                      {item.file.name}
                    </span>
                    <span className="pgs-meta">
                      {item.kind === 'picture' ? L('Photo', 'फ़ोटो') : pageCount(item.sizes.length)}
                    </span>
                    {item.sizes.length > 1 ? (
                      <RangeField
                        label={L(`Pages of ${item.file.name}`, `${item.file.name} के पेज`)}
                        hideLabel
                        value={rangeOf(item)}
                        placeholder={L('Pages', 'पेज')}
                        onText={(text) => typeRange([item], text)}
                        onBad={markBad}
                      />
                    ) : null}
                    <span className="pgs-actions">
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        aria-label={L(`Move ${item.file.name} up`, `${item.file.name} को ऊपर ले जाएँ`)}
                        disabled={index === 0}
                        onClick={() => moveFile(index, -1)}
                      >
                        <ArrowUp size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        aria-label={L(`Move ${item.file.name} down`, `${item.file.name} को नीचे ले जाएँ`)}
                        disabled={index === items.length - 1}
                        onClick={() => moveFile(index, 1)}
                      >
                        <ArrowDown size={16} aria-hidden="true" />
                      </button>
                      {removeButton(item)}
                    </span>
                  </li>
                ))}
              </ol>
              {items.length > 1 ? (
                <p className="hint">
                  {L(
                    `${items.length} files, ${pageCount(live.length)} in all`,
                    `${items.length} फ़ाइलें, कुल ${pageCount(live.length)}`,
                  )}
                </p>
              ) : null}
            </section>
          ) : null}

          <aside className="panel pgs-side">
            {mode === 'merge' ? (
              <>
                <p className="hint">
                  {L(
                    'Pages are joined in the order shown. Untick what you do not need, and drag pages to move them, also into another file.',
                    'पेज दिखाए गए क्रम में जुड़ते हैं। जो नहीं चाहिए उसका निशान हटाएँ। पेज को खींचकर कहीं भी ले जाएँ, दूसरी फ़ाइल में भी।',
                  )}
                </p>
                <label className="row pgs-byfile">
                  <input type="checkbox" checked={byFile} onChange={(event) => setByFile(event.target.checked)} />
                  {L('Add a bookmark for each file', 'हर फ़ाइल के लिए एक बुकमार्क जोड़ें')}
                </label>
                {pictures.length ? (
                  <div className="doc-seg">
                    <Segmented
                      label={L('Page size for photos', 'फ़ोटो के पेज का आकार')}
                      value={paper}
                      onChange={setPaper}
                      options={[
                        { value: 'match', label: L('Like the PDF', 'PDF जैसा') },
                        { value: 'a4', label: 'A4' },
                        { value: 'own', label: L('Photo only', 'सिर्फ़ फ़ोटो') },
                      ]}
                    />
                  </div>
                ) : null}
              </>
            ) : null}

            {mode === 'split' ? (
              <SplitSettings
                kind={kind}
                onKind={setKind}
                range={
                  only ? { value: partsText(only), onText: (text) => typeParts(only, text), onBad: markBad } : undefined
                }
                every={every}
                onEvery={setEvery}
                everyFine={everyFine}
                limit={limit}
                onLimit={setLimit}
                limitFine={!!limitBytes}
                overLimit={pdfs.some(({ file }) => !!limitBytes && file.size > limitBytes)}
                depth={depth}
                level={usedLevel}
                onLevel={setLevel}
                names={cutsAnything || kind === 'each' ? names : []}
              />
            ) : null}

            {mode === 'rotate' ? (
              <div className="field">
                <span id="pgs-turn">{L('Turn the ticked pages', 'निशान वाले पेज घुमाएँ')}</span>
                <div className="pgs-turns" role="group" aria-labelledby="pgs-turn">
                  <button type="button" className="btn" disabled={!tickedPdf} onClick={() => turn(ticked, -1)}>
                    <RotateCcw size={16} aria-hidden="true" /> {L('Left', 'बाएँ')}
                  </button>
                  <button type="button" className="btn" disabled={!tickedPdf} onClick={() => turn(ticked, 1)}>
                    <RotateCw size={16} aria-hidden="true" /> {L('Right', 'दाएँ')}
                  </button>
                  <button type="button" className="btn" disabled={!tickedPdf} onClick={() => turn(ticked, 2)}>
                    {L('Upside down', 'उल्टा')}
                  </button>
                </div>
              </div>
            ) : null}

            {mode === 'crop' ? (
              <>
                <Segmented
                  label={L('Frame', 'फ़्रेम')}
                  block
                  value={each}
                  onChange={(next) => {
                    // The frame already pulled is where each page starts from.
                    if (next === 'own')
                      setSheets((now) =>
                        now.map((sheet) => (ticked.has(sheet.id) && !sheet.crop ? { ...sheet, crop: frame } : sheet)),
                      )
                    setEach(next)
                  }}
                  options={[
                    { value: 'same', label: L('Same on all pages', 'सब पेज पर एक') },
                    { value: 'own', label: L('Each page its own', 'हर पेज का अलग') },
                  ]}
                />
                <div className="pgs-turns">
                  <button
                    type="button"
                    className="btn"
                    disabled={!cropList.length || !!running}
                    onClick={() => void trim()}
                  >
                    {L('Trim empty margins', 'खाली हाशिये काटें')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!cropsAnything}
                    onClick={() => {
                      setFrame(WHOLE)
                      setSheets((now) => now.map((sheet) => (sheet.crop ? plain(sheet) : sheet)))
                    }}
                  >
                    {L('Whole page again', 'फिर पूरा पेज')}
                  </button>
                </div>
                {onShow ? (
                  <>
                    <div className="pgs-unit">
                      <span className="field-label">{L('Cut from each side', 'हर ओर से कितना कटे')}</span>
                      <Segmented
                        label={L('Unit', 'इकाई')}
                        hideLabel
                        value={unit}
                        onChange={setUnit}
                        options={[
                          { value: 'mm', label: L('mm', 'मिमी') },
                          { value: 'in', label: L('inch', 'इंच') },
                        ]}
                      />
                    </div>
                    <CropNumbers
                      size={shownSize(sources.get(onShow.source)!, onShow)}
                      frame={frameOf(onShow)}
                      unit={unit}
                      onFrame={putFrame}
                    />
                    {each === 'same' && sizesDiffer ? (
                      <p className="hint">
                        {L(
                          'The pages differ in size. These numbers are for the page shown, and the others lose the same share.',
                          'पेज अलग-अलग आकार के हैं। ये संख्याएँ दिखाए गए पेज की हैं, बाकी पेज उसी अनुपात में कटेंगे।',
                        )}
                      </p>
                    ) : null}
                  </>
                ) : null}
                <p className="hint">
                  {L(
                    'The part outside is hidden, not deleted. To remove private text, black it out in the ',
                    'बाहर का हिस्सा छिपता है, मिटता नहीं। निजी टेक्स्ट मिटाने के लिए उसे यहाँ काला करें: ',
                  )}
                  <Link to="/pdf">{L('PDF editor', 'PDF संपादक')}</Link>
                  {L('.', '।')}
                </p>
              </>
            ) : null}

            {mode !== 'merge' && mode !== 'split' ? (
              <RangeField
                label={only ? rangeLabel : L(`${rangeLabel}, in every file`, `${rangeLabel} (हर फ़ाइल में)`)}
                value={only ? rangeOf(only) : shared ? rangeOf(pdfs[0]) : ''}
                placeholder={
                  only || shared
                    ? '1-3, 5'
                    : pdfs.every((source) => pagesOf(source).every(({ id }) => ticked.has(id)))
                      ? L('All pages', 'सभी पेज')
                      : L('Different in each file', 'हर फ़ाइल में अलग')
                }
                hint={L('Tick them below, or type them, such as 1-3, 5.', 'नीचे निशान लगाएँ, या लिखें, जैसे 1-3, 5।')}
                onText={(text) => typeRange(pdfs, text)}
                onBad={markBad}
              />
            ) : null}

            <SaveBar panel>{action}</SaveBar>
            {result?.over.length ? (
              <p className="banner warn" role="status">
                {L(
                  `Larger than ${limit}, because one page alone is that big: ${result.over.join(', ')}. `,
                  `${limit} से बड़ी, क्योंकि एक ही पेज इतना बड़ा है: ${result.over.join(', ')}। `,
                )}
                <Link to="/compress-pdf">{L('Compress it', 'इसे छोटी करें')}</Link>
              </p>
            ) : null}
            {caution ? (
              <p className="banner warn" role="status">
                {caution}
              </p>
            ) : null}
            {result ? (
              <div className="pgs-made">
                {result.files.length > 1 ? (
                  <ul className="pgs-made-list" tabIndex={0} aria-label={L('New files', 'नई फ़ाइलें')}>
                    {result.files.map((file) => (
                      <li key={file.name}>
                        <button
                          type="button"
                          className="pgs-link"
                          onClick={() => void downloadNamed(file, file.name)}
                          aria-label={L(`Save ${file.name}`, `${file.name} सेव करें`)}
                        >
                          {file.name}
                        </button>
                        <span className="pgs-meta">{formatBytes(file.size)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <button type="button" className="btn" onClick={() => void save(result)}>
                  {result.files.length > 1
                    ? L('Save all as ZIP again', 'सब ZIP में फिर सेव करें')
                    : L('Save again', 'फिर से सेव करें')}
                </button>
              </div>
            ) : null}
            {result ? <SendTo from="pages" files={result.files} /> : null}
          </aside>

          <section className="panel pgs-pages" aria-label={L('Pages', 'पेज')}>
            {mode === 'crop' && onShow ? (
              <CropFrame
                sheets={cropList}
                sources={sources}
                thumbs={thumbs}
                at={at}
                onAt={setLookAt}
                frame={frameOf(onShow)}
                onFrame={putFrame}
              />
            ) : null}
            {mode === 'merge' ? (
              <>
                {tickBar(live)}
                <PageGrid
                  label={L('All pages in order', 'सभी पेज क्रम से')}
                  sheets={live}
                  sources={sources}
                  thumbs={thumbs}
                  ticked={ticked}
                  press="tick"
                  dim
                  badges={badges}
                  onPress={press(live)}
                  onTurn={(id) => turn(new Set([id]), 1)}
                  onMove={(id, before) => carry(id, before, live)}
                />
              </>
            ) : (
              pdfs.map((source) => {
                const group = pagesOf(source)
                return (
                  <div key={source.id} className="pgs-group">
                    <div className="pgs-group-head">
                      <h2>
                        <span title={source.file.name}>{source.file.name}</span>
                        <small>{pageCount(source.sizes.length)}</small>
                      </h2>
                      {removeButton(source)}
                    </div>
                    {pdfs.length > 1 && mode === 'split' && kind === 'ranges' ? (
                      <RangeField
                        label={L(
                          `Pages of each new file, from ${source.file.name}`,
                          `${source.file.name} से बनी हर फ़ाइल के पेज`,
                        )}
                        value={partsText(source)}
                        placeholder="1-3, 4-6"
                        onText={(text) => typeParts(source, text)}
                        onBad={markBad}
                      />
                    ) : null}
                    {pdfs.length > 1 && mode !== 'split' ? (
                      <RangeField
                        label={rangeLabel}
                        value={rangeOf(source)}
                        placeholder="1-3, 5"
                        onText={(text) => typeRange([source], text)}
                        onBad={markBad}
                      />
                    ) : null}
                    {mode === 'split' ? null : tickBar(group)}
                    <PageGrid
                      label={L(`Pages of ${source.file.name}`, `${source.file.name} के पेज`)}
                      sheets={group}
                      sources={sources}
                      thumbs={thumbs}
                      ticked={ticked}
                      crossed={mode === 'delete'}
                      press={mode === 'split' ? (kind === 'ranges' ? 'cut' : 'none') : 'tick'}
                      cuts={mode === 'split' ? cuts : undefined}
                      frameOf={
                        mode === 'crop'
                          ? (sheet) => (ticked.has(sheet.id) && !isWholeFrame(frameOf(sheet)) ? frameOf(sheet) : null)
                          : undefined
                      }
                      onPress={press(group)}
                      onTurn={(id) => turn(new Set([id]), 1)}
                      onMove={mode === 'split' ? undefined : (id, before) => carry(id, before, group)}
                    />
                  </div>
                )
              })
            )}
            {mode !== 'merge' && pictures.length ? (
              <p className="hint">
                {L(
                  `${pictures.length} ${pictures.length === 1 ? 'photo is' : 'photos are'} only used under Merge.`,
                  `${pictures.length} फ़ोटो सिर्फ़ “जोड़ें” में काम आती हैं।`,
                )}
              </p>
            ) : null}
          </section>
          <SaveBar>{action}</SaveBar>
          {result ? null : (
            <div className="pgs-after">
              <SendTo from="pages" share={false} files={given} />
            </div>
          )}
        </div>
      ) : (
        <>
          <ErrorText>{error}</ErrorText>
          {mode !== 'merge' && pictures.length ? (
            <p className="hint">
              {L(
                'Photos are only used under Merge. Add a PDF.',
                'फ़ोटो सिर्फ़ “जोड़ें” में काम आती हैं। एक PDF डालें।',
              )}
            </p>
          ) : null}
        </>
      )}
    </ToolLayout>
  )
}
