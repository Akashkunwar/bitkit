import { useEffect, useRef, useState } from 'react'
import type { ImageItem, useImageList } from '../../lib/image/useImageList'
import { canvasPixels, decodeToCanvas } from '../../lib/imagePixels'
import { trimRect, type Rect } from '../../lib/sheets'

export type ImageList = ReturnType<typeof useImageList>

export type DecodedItem = {
  canvas: HTMLCanvasElement
  width: number
  height: number
  fullWidth: number
  fullHeight: number
  /** Opaque area, when trimming was asked for. */
  trim: Rect | null
}

/**
 * Decodes each list item once onto a canvas no larger than `maxSide`, and
 * drops entries when their item leaves the list.
 */
export function useDecodedItems(
  items: ImageItem[],
  maxSide: number,
  withTrim: boolean,
): {
  decoded: Record<string, DecodedItem>
  errors: Record<string, string>
} {
  const [decoded, setDecoded] = useState<Record<string, DecodedItem>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const pending = useRef(new Set<string>())
  const known = useRef(new Set<string>())

  useEffect(() => {
    const ids = new Set(items.map((item) => item.id))
    known.current = ids
    setDecoded((current) => {
      const stale = Object.keys(current).filter((id) => !ids.has(id))
      if (!stale.length) return current
      const next = { ...current }
      for (const id of stale) delete next[id]
      return next
    })
    for (const item of items) {
      if (pending.current.has(item.id) || decoded[item.id] || errors[item.id]) continue
      pending.current.add(item.id)
      void decodeToCanvas(item.file, maxSide)
        .then((d) => {
          if (!known.current.has(item.id)) return
          const trim = withTrim ? trimRect(canvasPixels(d.canvas).data, d.width, d.height) : null
          setDecoded((current) => ({
            ...current,
            [item.id]: {
              canvas: d.canvas,
              width: d.width,
              height: d.height,
              fullWidth: d.fullWidth,
              fullHeight: d.fullHeight,
              trim,
            },
          }))
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : 'Could not read this image.'
          setErrors((current) => ({ ...current, [item.id]: message }))
        })
        .finally(() => pending.current.delete(item.id))
    }
  }, [items, decoded, errors, maxSide, withTrim])

  return { decoded, errors }
}

export function firstError(items: ImageItem[], errors: Record<string, string>): string | null {
  for (const item of items) {
    const message = item.error ?? errors[item.id]
    if (message) return `${item.name}: ${message}`
  }
  return null
}
