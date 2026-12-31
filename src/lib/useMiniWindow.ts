import { useCallback, useEffect, useRef, useState, type ReactNode, type ReactPortal } from 'react'
import { createPortal } from 'react-dom'
import { canOpenMiniWindow, openMiniWindow } from './miniWindow'

/**
 * A small window with contents of its own, for a tool whose page looks too
 * different to be moved over. `MiniWindow` moves a part of the page instead.
 */
export function useMiniWindow(title: string, width = 360, height = 240) {
  const mini = useRef<Window | null>(null)
  const alive = useRef(true)
  const [body, setBody] = useState<HTMLElement | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      mini.current?.close()
    }
  }, [])

  const toggle = useCallback(async () => {
    setFailed(false)
    if (mini.current) return mini.current.close()
    try {
      const next = await openMiniWindow(title, { width, height })
      if (!alive.current) return next.close()
      mini.current = next
      next.addEventListener('pagehide', () => {
        mini.current = null
        setBody(null)
      })
      setBody(next.document.body)
    } catch {
      setFailed(true)
    }
  }, [title, width, height])

  return {
    supported: canOpenMiniWindow(),
    open: body !== null,
    failed,
    toggle,
    draw: (children: ReactNode): ReactPortal | null => (body ? createPortal(children, body) : null),
  }
}
