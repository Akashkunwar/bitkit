import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { hexToRgb, type Point } from '../../lib/pdfEdit'
import { useI18n } from '../../lib/i18n'
import { useTouch } from '../../lib/useMedia'

/** The box never starts closer to the right edge of the page than this, in pixels. */
export const TEXT_ROOM = 192

/** Light letters need something dark behind them while they are typed. */
function isLight(hex: string): boolean {
  const { red, green, blue } = hexToRgb(hex)
  return 0.299 * red + 0.587 * green + 0.114 * blue > 0.6
}

type Props = {
  /** Top left corner, in pixels on the page as shown. */
  at: Point
  /** Letter size in pixels. */
  size: number
  colour: string
  start: string
  label: string
  /** The least width, in pixels. */
  width?: number
  /** One line only, for words that are already on the page. */
  single?: boolean
  onDone: (text: string) => void
  onCancel: () => void
}

/**
 * Typing right on the page. Enter or leaving the box keeps the text, Escape
 * does not. Keyboards on phones have no Shift + Enter, so there Enter starts a
 * new line and a button finishes.
 */
export function TextBox({ at, size, colour, start, label, width, single, onDone, onCancel }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const lines = useTouch() && !single
  const [value, setValue] = useState(start)
  const box = useRef<HTMLTextAreaElement>(null)
  const closed = useRef(false)

  useEffect(() => {
    const field = box.current
    if (!field) return
    field.focus({ preventScroll: true })
    field.setSelectionRange(field.value.length, field.value.length)
  }, [])

  useLayoutEffect(() => {
    const field = box.current
    if (!field) return
    const wrap = field.parentElement
    const room = single || !wrap?.offsetParent ? Infinity : wrap.offsetParent.clientWidth - wrap.offsetLeft
    field.style.whiteSpace = 'pre'
    field.style.width = '0'
    const wide = Math.max(field.scrollWidth + 8, width ?? 0)
    field.style.width = `${Math.min(wide, room)}px`
    // A line that reaches the edge of the page goes on below, as it will on the page.
    if (wide > room) field.style.whiteSpace = 'pre-wrap'
    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight + 2}px`
  }, [value, size, width, single])

  const finish = (keep: boolean) => {
    if (closed.current) return
    closed.current = true
    if (keep) onDone(value)
    else onCancel()
  }

  return (
    <div
      className="pdf-text-wrap"
      // Near the right edge the box moves in, so it never leaves the page.
      style={{ left: `max(0px, min(${at.x}px, calc(100% - ${TEXT_ROOM}px)))`, top: at.y }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <textarea
        ref={box}
        rows={1}
        className="pdf-text-input"
        data-light={isLight(colour) || undefined}
        enterKeyHint={lines ? 'enter' : 'done'}
        style={{ fontSize: `max(${size}px, var(--pdf-text-smallest))`, color: colour }}
        value={value}
        dir="auto"
        spellCheck={false}
        autoComplete="off"
        placeholder={lines ? L('Type here', 'यहाँ लिखें') : L('Type, then Enter', 'लिखें, फिर Enter दबाएँ')}
        aria-label={label}
        onChange={(event) => setValue(single ? event.target.value.replace(/\s*\n\s*/g, ' ') : event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation()
          // While a word is being put together, as in Japanese, these keys belong to the keyboard. 229 is Safari's sign for it.
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === 'Enter' && (single || (!lines && !event.shiftKey))) {
            event.preventDefault()
            finish(true)
          }
          if (event.key === 'Escape') finish(false)
        }}
        onBlur={() => finish(true)}
      />
      {lines ? (
        <button
          type="button"
          className="btn btn-primary"
          // The box would lose the keyboard first, and close before the button is pressed.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => finish(true)}
        >
          {L('Done', 'हो गया')}
        </button>
      ) : null}
    </div>
  )
}
