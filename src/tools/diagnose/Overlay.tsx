import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { leaveFullDisplay } from './display'

type Props = {
  label: string
  className?: string
  style?: CSSProperties
  onClose: () => void
  onKey?: (event: KeyboardEvent) => void
  nodeRef?: RefObject<HTMLDivElement | null>
  children: ReactNode
}

/** Covers the whole window until it is closed. Takes the focus, keeps it, and gives it back. */
export function Overlay({ label, className, style, onClose, onKey, nodeRef, children }: Props) {
  const own = useRef<HTMLDivElement>(null)
  const ref = nodeRef ?? own
  const handlers = useRef({ onClose, onKey })
  useEffect(() => {
    handlers.current = { onClose, onKey }
  })

  useEffect(() => {
    const node = ref.current
    const before = document.activeElement
    node?.focus()
    const listen = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        handlers.current.onClose()
        return
      }
      if (event.key === 'Tab') {
        const stops = [...(node?.querySelectorAll<HTMLElement>('button, [tabindex="0"]') ?? [])]
        const first = stops[0]
        const last = stops[stops.length - 1]
        const at = document.activeElement
        if (!first) event.preventDefault()
        else if (event.shiftKey ? at === first || at === node : at === last) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
        return
      }
      handlers.current.onKey?.(event)
    }
    // Capture, so the site's own shortcuts stay quiet while this is open.
    window.addEventListener('keydown', listen, true)
    const root = document.documentElement
    const scroll = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', listen, true)
      root.style.overflow = scroll
      leaveFullDisplay()
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [ref])

  return createPortal(
    <div
      ref={ref}
      className={className ? `diag-overlay ${className}` : 'diag-overlay'}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      style={style}
      tabIndex={-1}
    >
      {children}
    </div>,
    document.body,
  )
}
