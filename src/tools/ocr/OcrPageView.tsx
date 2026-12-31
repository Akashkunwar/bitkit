import { ChevronLeft, ChevronRight, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { drawUpright, PageDrawer } from '../../lib/ocrPages'
import type { OcrPages, Slot } from './useOcrPages'

/** Below this the engine is guessing. */
const UNSURE = 60

type Props = {
  ocr: OcrPages
  shown: number
  onShow: (place: number) => void
  /** What a reading would have to download first, such as "6 MB". Empty when all of it is here. */
  download: string
  pageName: (slot: Slot) => string
}

/** One page beside its text, so that the two can be compared. */
export function OcrPageView({ ocr, shown, onShow, download, pageName }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { slots, pages, byHand, now } = ocr
  const slot = slots[Math.min(shown, slots.length - 1)]
  const { key } = slot
  const page = pages[key]
  const turn = byHand[key] ?? page?.turn ?? 0
  const current = !!page && turn === page.turn
  const tilt = current ? page.tilt : 0
  const unsure = page && current ? page.words.filter(({ confidence }) => confidence < UNSURE) : []
  const reading = now?.key === key
  const name = pageName(slot)

  const canvas = useRef<HTMLCanvasElement>(null)
  const drawer = useRef<PageDrawer>(null)
  drawer.current ??= new PageDrawer()
  const [trouble, setTrouble] = useState(false)
  useEffect(() => () => drawer.current?.close(), [])
  const { source, index } = slot
  useEffect(() => {
    let live = true
    setTrouble(false)
    drawUpright(drawer.current!, source, index, { turn, tilt }, 1400).then(
      (drawn) => {
        const target = canvas.current
        if (live && target) {
          target.width = drawn.width
          target.height = drawn.height
          target.getContext('2d')?.drawImage(drawn, 0, 0)
        }
        drawn.width = 0
      },
      () => live && setTrouble(true),
    )
    return () => {
      live = false
    }
  }, [source, index, turn, tilt])

  const count = unsure.length
  return (
    <section className="panel" aria-label={L('Pages', 'पेज')}>
      <div className="ocr-bar">
        {slots.length > 1 ? (
          <div className="ocr-nav">
            <button
              type="button"
              className="icon-btn"
              aria-label={L('Previous page', 'पिछला पेज')}
              disabled={shown <= 0}
              onClick={() => onShow(shown - 1)}
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <label className="field">
              <span className="visually-hidden">{L('Page', 'पेज')}</span>
              <select value={shown} onChange={(event) => onShow(Number(event.target.value))}>
                {slots.map((item, place) => (
                  <option key={item.key} value={place}>
                    {`${place + 1}/${slots.length} ${pageName(item)}`}
                    {pages[item.key]
                      ? ''
                      : ocr.problems[item.key]
                        ? L(' (failed)', ' (नहीं पढ़ा गया)')
                        : L(' (not read yet)', ' (अभी नहीं पढ़ा)')}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="icon-btn"
              aria-label={L('Next page', 'अगला पेज')}
              disabled={shown >= slots.length - 1}
              onClick={() => onShow(shown + 1)}
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <div className="row">
          {page?.own ? null : (
            <button type="button" className="btn" disabled={reading} onClick={() => ocr.turn(slot)}>
              <RotateCw size={16} aria-hidden="true" />
              {L('Turn page', 'पेज घुमाएँ')}
            </button>
          )}
          {page && !page.own ? (
            <button type="button" className="btn" disabled={!!now} onClick={() => void ocr.read([slot])}>
              {download
                ? L(`Download ${download} and read this page again`, `${download} डाउनलोड करें और यह पेज दोबारा पढ़ें`)
                : L('Read this page again', 'यह पेज दोबारा पढ़ें')}
            </button>
          ) : null}
        </div>
      </div>
      <div className="ocr-page">
        <div className="ocr-picture">
          <div className="ocr-sheet">
            <canvas ref={canvas} role="img" aria-label={L(`Picture of ${name}`, `${name} की तस्वीर`)} />
            {unsure.map(({ x, y, width, height }, i) => (
              <span
                key={i}
                className="ocr-unsure"
                style={{
                  left: `${(x / page.width) * 100}%`,
                  top: `${(y / page.height) * 100}%`,
                  width: `${(width / page.width) * 100}%`,
                  height: `${(height / page.height) * 100}%`,
                }}
              />
            ))}
          </div>
          {trouble ? <ErrorText>{L('This page could not be shown.', 'यह पेज दिखाया नहीं जा सका।')}</ErrorText> : null}
        </div>
        <div>
          <label className="field">
            <span>{L('Text on this page', 'इस पेज का टेक्स्ट')}</span>
            <textarea
              className="code-area ocr-area"
              rows={16}
              dir="auto"
              value={page?.text ?? ''}
              readOnly={!page || reading}
              placeholder={
                page
                  ? L('No text was found on this page.', 'इस पेज पर टेक्स्ट नहीं मिला।')
                  : L('The text appears here once the page is read.', 'पेज पढ़े जाने पर टेक्स्ट यहाँ दिखेगा।')
              }
              onChange={(event) => ocr.edit(key, event.target.value)}
            />
          </label>
          {page && !page.own && page.text ? (
            <p className="hint">
              {L(
                `The engine is ${Math.round(page.confidence)}% sure of this page.`,
                `इंजन को इस पेज पर ${Math.round(page.confidence)}% भरोसा है।`,
              )}{' '}
              {count
                ? count === 1
                  ? L(
                      'The word it doubts most is marked in the picture.',
                      'जिस शब्द पर शक है, वह तस्वीर में चिह्नित है।',
                    )
                  : L(
                      `The ${count} words it doubts are marked in the picture.`,
                      `जिन ${count} शब्दों पर शक है, वे तस्वीर में चिह्नित हैं।`,
                    )
                : ''}{' '}
              {L(
                'Anything you correct here is also corrected in the files you save.',
                'यहाँ जो भी सुधारेंगे, वह सेव की गई फ़ाइलों में भी सुधर जाएगा।',
              )}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  )
}
