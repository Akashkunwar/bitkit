import { useEffect, useRef } from 'react'

/** A decoded picture, or its object URL. */
type Held = ImageBitmap | HTMLImageElement | string

export function releaseImage(image: Held | null | undefined): void {
  if (typeof image === 'string') URL.revokeObjectURL(image)
  else if (image && 'close' in image) image.close()
}

/**
 * Frees a decoded picture when another takes its place or the tool closes.
 *
 * One that was taken away and left nothing behind stays open, because Remove can
 * be undone: free that one in the `expire` of `useRemoval`.
 */
export function useReleaseImage(image: Held | null): void {
  const last = useRef<Held | null>(null)
  useEffect(() => {
    const before = last.current
    last.current = image
    if (image && before !== image) releaseImage(before)
  }, [image])
  useEffect(
    () => () => {
      releaseImage(last.current)
      last.current = null
    },
    [],
  )
}
