import { useCallback, useEffect, useRef, useState } from 'react'
import { openCapture } from './capture'
import { isLoadFailure } from './loadFailure'
import { decodeQrFromCanvas, loadQrReader } from './qrDecode'

/** `load`: the reader did not arrive. `camera`: not allowed, or there is none. `picture`: anything else. */
export type QrProblem = 'load' | 'camera' | 'picture'

export const qrProblemOf = (error: unknown): QrProblem => (isLoadFailure(error) ? 'load' : 'picture')

type Options = {
  /** What the first code says that comes into view. The camera is off by then. */
  onRead: (value: string) => void
  onProblem: (problem: QrProblem) => void
}

/**
 * Reads a QR code with the camera. Put `videoRef` on a <video playsInline muted>
 * that is hidden while `on` is false, and `canvasRef` on a canvas nobody sees.
 * However the page is left, the camera goes off with it.
 */
export function useQrCamera(options: Options) {
  const latest = useRef(options)
  latest.current = options
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [on, setOn] = useState(false)
  /** From the browser's question until the camera is switched off. Aborting it ends the camera. */
  const run = useRef<AbortController | null>(null)

  const stop = useCallback(() => {
    run.current?.abort()
    run.current = null
    setOn(false)
  }, [])

  useEffect(() => {
    void loadQrReader().catch(() => undefined)
    return stop
  }, [stop])

  const start = useCallback(async () => {
    // A second press while the browser is still asking would open the camera twice.
    if (run.current) return
    const mine = new AbortController()
    run.current = mine
    try {
      const { tracks } = await openCapture(
        { picture: 'camera', microphone: false, camera: { facingMode: 'environment' } },
        mine.signal,
      )
      if (videoRef.current) videoRef.current.srcObject = new MediaStream(tracks)
      await videoRef.current?.play()
      if (!mine.signal.aborted) setOn(true)
    } catch {
      if (mine.signal.aborted) return
      stop()
      latest.current.onProblem('camera')
    }
  }, [stop])

  useEffect(() => {
    if (!on) return undefined
    let raf = 0
    let active = true
    const tick = async () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d', { willReadFrequently: true })
      if (video && canvas && ctx && video.readyState >= 2) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        ctx.drawImage(video, 0, 0)
        try {
          const value = await decodeQrFromCanvas(canvas)
          if (!active) return
          if (value) {
            stop()
            latest.current.onRead(value)
            return
          }
        } catch (error) {
          if (!active) return
          stop()
          latest.current.onProblem(qrProblemOf(error))
          return
        }
      }
      raf = requestAnimationFrame(() => void tick())
    }
    void tick()
    return () => {
      active = false
      cancelAnimationFrame(raf)
    }
  }, [on, stop])

  return { on, start, stop, videoRef, canvasRef }
}
