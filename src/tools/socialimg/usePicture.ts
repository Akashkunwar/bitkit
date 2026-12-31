import { useCallback, useMemo, useRef, useState } from 'react'
import { sourceSize } from '../../lib/canvasPaint'
import { decodeImage } from '../../lib/image/compress'
import { useReleaseImage } from '../../lib/image/useReleaseImage'

export type Loaded = {
  name: string
  image: ImageBitmap | HTMLImageElement
  width: number
  height: number
  /** A smaller copy as text, to keep with the design. */
  kept: string
}

function keepCopy(image: Loaded['image'], width: number, height: number, side: number, type: string): string {
  const scale = Math.min(1, side / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL(type, 0.86)
}

/** A photo or logo in the design. `side` is the longest side of the copy that is kept. */
export function usePicture(side: number, type: 'image/jpeg' | 'image/png') {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const latest = useRef(0)
  useReleaseImage(loaded?.image ?? null)

  const open = useCallback(
    async (file: Blob, name: string, kept?: string) => {
      const mine = (latest.current += 1)
      try {
        const image = await decodeImage(file)
        const size = sourceSize(image)
        if (latest.current !== mine) {
          if ('close' in image) image.close()
          return false
        }
        setLoaded({ name, image, ...size, kept: kept ?? keepCopy(image, size.width, size.height, side, type) })
        setFailed(false)
        return true
      } catch {
        if (latest.current === mine) setFailed(true)
        return false
      }
    },
    [side, type],
  )
  const take = useCallback(
    (files: File[]) => {
      const file = files[0]
      return file ? open(file, file.name.replace(/\.[^.]+$/, '') || 'image') : Promise.resolve(false)
    },
    [open],
  )
  /** Opens a kept copy again. Empty text means there is none. */
  const bringBack = useCallback(
    async (kept: string, name: string) => {
      if (kept) return open(await (await fetch(kept)).blob(), name, kept)
      latest.current += 1
      setLoaded(null)
      return true
    },
    [open],
  )
  const picture = useMemo(
    () => (loaded ? { source: loaded.image as CanvasImageSource, width: loaded.width, height: loaded.height } : null),
    [loaded],
  )
  return { loaded, setLoaded, failed, take, bringBack, picture }
}
