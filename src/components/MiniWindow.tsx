import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PictureInPicture2 } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { canOpenMiniWindow, openMiniWindow } from '../lib/miniWindow'
import { ErrorText } from './ErrorText'
import './miniWindow.css'

type Props = {
  title: string
  width?: number
  height?: number
  children: ReactNode
}

/**
 * Lets part of a tool float above other programs. In browsers without such
 * windows it draws the children and nothing else.
 *
 * The children live in one box that is moved between the two windows, so what
 * was typed and a running clock carry on.
 */
export function MiniWindow({ title, width = 360, height = 480, children }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [box] = useState(() => (canOpenMiniWindow() ? document.createElement('div') : null))
  const home = useRef<HTMLDivElement | null>(null)
  const mini = useRef<Window | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const [away, setAway] = useState(false)
  const [failed, setFailed] = useState(false)

  // A ref runs before the children are finished, so a field with autoFocus is already on the page.
  const place = useCallback(
    (slot: HTMLDivElement | null) => {
      home.current = slot
      // Moving it when it is already here would take the keyboard away from it.
      if (slot && box && box.parentNode !== slot) slot.append(box)
    },
    [box],
  )
  useEffect(() => () => mini.current?.close(), [])

  const open = useCallback(async () => {
    setFailed(false)
    try {
      const next = await openMiniWindow(title, { width, height })
      if (!box || !home.current) return next.close()
      mini.current = next
      next.document.body.append(box)
      setAway(true)
      next.addEventListener('pagehide', () => {
        mini.current = null
        home.current?.append(box)
        setAway(false)
        opener.current?.focus({ preventScroll: true })
      })
    } catch {
      setFailed(true)
    }
  }, [box, height, title, width])

  if (!box) return <>{children}</>

  return (
    <div className="mini-window-slot">
      <button
        ref={opener}
        type="button"
        className="btn-ghost"
        onClick={() => (away ? mini.current?.close() : void open())}
      >
        <PictureInPicture2 size={16} aria-hidden="true" />
        {away ? L('Bring it back here', 'यहाँ वापस लाएँ') : L('Open in a small window', 'छोटी विंडो में खोलें')}
      </button>
      <ErrorText>
        {failed ? L('The browser did not open the small window.', 'ब्राउज़र ने छोटी विंडो नहीं खोली।') : null}
      </ErrorText>
      {away ? (
        <div className="panel mini-window-away" role="status">
          <p>
            {L(
              `${title} is in the small window, above your other programs.`,
              `${title} छोटी विंडो में है, बाकी प्रोग्रामों के ऊपर।`,
            )}
          </p>
        </div>
      ) : null}
      <div ref={place} hidden={away} />
      {createPortal(children, box)}
    </div>
  )
}
