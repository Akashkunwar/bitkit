import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { useViewportFit } from './useViewportFit'
import './dialog.css'

type Props = {
  title: string
  onClose: () => void
  children: ReactNode
  /** Extra class on the panel, for its width. */
  className?: string
}

/**
 * A small window over the page. The browser's own dialog keeps the keyboard
 * inside it, closes on Escape and hides the page behind from screen readers.
 * Draw it only while it is open. `data-autofocus` marks what should have the
 * keyboard first; without it that is the Close button.
 */
export function Dialog({ title, onClose, children, className }: Props) {
  const { language } = useI18n()
  const titleId = useId()
  const box = useRef<HTMLDialogElement>(null)
  useViewportFit(box, true)

  useEffect(() => {
    const dialog = box.current
    if (!dialog) return undefined
    const before = document.activeElement
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      dialog.close()
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog
      ref={box}
      className="app-dialog no-print"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // Some browsers close it themselves on a second Escape.
      onClose={() => {
        if (!box.current?.open) onClose()
      }}
      // Single-letter shortcuts belong to the page behind.
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={className ? `sheet app-dialog-panel ${className}` : 'sheet app-dialog-panel'}>
        <div className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="icon-btn btn-ghost"
            aria-label={language === 'hi' ? 'बंद करें' : 'Close'}
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
