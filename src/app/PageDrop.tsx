import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { Upload } from 'lucide-react'
import { announce } from '../lib/announce'
import { payloadFor, toolsForFiles } from '../lib/fileRoutes'
import { withType } from '../lib/fileType'
import { fileKind, setHandoff } from '../lib/handoff'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { acceptsFile, dropFolders, pasteIsOwned, pickDropTarget } from '../lib/pageDrop'
import type { ToolMeta } from '../registry'
import { useSessionTray } from './useSessionTray'
import './pageDrop.css'

const NOTE_MS = 9000

const carriesFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files')

/**
 * Takes files dropped anywhere on the page. They go to the drop box they fit,
 * or to the tool itself when it reads that kind of file. If neither can take
 * them they wait in the tray, with the tools that can, and the page stays put.
 * Files pasted anywhere go the same way.
 */
export function PageDrop({ tool }: { tool?: ToolMeta }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const tray = useSessionTray()
  const [over, setOver] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const take = async (dropped: File[], x: number, y: number, pasted = false) => {
    const files = dropped.map(withType)
    const target = pickDropTarget(files, x, y)
    const reads = (file: File) => {
      if (target) return acceptsFile(target.accept, file)
      const kind = fileKind(file)
      return !!kind && !!tool?.accepts?.includes(kind)
    }
    const readable = files.filter(reads)
    if (target) {
      target.take(readable)
      target.element()?.scrollIntoView({ block: 'nearest' })
    } else if (tool && readable.length) {
      setHandoff({ ...(await payloadFor(tool, readable)), from: 'drop' })
      navigate(pathname + search, { replace: true, state: { handoff: Date.now() } })
    }
    const rest = files.filter((file) => !readable.includes(file))
    // Copying cells also copies a picture of them, so a paste nothing here can read is left alone.
    if (!rest.length || pasted) return
    tray.add(rest)
    const place = tool ? toolText(language, tool).title : L('this page', 'यह पेज')
    const where = toolsForFiles(rest).length ? L(' Other tools can.', ' दूसरे उपकरण इसे खोल सकते हैं।') : ''
    const text =
      rest.length === 1
        ? L(`“${rest[0].name}” cannot be opened in ${place}.`, `“${rest[0].name}” यहाँ नहीं खुलेगी: ${place}।`) + where
        : L(
            `${rest.length} files cannot be opened in ${place}.`,
            `${rest.length} फ़ाइलें यहाँ नहीं खुलेंगी: ${place}।`,
          ) + where
    setNote(text)
    announce(text)
  }
  const latest = useRef(take)
  latest.current = take

  useEffect(() => {
    // A dialog covers the page, so nothing behind it should change.
    const covered = () => !!document.querySelector('dialog[open], .sheet-backdrop, .palette-backdrop')

    const onOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return
      setOver(!covered())
      // A box under the pointer has already said yes.
      if (event.defaultPrevented) return
      event.preventDefault()
      event.dataTransfer!.dropEffect = covered() ? 'none' : 'copy'
    }
    const onLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setOver(false)
    }
    const onDrop = (event: DragEvent) => {
      setOver(false)
      if (!carriesFiles(event) || event.defaultPrevented) return
      event.preventDefault()
      if (event.dataTransfer && !covered() && dropFolders(event.dataTransfer)) return
      const files = [...(event.dataTransfer?.files ?? [])]
      if (files.length && !covered()) void latest.current(files, event.clientX, event.clientY)
    }
    const onPaste = (event: ClipboardEvent) => {
      // Home sorts out its own pastes (AppShell).
      if (event.defaultPrevented || pasteIsOwned() || covered() || document.querySelector('.smart-drop')) return
      const files = [...(event.clipboardData?.files ?? [])]
      if (!files.length) return
      const field = (event.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')
      if (field && event.clipboardData?.getData('text/plain')) return
      void latest.current(files, window.innerWidth / 2, window.innerHeight / 2, true)
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragenter', onOver)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragenter', onOver)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  useEffect(() => setNote(null), [pathname])
  useEffect(() => {
    if (!note) return undefined
    const timer = window.setTimeout(() => setNote(null), NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [note])

  return (
    <>
      {over ? (
        <div className="page-drop no-print" aria-hidden="true">
          <span>
            <Upload size={18} />
            {L('Drop anywhere on the page', 'पेज पर कहीं भी छोड़ें')}
          </span>
        </div>
      ) : null}
      {note ? (
        <div className="page-drop-note no-print">
          <span>{note}</span>
          {tray.items.length ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setNote(null)
                const box = document.querySelector<HTMLElement>('.session-tray')
                const folded = box?.querySelector<HTMLElement>('[aria-expanded="false"]')
                // Opened at once, so that there is something inside to move the focus to.
                flushSync(() => folded?.click())
                window.scrollTo(0, 0)
                const first = box?.querySelector<HTMLElement>('.row .btn') ?? box?.querySelector<HTMLElement>('button')
                first?.focus({ preventScroll: true })
              }}
            >
              {L('Show me', 'दिखाएँ')}
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
