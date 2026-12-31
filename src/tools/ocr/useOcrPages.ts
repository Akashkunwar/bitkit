import { useEffect, useMemo, useRef, useState } from 'react'
import { grantEngineConsent } from '../../lib/cdnConsent'
import { plainDigits } from '../../lib/digits'
import { useI18n } from '../../lib/i18n'
import { isLoadFailure } from '../../lib/loadFailure'
import { closeOcr, OcrError, type OcrLayout, type OcrStep } from '../../lib/ocr'
import { ocrAsks, type OcrLanguage } from '../../lib/ocrLanguages'
import { PageDrawer, readSourcePage, type OcrPage, type OcrSource } from '../../lib/ocrPages'
import { acceptsFile } from '../../lib/pageDrop'
import { destroyPdfJs, openPdf } from '../../lib/pdfJs'
import { parsePageRange } from '../../lib/pdfPages'
import { useUndo } from '../../lib/undo'
import { usePdfGate } from '../../lib/usePdfGate'
import { useRemoval } from '../../lib/useRemoval'

export type OcrSettings = {
  language: OcrLanguage
  /** English stands between the words of the language. */
  english: boolean
  layout: OcrLayout
  autoTurn: boolean
  straighten: boolean
  again: boolean
}

export type Slot = { key: string; source: OcrSource; index: number }

type Kept = OcrPage & {
  /** The settings it was read with. */
  how: string
  edited: boolean
}

export type OcrNow = { at: number; of: number; key: string; step: OcrStep | null; part: number }

export const languagesOf = ({ language, english }: OcrSettings): OcrLanguage[] =>
  language !== 'eng' && english ? [language, 'eng'] : [language]

const isPdfFile = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

let numbers = 0

/** The files, their pages, and the reading of them one after another. */
export function useOcrPages(settings: OcrSettings) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [sources, setSources] = useState<OcrSource[]>([])
  const [ranges, setRanges] = useState<Record<number, string>>({})
  const [pages, setPages] = useState<Record<string, Kept>>({})
  const [byHand, setByHand] = useState<Record<string, number>>({})
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [now, setNow] = useState<OcrNow | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const gate = usePdfGate()
  const takeOut = useRemoval()
  const { push } = useUndo()
  const run = useRef<AbortController | null>(null)
  const drawer = useRef<PageDrawer>(null)
  drawer.current ??= new PageDrawer()

  // A reading still going on when the visitor leaves has nowhere to put its words.
  useEffect(
    () => () => {
      run.current?.abort()
      drawer.current?.close()
      closeOcr()
    },
    [],
  )

  const how = JSON.stringify([languagesOf(settings), settings.layout, settings.autoTurn, settings.straighten])

  const badRanges = new Set<number>()
  const slots = useMemo(
    () =>
      sources.flatMap((source): Slot[] =>
        (rangeOf(ranges[source.id], source.pages) ?? []).map((index) => ({
          key: `${source.id}:${index}`,
          source,
          index,
        })),
      ),
    [sources, ranges],
  )
  for (const source of sources) if (!rangeOf(ranges[source.id], source.pages)) badRanges.add(source.id)

  const add = async (files: File[]) => {
    setError(null)
    const known = files.filter((file) => isPdfFile(file) || acceptsFile('image/*', file))
    if (!known.length) {
      if (files.length) setError(L('Choose a picture or a PDF.', 'कोई तस्वीर या PDF चुनें।'))
      return
    }
    // PDFs take longer to open. The numbers keep all files in the order they were chosen.
    const places = known.map((file) => ({ id: (numbers += 1), file }))
    const put = (fresh: OcrSource[]) => setSources((list) => [...list, ...fresh].sort((a, b) => a.id - b.id))
    const pdfs = known.filter(isPdfFile)
    const pictures = places.filter(({ file }) => !isPdfFile(file))
    if (pictures.length) put(pictures.map((place) => ({ ...place, pdf: null, pages: 1 })))
    if (!pdfs.length) return
    const opened = await gate.open(pdfs, { add: true })
    if (!opened?.length) return
    setOpening(true)
    const broken: string[] = []
    const left = places.filter(({ file }) => isPdfFile(file))
    try {
      for (const { file, bytes } of opened) {
        // One that was locked comes back as a new file with the old name.
        const at = left.findIndex((place) => place.file === file || place.file.name === file.name)
        const [{ id }] = left.splice(Math.max(0, at), 1)
        try {
          const doc = await openPdf(bytes.slice())
          const count = doc.numPages
          await destroyPdfJs(doc)
          put([{ id, file, pdf: bytes, pages: count }])
        } catch (err) {
          if (isLoadFailure(err)) return setError((err as Error).message)
          broken.push(`“${file.name}”`)
        }
      }
      if (broken.length)
        setError(
          L(
            `Could not be opened: ${broken.join(', ')}. The file may be damaged. Repair PDF can often mend it.`,
            `खोली नहीं जा सकी: ${broken.join(', ')}। शायद फ़ाइल ख़राब है। PDF ठीक करने वाला टूल अक्सर इसे सुधार देता है।`,
          ),
        )
    } finally {
      setOpening(false)
    }
  }

  const explain = (err: unknown): string => {
    const code = err instanceof OcrError ? err.code : isLoadFailure(err) ? 'reload' : 'picture'
    if (code === 'download')
      return L(
        'The reading engine did not download. Check your connection and try again.',
        'पढ़ने वाला इंजन डाउनलोड नहीं हुआ। इंटरनेट देखकर दोबारा कोशिश करें।',
      )
    if (code === 'reload')
      return L(
        'A part of the reading engine did not load. Check your connection, reload the page and try again.',
        'पढ़ने वाले इंजन का एक हिस्सा लोड नहीं हुआ। इंटरनेट देखें, पेज रीलोड करें और फिर कोशिश करें।',
      )
    if (code === 'engine')
      return L('The reading engine could not start. Try again.', 'पढ़ने वाला इंजन शुरू नहीं हो सका। दोबारा कोशिश करें।')
    return L(
      'This page could not be read. If it is a picture, save it as a JPG or PNG and add it again.',
      'यह पेज पढ़ा नहीं जा सका। अगर यह तस्वीर है, तो इसे JPG या PNG में सेव करके दोबारा जोड़ें।',
    )
  }

  const stop = () => {
    run.current?.abort()
    run.current = null
    setNow(null)
  }

  const read = async (wanted: Slot[]) => {
    if (!wanted.length || run.current) return
    for (const id of ocrAsks(languagesOf(settings)).ids) grantEngineConsent(id)
    const control = new AbortController()
    run.current = control
    const { signal } = control
    setError(null)
    const before = pages
    if (wanted.some(({ key }) => before[key]?.edited))
      push({
        label: L('Read again, without your corrections', 'दोबारा पढ़ा गया, आपके सुधार हट गए'),
        undo: () => {
          stop()
          setPages((all) => ({ ...all, ...pick(before, wanted) }))
        },
      })
    for (const [n, { key, source, index }] of wanted.entries()) {
      const place = { at: n + 1, of: wanted.length, key }
      setNow({ ...place, step: null, part: n / wanted.length })
      let furthest = 0
      try {
        const page = await readSourcePage(drawer.current!, source, index, {
          languages: languagesOf(settings),
          layout: settings.layout,
          autoTurn: settings.autoTurn,
          straighten: settings.straighten,
          again: settings.again || pages[key]?.replace,
          byHand: byHand[key],
          signal,
          onStep: (step) => {
            if (signal.aborted) return
            // A page may take several looks. The bar does not go back for them.
            if (step.step === 'reading') furthest = Math.max(furthest, step.percent / 100)
            setNow({ ...place, step, part: (n + furthest) / wanted.length })
          },
        })
        if (signal.aborted) return
        setPages((all) => ({ ...all, [key]: { ...page, how, edited: false } }))
        setProblems((all) => without(all, key))
      } catch (err) {
        if (signal.aborted) return
        const message = explain(err)
        // Without the engine no other page will work either.
        if ((err instanceof OcrError && err.code !== 'picture') || isLoadFailure(err)) {
          setError(message)
          break
        }
        console.warn('Could not read the page', err)
        setProblems((all) => ({ ...all, [key]: message }))
      }
    }
    if (run.current === control) stop()
  }

  const turn = (slot: Slot) => {
    const { key } = slot
    const shown = byHand[key] ?? pages[key]?.turn ?? 0
    setByHand((all) => ({ ...all, [key]: (shown + 1) % 4 }))
  }

  const edit = (key: string, text: string) =>
    setPages((all) => (all[key] ? { ...all, [key]: { ...all[key], text, edited: true } } : all))

  const remove = (id: number) => {
    const source = sources.find((item) => item.id === id)
    if (!source) return
    if (now && slots.some((slot) => slot.source.id === id)) stop()
    takeOut(
      sources,
      setSources,
      sources.filter((item) => item.id !== id),
      { name: source.file.name },
    )
  }

  const setRange = (id: number, value: string) => setRanges((all) => ({ ...all, [id]: value }))

  /** Turned by hand since it was read. */
  const turned = ({ key }: Slot) => byHand[key] !== undefined && pages[key] && byHand[key] !== pages[key].turn
  const stale = (slot: Slot) => {
    const page = pages[slot.key]
    if (!page) return true
    return page.own ? settings.again : page.how !== how || !!turned(slot)
  }

  return {
    sources,
    ranges,
    badRanges,
    slots,
    pages,
    byHand,
    problems,
    now,
    error,
    opening,
    gate,
    add,
    read,
    stop,
    turn,
    edit,
    remove,
    setRange,
    /** What pressing the button would read: pages not read yet, or read in another way. */
    waiting: slots.filter(stale),
  }
}

export type OcrPages = ReturnType<typeof useOcrPages>

/** Places of the pages, counted from 0. All of them for an empty box, null for one that makes no sense. */
function rangeOf(typed: string | undefined, count: number): number[] | null {
  const wanted = plainDigits(typed ?? '').trim()
  if (!wanted) return Array.from({ length: count }, (_, i) => i)
  try {
    return [...new Set(parsePageRange(wanted, count))]
  } catch {
    return null
  }
}

function pick<T>(all: Record<string, T>, slots: Slot[]): Record<string, T> {
  return Object.fromEntries(slots.flatMap(({ key }) => (all[key] ? [[key, all[key]]] : [])))
}

function without<T>(all: Record<string, T>, key: string): Record<string, T> {
  if (!(key in all)) return all
  const { [key]: _gone, ...rest } = all
  return rest
}
