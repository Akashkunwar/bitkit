import { useEffect, useRef } from 'react'
import { downloadNamed } from '../../lib/download'
import { CopyImageButton } from '../../components/CopyImageButton'
import { canvasPicture } from '../../lib/copyImage'

export function CanvasCard({
  width,
  height,
  draw,
  filename,
  label,
}: {
  width: number
  height: number
  draw: (ctx: CanvasRenderingContext2D) => void
  filename: string
  label: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = width
    canvas.height = height
    draw(ctx)
  }, [draw, height, width])

  return (
    <div className="stack">
      <div className="preview-frame">
        <canvas ref={canvasRef} width={width} height={height} aria-label={label} />
      </div>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          canvasRef.current?.toBlob((blob) => {
            if (blob) void downloadNamed(blob, filename)
          }, 'image/png')
        }}
      >
        Download PNG
      </button>
      <CopyImageButton image={() => canvasPicture(canvasRef.current)} />
    </div>
  )
}
