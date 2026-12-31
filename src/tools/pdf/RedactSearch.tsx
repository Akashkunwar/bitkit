import { useEffect, useMemo, useRef, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { annotationId, hasRedaction, type PageState, type RedactAnnotation } from '../../lib/pdfEdit'
import { findOnPage, uncovered, type FindKind, type Match } from '../../lib/pdfFind'
import { readPageText } from '../../lib/pdfGlyphs'
import { useI18n } from '../../lib/i18n'
import type { PageSource, Say } from './types'

type Found = Match & { id: string; pageId: string; pageNumber: number }
/** `of` is how the pages were when they were searched. */
type Result = { of: PageState[]; found: Found[]; blank: number[]; unsure: number[] }

/** Whether the words are still where the search saw them. */
const sameLayout = (a: PageState[], b: PageState[]) =>
  a === b ||
  (a.length === b.length &&
    a.every(({ id, rotation, edits }, i) => id === b[i].id && rotation === b[i].rotation && edits === b[i].edits))

const blackBoxes = (page: PageState | undefined) => page?.annotations.filter((ann) => ann.kind === 'redact') ?? []

const KINDS: { id: Exclude<FindKind, 'words'>; label: (L: Say) => string }[] = [
  { id: 'email', label: (L) => L('Email addresses', 'ईमेल पते') },
  { id: 'phone', label: (L) => L('Phone numbers', 'फ़ोन नंबर') },
  { id: 'card', label: (L) => L('Card numbers', 'कार्ड नंबर') },
  { id: 'pan', label: (L) => L('PAN numbers', 'पैन नंबर') },
  { id: 'aadhaar', label: (L) => L('Aadhaar numbers', 'आधार नंबर') },
]
const LISTED = 300

type Props = {
  pages: PageState[]
  sourceOf: (page: PageState) => PageSource | null
  /** Changed words are still being written, so a search would look at the old ones. */
  waiting: boolean
  onMark: (boxes: Map<string, RedactAnnotation[]>) => void
  onShow: (pageId: string) => void
}

/** Finds words and private numbers in the whole file and puts a black box over each. */
export function RedactSearch({ pages, sourceOf, waiting, onMark, onShow }: Props) {
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  const [words, setWords] = useState('')
  const [whole, setWhole] = useState(false)
  const [kinds, setKinds] = useState<FindKind[]>([])
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [marked, setMarked] = useState<{ count: number; ids: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useRef(0)
  const answer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (result) answer.current?.scrollIntoView({ block: 'nearest' })
  }, [result])
  useEffect(
    () => () => {
      run.current += 1
    },
    [],
  )

  const search = async () => {
    const mine = ++run.current
    const wanted: FindKind[] = words.trim() ? ['words', ...kinds] : kinds
    if (!wanted.length) {
      setError(L('Type a word, or choose something to look for.', 'कोई शब्द लिखें, या चुनें कि क्या ढूँढना है।'))
      return
    }
    setError(null)
    setResult(null)
    setMarked(null)
    setOff(new Set())
    const found: Found[] = []
    const blank: number[] = []
    const unsure: number[] = []
    try {
      for (const [i, page] of pages.entries()) {
        setProgress({ done: i, of: pages.length })
        const source = sourceOf(page)
        if (!source) continue
        const view = await source.doc.getPage(source.index + 1)
        const text = await readPageText(source.doc, view)
        if (mine !== run.current) return
        const viewport = view.getViewport({ scale: 1, rotation: (view.rotate + page.rotation) % 360 })
        if (!text.units.length) blank.push(i + 1)
        else if (text.unread.length) unsure.push(i + 1)
        for (const match of findOnPage(text, viewport, { words, wholeWords: whole, kinds: wanted })) {
          found.push({ ...match, id: `${page.id}-${match.start}`, pageId: page.id, pageNumber: i + 1 })
        }
      }
      setResult({ of: pages, found, blank, unsure })
    } catch {
      if (mine === run.current) {
        setError(
          L(
            'The words in this file could not be read. Draw the boxes by hand.',
            'इस फ़ाइल के शब्द नहीं पढ़े जा सके। बॉक्स हाथ से बनाएँ।',
          ),
        )
      }
    } finally {
      if (mine === run.current) setProgress(null)
    }
  }

  // A page that was turned or rewritten since has its words somewhere else, and boxes would miss them.
  const stale = result !== null && !sameLayout(result.of, pages)
  const open = useMemo(() => {
    if (!result || stale) return []
    const black = new Map(pages.map((page) => [page.id, blackBoxes(page)]))
    return result.found.flatMap((match) => {
      const boxes = uncovered(match.boxes, black.get(match.pageId) ?? [])
      return boxes.length ? [{ ...match, boxes }] : []
    })
  }, [result, stale, pages])
  const chosen = open.filter((match) => !off.has(match.id))
  const mark = () => {
    const boxes = new Map<string, RedactAnnotation[]>()
    for (const match of chosen) {
      const list = boxes.get(match.pageId) ?? []
      for (const box of match.boxes) {
        list.push({ id: annotationId(), kind: 'redact', ...box, color: '#111111', opacity: 1 })
      }
      boxes.set(match.pageId, list)
    }
    onMark(boxes)
    setMarked({ count: chosen.length, ids: [...boxes.values()].flat().map(({ id }) => id) })
    setResult(null)
  }
  // After an undo it would no longer be true.
  const stillBlack = useMemo(() => {
    if (!marked) return false
    const there = new Set(pages.flatMap((page) => blackBoxes(page).map(({ id }) => id)))
    return marked.ids.every((id) => there.has(id))
  }, [marked, pages])

  const toggle = (id: string) => {
    const next = new Set(off)
    if (!next.delete(id)) next.add(id)
    setOff(next)
  }
  const kindName = (kind: FindKind) => KINDS.find(({ id }) => id === kind)?.label(L)

  return (
    <div className="pdf-find">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void search()
        }}
      >
        <label className="field">
          <span>{L('Find words to black out', 'काला करने के लिए शब्द ढूँढें')}</span>
          <input
            className="text-input"
            type="search"
            value={words}
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            placeholder={L('A name, or several with commas', 'नाम, या कॉमा लगाकर कई')}
            onChange={(event) => setWords(event.target.value)}
          />
        </label>
        <label className="pdf-check">
          <input type="checkbox" checked={whole} onChange={(event) => setWhole(event.target.checked)} />
          <span>{L('Whole words only', 'सिर्फ़ पूरे शब्द')}</span>
        </label>
        <fieldset className="pdf-kinds">
          <legend className="field-label">{L('And also', 'और साथ में')}</legend>
          {KINDS.map(({ id, label }) => (
            <label key={id} className="pdf-check">
              <input
                type="checkbox"
                checked={kinds.includes(id)}
                onChange={() => setKinds(kinds.includes(id) ? kinds.filter((kind) => kind !== id) : [...kinds, id])}
              />
              <span>{label(L)}</span>
            </label>
          ))}
        </fieldset>
        <button type="submit" className="btn" disabled={waiting || progress !== null}>
          {L('Find', 'ढूँढें')}
        </button>
      </form>
      <ErrorText>{error}</ErrorText>
      {progress ? (
        <JobProgress
          label={L(
            `Reading page ${progress.done + 1} of ${progress.of}`,
            `${progress.of} में से पेज ${progress.done + 1} पढ़ा जा रहा है`,
          )}
          value={progress.done / progress.of}
          onStop={() => {
            run.current += 1
            setProgress(null)
          }}
        />
      ) : null}
      <div role="status" ref={answer}>
        {stale ? (
          <p className="hint">
            {L(
              'The pages have changed since the search, so press Find again.',
              'ढूँढने के बाद पेज बदल गए हैं, इसलिए “ढूँढें” फिर से दबाएँ।',
            )}
          </p>
        ) : result ? (
          <p className="hint">
            {open.length
              ? L(
                  `Found ${open.length}. Untick what should stay.`,
                  `${open.length} मिले। जो रहने देना है, उस पर से निशान हटाएँ।`,
                )
              : L('Nothing found that is not blacked out already.', 'ऐसा कुछ नहीं मिला जो पहले से काला न हो।')}
          </p>
        ) : marked && stillBlack ? (
          <p className="status-ok">
            {L(
              `Blacked out ${marked.count}. Look through the pages before you download.`,
              `${marked.count} जगह काली की गई। डाउनलोड से पहले पेज एक बार देख लें।`,
            )}
          </p>
        ) : null}
        {!stale && result?.blank.length ? (
          <p className="hint">
            {L(
              `Page ${shortList(result.blank)} has no text to search, so it is probably a scan. Check it yourself.`,
              `पेज ${shortList(result.blank)} पर ढूँढने लायक टेक्स्ट नहीं है, शायद यह स्कैन है। उसे ख़ुद देख लें।`,
            )}
          </p>
        ) : null}
        {!stale && result?.unsure.length ? (
          <p className="hint">
            {L(
              `Page ${shortList(result.unsure)} has letters the file does not name, so a word there can be missed. Look through it yourself.`,
              `पेज ${shortList(result.unsure)} पर कुछ अक्षर हैं जिनकी पहचान फ़ाइल में नहीं है, इसलिए वहाँ कोई शब्द छूट सकता है। उसे ख़ुद देख लें।`,
            )}
          </p>
        ) : null}
      </div>
      {open.length ? (
        <>
          <ul className="pdf-matches">
            {open.slice(0, LISTED).map((match) => (
              <li key={match.id}>
                <label className="pdf-check">
                  <input type="checkbox" checked={!off.has(match.id)} onChange={() => toggle(match.id)} />
                  <span>
                    <bdi>{match.text}</bdi>
                    {match.kind === 'words' ? null : <small>{kindName(match.kind)}</small>}
                  </span>
                </label>
                <button type="button" className="btn-ghost" onClick={() => onShow(match.pageId)}>
                  {L(`Page ${match.pageNumber}`, `पेज ${match.pageNumber}`)}
                </button>
              </li>
            ))}
          </ul>
          {open.length > LISTED ? (
            <p className="hint">
              {L(
                `And ${open.length - LISTED} more, all of them ticked.`,
                `और ${open.length - LISTED}, सब पर निशान लगा है।`,
              )}
            </p>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={mark}>
            {L(`Black out ${chosen.length}`, `${chosen.length} को काला करें`)}
          </button>
        </>
      ) : null}
      {pages.some(hasRedaction) ? null : (
        <p className="hint">
          {L(
            'Words inside pictures cannot be found this way. Cover those by hand.',
            'तस्वीरों के अंदर के शब्द इस तरह नहीं मिलते। उन्हें हाथ से ढकें।',
          )}
        </p>
      )}
    </div>
  )
}

/** "3, 5, 6 and 12 more" without the words, for a scan of a hundred pages. */
function shortList(numbers: number[]): string {
  return numbers.length > 12 ? `${numbers.slice(0, 12).join(', ')} … (${numbers.length})` : numbers.join(', ')
}
