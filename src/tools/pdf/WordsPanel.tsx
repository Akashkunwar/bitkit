import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import type { PageState } from '../../lib/pdfEdit'
import { readPageText } from '../../lib/pdfGlyphs'
import { replaceOnPage, wordPattern, type TextEdit } from '../../lib/pdfTextEdit'
import { useI18n } from '../../lib/i18n'
import type { Say } from './types'

type Props = {
  doc: PDFDocumentProxy
  pages: PageState[]
  /** New changes by page id. */
  onReplace: (edits: Map<string, TextEdit[]>) => void
}

/** Find and replace for the words that came with the file. */
export function WordsPanel({ doc, pages, onReplace }: Props) {
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  const [find, setFind] = useState('')
  const [replacement, setReplacement] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [wholeWords, setWholeWords] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useRef(0)
  useEffect(
    () => () => {
      run.current += 1
    },
    [],
  )

  const replaceAll = async () => {
    const pattern = wordPattern(find, { matchCase, wholeWords })
    if (!pattern) {
      setError(L('Type the words to look for.', 'जो शब्द ढूँढने हैं, उन्हें लिखें।'))
      return
    }
    const mine = ++run.current
    setError(null)
    setDone(null)
    const edits = new Map<string, TextEdit[]>()
    let count = 0
    let left = 0
    try {
      for (const [i, page] of pages.entries()) {
        setProgress(i)
        const text = await readPageText(doc, await doc.getPage(page.sourceIndex + 1))
        if (mine !== run.current) return
        const made = replaceOnPage(text.units, page.edits, pattern, replacement.replace(/\s*\n\s*/g, ' '))
        if (made.count) edits.set(page.id, made.edits)
        count += made.count
        left += made.left
      }
      if (edits.size) onReplace(edits)
      const missed = left
        ? L(
            ` ${left} could not be changed, because the file keeps that text in a way that cannot be changed here.`,
            ` ${left} नहीं बदले जा सके, क्योंकि वह टेक्स्ट फ़ाइल में इस तरह रखा है कि यहाँ नहीं बदला जा सकता।`,
          )
        : ''
      setDone(
        (count
          ? L(
              `Replaced ${count} on ${edits.size} page${edits.size === 1 ? '' : 's'}.`,
              `${edits.size} पेज पर ${count} जगह बदला गया।`,
            )
          : left
            ? L('Nothing was replaced.', 'कुछ नहीं बदला गया।')
            : L(
                'Not found. Words that change style halfway, or go on to the next line, cannot be found here.',
                'नहीं मिला। जो शब्द बीच में स्टाइल बदलते हैं या अगली लाइन में जाते हैं, वे यहाँ नहीं मिलते।',
              )) + missed,
      )
    } catch {
      if (mine === run.current)
        setError(L('The words in this file could not be read.', 'इस फ़ाइल के शब्द नहीं पढ़े जा सके।'))
    } finally {
      if (mine === run.current) setProgress(null)
    }
  }

  return (
    <form
      className="pdf-find"
      onSubmit={(event) => {
        event.preventDefault()
        void replaceAll()
      }}
    >
      <p className="hint">
        {L(
          'Press a line on the page to change it. Each line stands alone: words do not move on to the next one.',
          'बदलने के लिए पेज पर किसी लाइन को दबाएँ। हर लाइन अलग है: शब्द अपने आप अगली लाइन में नहीं जाते।',
        )}
      </p>
      <label className="field">
        <span>{L('Find', 'ढूँढें')}</span>
        <input
          className="text-input"
          value={find}
          autoComplete="off"
          onChange={(event) => setFind(event.target.value)}
        />
      </label>
      <label className="field">
        <span>{L('Replace with', 'इससे बदलें')}</span>
        <input
          className="text-input"
          value={replacement}
          autoComplete="off"
          onChange={(event) => setReplacement(event.target.value)}
        />
      </label>
      <label className="pdf-check">
        <input type="checkbox" checked={matchCase} onChange={(event) => setMatchCase(event.target.checked)} />
        <span>{L('Same capital letters', 'बड़े-छोटे अक्षर वही हों')}</span>
      </label>
      <label className="pdf-check">
        <input type="checkbox" checked={wholeWords} onChange={(event) => setWholeWords(event.target.checked)} />
        <span>{L('Whole words only', 'सिर्फ़ पूरे शब्द')}</span>
      </label>
      <button type="submit" className="btn" disabled={progress !== null}>
        {L('Replace all', 'सब बदलें')}
      </button>
      {progress !== null ? (
        <JobProgress
          label={L(
            `Reading page ${progress + 1} of ${pages.length}`,
            `${pages.length} में से पेज ${progress + 1} पढ़ा जा रहा है`,
          )}
          value={progress / pages.length}
          onStop={() => {
            run.current += 1
            setProgress(null)
          }}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      <div role="status">{done ? <p className="hint">{done}</p> : null}</div>
    </form>
  )
}
