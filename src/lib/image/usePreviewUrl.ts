import { useEffect, useState } from 'react'
import { decodeImage } from './compress'
import { workingBitmap } from './safeCanvas'

/** Every browser we support draws these in an <img>. */
const SHOWN = /^image\/(?:jpeg|png|gif|webp|bmp|svg\+xml)$/
const PREVIEW_EDGE = 1600

/** A picture an <img> can show: small enough for a screen, in a format every browser knows. */
export async function previewPicture(file: Blob): Promise<Blob> {
  const image = await decodeImage(file)
  const canvas = document.createElement('canvas')
  try {
    const width = 'naturalWidth' in image ? image.naturalWidth : image.width
    const height = 'naturalHeight' in image ? image.naturalHeight : image.height
    const work = workingBitmap(image, width, height)
    const scale = Math.min(1, PREVIEW_EDGE / Math.max(work.width, work.height))
    canvas.width = Math.max(1, Math.round(work.width * scale))
    canvas.height = Math.max(1, Math.round(work.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable in this browser.')
    ctx.drawImage(work.source, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not draw this picture.'))), 'image/png'),
    )
  } finally {
    if ('close' in image) image.close()
    canvas.width = 0
  }
}

function canShow(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = new Image()
    probe.onload = () => resolve(probe.naturalWidth > 0)
    probe.onerror = () => resolve(false)
    probe.src = url
  })
}

/**
 * An address for an <img> of the chosen file. A HEIC photo, which most browsers
 * cannot show, is decoded first, so the picture is never a broken one. `failed`
 * is true when it cannot be opened at all.
 */
export function usePreviewUrl(file: Blob | null): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ file: Blob; url: string | null; failed: boolean } | null>(null)
  useEffect(() => {
    if (!file) return undefined
    const own = URL.createObjectURL(file)
    let made: string | null = null
    let live = true
    const show = (url: string | null, failed = false) => live && setState({ file, url, failed })
    const run = async () => {
      if (SHOWN.test(file.type) || (await canShow(own))) return show(own)
      try {
        const picture = await previewPicture(file)
        if (live) show((made = URL.createObjectURL(picture)))
      } catch {
        show(null, true)
      }
    }
    void run()
    return () => {
      live = false
      URL.revokeObjectURL(own)
      if (made) URL.revokeObjectURL(made)
    }
  }, [file])
  // The address of the file before is already gone.
  return state && state.file === file ? { url: state.url, failed: state.failed } : { url: null, failed: false }
}
