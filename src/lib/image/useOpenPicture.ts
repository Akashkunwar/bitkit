import { useCallback, useRef, useState } from 'react'
import { decodeToCanvas, type Decoded } from '../imagePixels'
import { useI18n } from '../i18n'

export type OpenPicture = Decoded & {
  /** The file name without its ending. */
  name: string
}

const isPicture = (file: File) => file.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(file.name)

/**
 * The one picture a tool works on. `open` takes the first picture of a drop, a
 * paste or a handoff; when a second one comes while the first is still being
 * read, the second one wins. `problem` is ready to show in `ErrorText`.
 */
export function useOpenPicture(onOpen?: (picture: OpenPicture) => void) {
  const { language } = useI18n()
  const [picture, setPicture] = useState<OpenPicture | null>(null)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const latest = useRef(0)
  const opened = useRef(onOpen)
  opened.current = onOpen
  const words = useRef(language)
  words.current = language

  const open = useCallback(async (files: readonly File[]): Promise<OpenPicture | null> => {
    const say = (en: string, hi: string) => setProblem(words.current === 'hi' ? hi : en)
    const file = files.find(isPicture)
    if (!file) {
      if (files.length) say('That is not a picture. Try a JPG or PNG.', 'यह तस्वीर नहीं है। JPG या PNG आज़माएँ।')
      return null
    }
    const mine = (latest.current += 1)
    setOpening(true)
    setProblem(null)
    try {
      const decoded = await decodeToCanvas(file)
      if (latest.current !== mine) return null
      const next = { ...decoded, name: file.name.replace(/\.[^.]+$/, '') || 'picture' }
      setPicture(next)
      opened.current?.(next)
      return next
    } catch {
      if (latest.current === mine)
        say('This picture could not be opened. Try a JPG or PNG.', 'यह तस्वीर नहीं खुल सकी। JPG या PNG आज़माएँ।')
      return null
    } finally {
      if (latest.current === mine) setOpening(false)
    }
  }, [])

  return { picture, setPicture, opening, problem, open }
}
