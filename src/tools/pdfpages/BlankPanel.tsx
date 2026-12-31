import { useEffect, useRef, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { useI18n } from '../../lib/i18n'
import type { BlankKind, BlankSearch } from '../../lib/pdfBlank'
import { destroyPdfJs, openPdf } from '../../lib/pdfJs'
import { selectPages } from '../../lib/pdfPageTools'
import type { PanelProps } from './panel'

/** Finds the empty pages of a file, shows them, and takes out the ticked ones. */
export function BlankPanel({ main, busy, make }: PanelProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [found, setFound] = useState<BlankSearch | null>(null)
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set())
  const [at, setAt] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useRef<AbortController | null>(null)
  const shown = useRef<BlankSearch | null>(null)

  const show = (next: BlankSearch | null) => {
    for (const { thumb } of shown.current?.pages ?? []) URL.revokeObjectURL(thumb)
    shown.current = next
    setFound(next)
  }

  useEffect(
    () => () => {
      run.current?.abort()
      for (const { thumb } of shown.current?.pages ?? []) URL.revokeObjectURL(thumb)
      shown.current = null
    },
    [],
  )

  const look = async () => {
    if (!main) return
    run.current?.abort()
    const control = new AbortController()
    run.current = control
    setError(null)
    show(null)
    setAt({ done: 0, total: main.pages })
    let doc: Awaited<ReturnType<typeof openPdf>> | null = null
    try {
      const { findBlankPages } = await import('../../lib/pdfBlank')
      doc = await openPdf(main.bytes)
      const result = await findBlankPages(doc, {
        signal: control.signal,
        progress: (done, total) => setAt({ done, total }),
      })
      if (control.signal.aborted) return
      show(result)
      setTicked(new Set(result.pages.filter(({ kind, words }) => kind !== 'marks' && !words).map(({ index }) => index)))
    } catch (err) {
      if (!control.signal.aborted) setError(err instanceof Error ? err.message : String(err))
    } finally {
      await destroyPdfJs(doc)
      if (run.current === control) setAt(null)
    }
  }

  const flip = (index: number) => {
    const next = new Set(ticked)
    if (!next.delete(index)) next.add(index)
    setTicked(next)
  }

  const about: Record<BlankKind, string> = {
    clean: L('Empty', 'ख़ाली'),
    faint: L('Only faint stains', 'सिर्फ़ हल्के दाग'),
    marks: L('A few marks. Have a look.', 'कुछ निशान हैं। देख लें।'),
  }

  const pages = found?.pages ?? []
  const all = pages.length > 0 && ticked.size === pages.length
  const whole = main !== null && ticked.size >= main.pages

  return (
    <>
      <p className="hint">
        {L(
          'Finds the empty backs in a double-sided scan. You see them before anything is taken out.',
          'दोनों तरफ़ के स्कैन में ख़ाली पन्ने ढूँढता है। हटाने से पहले आप उन्हें देख सकते हैं।',
        )}
      </p>
      <div className="row ppt-actions">
        <button
          type="button"
          className={found ? 'btn' : 'btn btn-primary'}
          disabled={!main || busy || at !== null}
          onClick={() => void look()}
        >
          {found ? L('Look again', 'फिर से ढूँढें') : L('Find empty pages', 'ख़ाली पेज ढूँढें')}
        </button>
      </div>
      {at ? (
        <JobProgress
          label={L(
            `Looking at page ${at.done + 1} of ${at.total}`,
            `${at.total} में से पेज ${at.done + 1} देखा जा रहा है`,
          )}
          value={at.done / at.total}
          onStop={() => {
            run.current?.abort()
            setAt(null)
          }}
        />
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {found ? (
        <>
          <p role="status">
            {pages.length
              ? L(
                  `${pages.length === 1 ? '1 page looks' : `${pages.length} pages look`} empty or nearly empty. Ticked pages are taken out.`,
                  `${pages.length} पेज ख़ाली या लगभग ख़ाली लगते हैं। टिक किए पेज हटेंगे।`,
                )
              : L('No empty pages found.', 'कोई ख़ाली पेज नहीं मिला।')}
          </p>
          {found.unread.length ? (
            <p className="banner warn">
              {L(
                `Page ${found.unread.join(', ')} could not be drawn, so it stays in.`,
                `पेज ${found.unread.join(', ')} दिखाया नहीं जा सका, इसलिए वह रहेगा।`,
              )}
            </p>
          ) : null}
        </>
      ) : null}
      {pages.length ? (
        <>
          {pages.length > 1 ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setTicked(all ? new Set() : new Set(pages.map(({ index }) => index)))}
            >
              {all ? L('Untick all', 'सबसे टिक हटाएँ') : L('Tick all', 'सब पर टिक लगाएँ')}
            </button>
          ) : null}
          <ul className="ppt-blanks">
            {pages.map(({ index, kind, words, thumb }) => (
              <li key={index}>
                <label data-on={ticked.has(index)}>
                  <img src={thumb} alt="" />
                  <span className="ppt-blank-name">
                    <input type="checkbox" checked={ticked.has(index)} onChange={() => flip(index)} />
                    {L(`Page ${index + 1}`, `पेज ${index + 1}`)}
                  </span>
                  <span className="hint">{words ? L(`Says “${words}”`, `लिखा है “${words}”`) : about[kind]}</span>
                </label>
              </li>
            ))}
          </ul>
          {whole ? (
            <p className="hint" role="status">
              {L('That would take out every page. Keep at least one.', 'इससे सारे पेज हट जाएँगे। कम से कम एक रखें।')}
            </p>
          ) : null}
          <div className="row ppt-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!main || busy || !ticked.size || whole}
              onClick={() =>
                void make(async ({ bytes, pages: count }, base) => ({
                  bytes: await selectPages(
                    bytes,
                    Array.from({ length: count }, (_, i) => i).filter((i) => !ticked.has(i)),
                  ),
                  name: `${base}-no-blanks.pdf`,
                  told: L(
                    `Took out ${ticked.size === 1 ? '1 page' : `${ticked.size} pages`}, ${count - ticked.size} left.`,
                    `${ticked.size} पेज हटे, ${count - ticked.size} बचे।`,
                  ),
                }))
              }
            >
              {L(`Take out ${ticked.size === 1 ? '1 page' : `${ticked.size} pages`}`, `${ticked.size} पेज हटाएँ`)}
            </button>
          </div>
        </>
      ) : null}
    </>
  )
}
