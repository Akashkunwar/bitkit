import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { SendMade } from '../../components/SendMade'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { circleCrop, pixelate, sharpen, withBorder, type Rgba } from '../../lib/picture'
import { useQueryMode } from '../../lib/useQueryMode'

const MODE_IDS = ['circle', 'border', 'sharpen', 'pixel', 'text'] as const
type Mode = (typeof MODE_IDS)[number]

function parseColor(hex: string): Rgba {
  const full = hex.replace('#', '')
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
    a: 255,
  }
}

async function loadPixels(file: File): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable.')
    ctx.drawImage(img, 0, 0)
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return { data: image.data, width: canvas.width, height: canvas.height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function pixelsToBlob(data: Uint8ClampedArray, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  const pixels = new Uint8ClampedArray(data.length)
  pixels.set(data)
  ctx.putImageData(new ImageData(pixels, width, height), 0, 0)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('Could not encode the PNG.'))), 'image/png')
  })
}

export default function PictureTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'circle')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [result, setResult] = useState<{ url: string; blob: Blob; name: string } | null>(null)
  const urlRef = useRef<string | null>(null)
  urlRef.current = preview
  const [edge, setEdge] = useState(24)
  const [color, setColor] = useState('#1c1917')
  const [block, setBlock] = useState(12)
  const [text, setText] = useState('BitKit')
  const [size, setSize] = useState(72)
  const [ink, setInk] = useState('#1c1917')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const take = (next: File) => {
    setFile(next)
    setError(null)
    setResult(null)
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(next)
    })
  }

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [],
  )

  useHandoff((payload) => {
    const image = payload.files?.find((item) => item.type.startsWith('image/'))
    if (image) take(image)
  })

  const keep = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob)
    setResult((current) => {
      if (current) URL.revokeObjectURL(current.url)
      return { url, blob, name }
    })
  }

  const runId = useRef(0)

  const run = async () => {
    const id = ++runId.current
    const remember = (blob: Blob, suffix: string) => {
      if (id !== runId.current) return
      const base = file ? file.name.replace(/\.[^.]+$/, '') : 'picture'
      keep(blob, mode === 'text' ? 'text.png' : `${base}-${suffix}`)
    }
    setBusy(true)
    setError(null)
    try {
      if (mode === 'text') {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas is unavailable.')
        ctx.font = `700 ${size}px sans-serif`
        const width = Math.ceil(ctx.measureText(text || ' ').width) + 24
        canvas.width = Math.max(8, width)
        canvas.height = size + 24
        ctx.font = `700 ${size}px sans-serif`
        ctx.fillStyle = ink
        ctx.textBaseline = 'middle'
        ctx.fillText(text || ' ', 12, canvas.height / 2)
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('Could not encode the PNG.'))), 'image/png')
        })
        remember(blob, 'text.png')
        return
      }
      if (!file) throw new Error('Add a picture first.')
      const source = await loadPixels(file)
      if (mode === 'circle') {
        remember(
          await pixelsToBlob(circleCrop(source.data, source.width, source.height), source.width, source.height),
          'circle.png',
        )
      } else if (mode === 'border') {
        const framed = withBorder(source.data, source.width, source.height, edge, parseColor(color))
        remember(await pixelsToBlob(framed.data, framed.width, framed.height), 'border.png')
      } else if (mode === 'sharpen') {
        remember(
          await pixelsToBlob(sharpen(source.data, source.width, source.height), source.width, source.height),
          'sharp.png',
        )
      } else {
        remember(
          await pixelsToBlob(pixelate(source.data, source.width, source.height, block), source.width, source.height),
          'pixel.png',
        )
      }
    } catch (err) {
      if (id === runId.current) setError(err instanceof Error ? err.message : 'Could not edit that picture.')
    } finally {
      if (id === runId.current) setBusy(false)
    }
  }

  useEffect(() => {
    if (mode !== 'text' && !file) {
      setResult(null)
      return
    }
    const timer = window.setTimeout(() => void run(), 200)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, file, edge, color, block, text, size, ink])

  return (
    <ToolLayout
      title="Picture edits"
      lede="Circle crop, a solid border, sharpen, pixelate, or draw text on a transparent PNG."
    >
      {mode !== 'text' ? (
        <DropZone
          accept="image/*"
          compact={!!file}
          label={file ? 'Use another picture' : 'Drop a picture.'}
          hint={file ? undefined : 'The result downloads as PNG.'}
          onFiles={(files) => files[0] && take(files[0])}
        />
      ) : null}
      <div className="split">
        <section className="panel">
          {mode !== 'text' && !preview ? (
            <p className="muted">Add a picture to see the before and after.</p>
          ) : (
            <div className={mode === 'text' ? 'picture-compare picture-compare-single' : 'picture-compare'}>
              {mode !== 'text' && preview ? (
                <figure className="picture-pane">
                  <div className="picture-stage checker">
                    <img alt="Original" src={preview} />
                  </div>
                  <figcaption className="hint">Before</figcaption>
                </figure>
              ) : null}
              <figure className="picture-pane">
                <div className="picture-stage checker">
                  {result ? <img alt="Edited picture" src={result.url} /> : <span className="muted">Working…</span>}
                </div>
                <figcaption className="hint">{mode === 'text' ? 'Transparent PNG' : 'After'}</figcaption>
              </figure>
            </div>
          )}
          {error ? <ErrorText>{error}</ErrorText> : null}
        </section>
        <aside className="panel">
          <div className="img-seg-grid">
            <Segmented
              label="Edit"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'circle', label: 'Circle' },
                { value: 'border', label: 'Border' },
                { value: 'sharpen', label: 'Sharpen' },
                { value: 'pixel', label: 'Pixelate' },
                { value: 'text', label: 'Text PNG' },
              ]}
            />
          </div>
          {mode === 'text' ? (
            <>
              <label className="field">
                <span>Text</span>
                <input className="text-input" value={text} onChange={(e) => setText(e.target.value)} />
              </label>
              <label className="field">
                <span>Size · {size}px</span>
                <input type="range" min={16} max={240} value={size} onChange={(e) => setSize(Number(e.target.value))} />
              </label>
              <label className="field">
                <span>Colour</span>
                <input type="color" value={ink} onChange={(e) => setInk(e.target.value)} />
              </label>
            </>
          ) : null}
          {mode === 'border' ? (
            <>
              <label className="field">
                <span>Thickness · {edge}px</span>
                <input type="range" min={1} max={120} value={edge} onChange={(e) => setEdge(Number(e.target.value))} />
              </label>
              <label className="field">
                <span>Colour</span>
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
              </label>
            </>
          ) : null}
          {mode === 'pixel' ? (
            <label className="field">
              <span>Block · {block}px</span>
              <input type="range" min={2} max={64} value={block} onChange={(e) => setBlock(Number(e.target.value))} />
            </label>
          ) : null}
          {mode === 'circle' ? (
            <p className="hint">Crops to the largest centred circle. Corners turn transparent.</p>
          ) : null}
          {mode === 'sharpen' ? <p className="hint">A light unsharp pass that crisps soft edges.</p> : null}
          {result ? (
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busy}
              onClick={() => result && void downloadNamed(result.blob, result.name)}
            >
              <Download size={16} aria-hidden="true" />
              Download PNG
            </button>
          ) : null}
          <CopyImageButton className="btn btn-block" disabled={busy} image={result?.blob ?? null} />
          <SendMade from="picture" name={result?.name ?? 'picture.png'} make={result ? () => result.blob : null} />
        </aside>
      </div>
    </ToolLayout>
  )
}
