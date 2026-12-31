import { useEffect, useState } from 'react'
import { compositeGif, type ParsedGif } from '../../lib/gifDecode'

/** One frame as a browser would show it. */
export function drawStill(gif: ParsedGif, index: number): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas')
  canvas.width = gif.width
  canvas.height = gif.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  let at = 0
  for (const rgba of compositeGif(gif)) {
    if (at === index) {
      const image = ctx.createImageData(gif.width, gif.height)
      image.data.set(rgba)
      ctx.putImageData(image, 0, 0)
      return canvas
    }
    at += 1
  }
  return null
}

/** The same, a moment after a slider stops moving. */
export function useStill(gif: ParsedGif, index: number): HTMLCanvasElement | null {
  const [still, setStill] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => setStill(drawStill(gif, index)), 60)
    return () => window.clearTimeout(timer)
  }, [gif, index])
  return still
}
