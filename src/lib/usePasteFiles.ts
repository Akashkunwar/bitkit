import { useEffect, useRef } from 'react'
import { ownPaste } from './pageDrop'

/**
 * Calls `onFiles` with the images in any paste made while the tool is open.
 *
 * The handler is read through a ref so callers can pass an inline function
 * without re-binding the window listener on every render — which is what the
 * hand-rolled versions of this effect in each tool used to get wrong.
 *
 * A tool with a DropZone gets pasted files without this: PageDrop hands them to
 * the box. Use it to do something else with them.
 */
export function usePasteFiles(onFiles: (files: File[]) => void, enabled = true): void {
  const ref = useRef(onFiles)
  ref.current = onFiles

  useEffect(() => {
    if (!enabled) return undefined
    const onPaste = (event: ClipboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName
      // Pasting text into a field is not a request to load an image.
      if ((tag === 'INPUT' || tag === 'TEXTAREA') && !event.clipboardData?.files.length) return
      const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith('image/'))
      if (files.length) ref.current(files)
    }
    window.addEventListener('paste', onPaste)
    const release = ownPaste()
    return () => {
      window.removeEventListener('paste', onPaste)
      release()
    }
  }, [enabled])
}
