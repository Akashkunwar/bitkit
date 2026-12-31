import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useViewportFit } from '../../../components/useViewportFit'
import { useI18n } from '../../../lib/i18n'
import { useKeyHold } from './input'

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * A dialog that works over a game: it opens inside the full-screen element
 * when there is one, holds focus, and keeps every key press to itself so
 * nothing on the board moves behind it.
 */
export function GameDialog({
  title,
  onClose,
  children,
  className,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
}) {
  const { language } = useI18n()
  const titleId = useId()
  const backdrop = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useViewportFit(backdrop, true)
  useKeyHold()

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      const root = box.current
      if (!root) return
      const inside = root.contains(document.activeElement)
      // Controls in the dialog get their own keys; the rest are dealt with here.
      if (inside && event.key !== 'Escape' && event.key !== 'Tab') return
      event.stopImmediatePropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        close.current()
      } else if (event.key === 'Tab') {
        const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
        if (!items.length) return
        const first = items[0]
        const last = items[items.length - 1]
        const at = document.activeElement
        if (!inside || (event.shiftKey ? at === first || at === root : at === last)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
      } else {
        event.preventDefault()
        root.focus({ preventScroll: true })
      }
    }
    // Games listen on the window. The document is the last stop before it.
    const stop = (event: KeyboardEvent) => event.stopPropagation()
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('keydown', stop)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('keydown', stop)
      before?.focus?.({ preventScroll: true })
    }
  }, [])

  const doc = document as Document & { webkitFullscreenElement?: Element | null }
  const host = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? document.body
  return createPortal(
    <div
      ref={backdrop}
      className="sheet-backdrop game-dialog-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={box}
        className={className ? `sheet game-dialog ${className}` : 'sheet game-dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={language === 'hi' ? 'बंद करें' : 'Close'}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="game-dialog-body">{children}</div>
      </div>
    </div>,
    host,
  )
}
