import { useEffect, useRef } from 'react'
import { looksLikeMedia } from './audioDecode'
import { ownPaste } from './pageDrop'

/** Takes audio and video files copied in a file manager and pasted while a tool is open. */
export function usePasteMedia(onFiles: (files: File[]) => void): void {
  const ref = useRef(onFiles)
  ref.current = onFiles

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])].filter(looksLikeMedia)
      if (!files.length) return
      event.preventDefault()
      ref.current(files)
    }
    window.addEventListener('paste', onPaste)
    const release = ownPaste()
    return () => {
      window.removeEventListener('paste', onPaste)
      release()
    }
  }, [])
}
