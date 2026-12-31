import { useEffect, useRef, useState } from 'react'
import { decodeImage } from '../../lib/image/compress'
import { sourceSize } from '../../lib/canvasPaint'
import type { Picture } from '../../lib/mockupPaint'
import { usePasteFiles } from '../../lib/usePasteFiles'

/** Opens a photo, HEIC too, and keeps a small copy that fits in a saved draft. */
export async function smallPhoto(file: File, side: number): Promise<string> {
  const image = await decodeImage(file)
  const { width, height } = sourceSize(image)
  const scale = Math.min(1, side / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This picture could not be opened.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  if ('close' in image) image.close()
  return canvas.toDataURL('image/jpeg', 0.86)
}

export const photoIn = (files: File[]) =>
  files.find((file) => file.type.startsWith('image/') || /\.(?:heic|heif)$/i.test(file.name))

/** Takes a pasted photo. True while the last one could not be opened. */
export function usePastedPhoto(side: number, onPhoto: (address: string) => void): boolean {
  const [failed, setFailed] = useState(false)
  usePasteFiles((files) => {
    const file = photoIn(files)
    if (!file) return
    setFailed(false)
    smallPhoto(file, side).then(onPhoto, () => setFailed(true))
  })
  return failed
}

/** The pictures behind these addresses, once the browser has read them. */
export function usePictures(addresses: (string | undefined)[]): ReadonlyMap<string, Picture> {
  const [ready, setReady] = useState<ReadonlyMap<string, Picture>>(new Map())
  const asked = useRef(new Set<string>())
  const wanted = [...new Set(addresses.filter((address) => address !== undefined))]
  useEffect(() => {
    for (const address of wanted) {
      if (asked.current.has(address)) continue
      asked.current.add(address)
      const image = new Image()
      image.onload = () => setReady((now) => new Map(now).set(address, image))
      image.src = address
    }
  })
  return ready
}

/** A draft holds about a million characters. Without its photos it is still worth keeping. */
export function draftPhotos<T>(value: T, without: T): T {
  return JSON.stringify(value).length < 900_000 ? value : without
}
