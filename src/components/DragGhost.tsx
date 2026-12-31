import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Drag } from '../lib/useCardDrag'
import './cardDrag.css'

/** What follows the finger or the mouse while an item is dragged with `useCardDrag`. */
export function DragGhost({ drag, children }: { drag: Drag | null; children: ReactNode }) {
  if (!drag) return null
  return createPortal(
    <div
      className="drag-ghost"
      aria-hidden="true"
      style={{ width: drag.width, transform: `translate(${drag.x}px, ${drag.y}px)` }}
    >
      {children}
    </div>,
    document.body,
  )
}
