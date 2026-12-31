import { useEffect, useRef } from 'react'
import type { ParsedGif } from '../../lib/gifDecode'
import { useStill } from './still'

export function FrameStill({ gif, index, label }: { gif: ParsedGif; index: number; label: string }) {
  const still = useStill(gif, index)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!canvas.current || !still) return
    const scale = Math.min(1, 240 / Math.max(still.width, still.height))
    canvas.current.width = Math.max(1, Math.round(still.width * scale))
    canvas.current.height = Math.max(1, Math.round(still.height * scale))
    canvas.current.getContext('2d')?.drawImage(still, 0, 0, canvas.current.width, canvas.current.height)
  }, [still])
  return <canvas ref={canvas} className="gifedit-still" role="img" aria-label={`${label}: ${index + 1}`} />
}
