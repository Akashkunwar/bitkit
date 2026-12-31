import { useEffect, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { SendMade } from '../../components/SendMade'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { ditherRgba, halftoneRgba, invertRgba } from '../../lib/pixels'
import { useQueryMode } from '../../lib/useQueryMode'
import { CopyImageButton } from '../../components/CopyImageButton'
import { canvasPicture } from '../../lib/copyImage'

const MODE_IDS = ['invert', 'stamp', 'halftone', 'dither', 'base64'] as const
type Mode = (typeof MODE_IDS)[number]

const MODES: { value: Mode; label: string }[] = [
  { value: 'invert', label: 'Invert' },
  { value: 'stamp', label: 'Date stamp' },
  { value: 'halftone', label: 'Halftone' },
  { value: 'dither', label: 'Dither' },
  { value: 'base64', label: 'Base64' },
]

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not read that image.'))
    image.src = src
  })
}

export default function ImageLabTool() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'invert')
  const [url, setUrl] = useState<string | null>(null)
  const [name, setName] = useState('image')
  const urlRef = useRef<string | null>(null)
  urlRef.current = url
  const drawId = useRef(0)
  const [stamp, setStamp] = useState(() => new Date().toISOString().slice(0, 10).replaceAll('-', '.'))
  const [cell, setCell] = useState(8)
  const [base64, setBase64] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { copied, copy } = useCopied()

  useEffect(() => {
    if (!url) return
    const id = ++drawId.current
    const run = async () => {
      const image = await loadImage(url)
      const canvas = canvasRef.current
      if (!canvas || id !== drawId.current) return
      const width = Math.min(image.naturalWidth, 1600)
      const height = Math.round(image.naturalHeight * (width / image.naturalWidth))
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(image, 0, 0, width, height)
      if (mode === 'invert' || mode === 'halftone' || mode === 'dither') {
        const frame = ctx.getImageData(0, 0, width, height)
        const pixels =
          mode === 'invert'
            ? invertRgba(frame.data)
            : mode === 'halftone'
              ? halftoneRgba(frame.data, width, height, cell)
              : ditherRgba(frame.data, width, height)
        frame.data.set(pixels)
        ctx.putImageData(frame, 0, 0)
      }
      if (mode === 'stamp') {
        const size = Math.max(14, Math.round(width / 28))
        ctx.font = `bold ${size}px ui-monospace, monospace`
        ctx.fillStyle = '#ff7a18'
        ctx.textAlign = 'right'
        ctx.fillText(stamp, width - size, height - size)
      }
      setBase64(mode === 'base64' ? canvas.toDataURL('image/png') : '')
    }
    run().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not read that image.'))
  }, [url, mode, stamp, cell])

  const openFile = (file: File) => {
    setError(null)
    if (url) URL.revokeObjectURL(url)
    setName(file.name.replace(/\.[^.]+$/, '') || 'image')
    setUrl(URL.createObjectURL(file))
  }

  useHandoff((payload) => {
    if (payload.files?.[0]) openFile(payload.files[0])
  })

  usePasteFiles((files) => {
    if (files[0]) openFile(files[0])
  })

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [],
  )

  return (
    <ToolLayout title="Image lab" lede="Invert, date-stamp, halftone, dither, or turn a picture into Base64.">
      <DropZone
        accept="image/*"
        compact={!!url}
        label={url ? 'Drop another image' : 'Drop an image, or paste.'}
        onFiles={(files) => files[0] && openFile(files[0])}
      />
      <div className="split">
        <section className="panel">
          {!url ? <p className="muted">The edited picture shows here.</p> : null}
          <canvas ref={canvasRef} className="imagelab-canvas" hidden={!url} />
          {error ? <ErrorText>{error}</ErrorText> : null}
        </section>
        <aside className="panel">
          <div className="img-seg-grid">
            <Segmented label="Edit" value={mode} options={MODES} onChange={setMode} />
          </div>
          {mode === 'stamp' ? (
            <label className="field">
              <span>Stamp</span>
              <input className="text-input" value={stamp} onChange={(e) => setStamp(e.target.value)} />
            </label>
          ) : null}
          {mode === 'halftone' ? (
            <label className="field">
              <span>Dot size · {cell}</span>
              <input type="range" min={4} max={24} value={cell} onChange={(e) => setCell(Number(e.target.value))} />
            </label>
          ) : null}
          {mode === 'base64' ? (
            <label className="field">
              <span>Data URL{base64 ? ` · ${Math.round(base64.length / 1024)} KB` : ''}</span>
              <textarea
                className="code-area"
                rows={6}
                readOnly
                value={base64}
                placeholder="Load an image to get its Base64 data URL."
              />
            </label>
          ) : null}
          <div className="row">
            {mode === 'base64' ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!base64}
                onClick={() => void copy(base64, 'b64')}
              >
                {copied === 'b64' ? 'Copied' : 'Copy Base64'}
              </button>
            ) : null}
            {url ? (
              <button
                type="button"
                className={mode === 'base64' ? 'btn' : 'btn btn-primary'}
                onClick={() => {
                  canvasRef.current?.toBlob((blob) => {
                    if (blob) void downloadNamed(blob, `${name}-${mode}.png`)
                  }, 'image/png')
                }}
              >
                Download PNG{' '}
              </button>
            ) : null}
            <CopyImageButton image={url ? () => canvasPicture(canvasRef.current) : null} />
          </div>
          <SendMade
            from="imagelab"
            name={`${name}-${mode}.png`}
            make={url ? () => canvasPicture(canvasRef.current) : null}
          />
        </aside>
      </div>
    </ToolLayout>
  )
}
