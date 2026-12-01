import { useEffect, useRef, useState } from 'react'
import { Download, FileArchive } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { zipStore } from '../../lib/zip'
import { compositeGif, effectiveDelayMs, parseGif, playsFromLoopCount, type ParsedGif } from '../../lib/gifDecode'
import { playsLabel } from '../../lib/gifMaker'

type Loaded = { file: File; url: string; gif: ParsedGif; base: string }
type Thumb = { url: string; delayMs: number }

const THUMB_EDGE = 140
const tick = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0))

function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the frame.'))), type),
  )
}

const pad = (n: number, total: number) => String(n).padStart(Math.max(3, String(total).length), '0')

type Props = { incoming: { files: File[]; id: number } | null; onTaken: () => void }

export function GifSplit({ incoming, onTaken }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [thumbs, setThumbs] = useState<Thumb[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const generation = useRef(0)
  const thumbUrls = useRef<string[]>([])

  const releaseThumbs = () => {
    for (const url of thumbUrls.current) URL.revokeObjectURL(url)
    thumbUrls.current = []
  }

  useEffect(() => {
    return () => {
      generation.current += 1
      releaseThumbs()
    }
  }, [])

  useEffect(() => {
    return () => {
      if (loaded) URL.revokeObjectURL(loaded.url)
    }
  }, [loaded])

  const open = async (file: File) => {
    const run = (generation.current += 1)
    setError(null)
    releaseThumbs()
    setThumbs([])
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const gif = parseGif(bytes)
      if (gif.width * gif.height > 4096 * 4096) throw new Error('This GIF is too large to split in the browser.')
      if (run !== generation.current) return
      const base = file.name.replace(/\.[^.]+$/, '') || 'gif'
      setLoaded({ file, url: URL.createObjectURL(file), gif, base })
      // Thumbnails, a few frames per tick so a long GIF does not freeze the page.
      setBusy('Reading frames')
      const full = document.createElement('canvas')
      full.width = gif.width
      full.height = gif.height
      const fctx = full.getContext('2d')
      const scale = Math.min(1, THUMB_EDGE / Math.max(gif.width, gif.height))
      const small = document.createElement('canvas')
      small.width = Math.max(1, Math.round(gif.width * scale))
      small.height = Math.max(1, Math.round(gif.height * scale))
      const sctx = small.getContext('2d')
      if (!fctx || !sctx) throw new Error('Canvas is unavailable in this browser.')
      const image = fctx.createImageData(gif.width, gif.height)
      let index = 0
      const batch: Thumb[] = []
      for (const rgba of compositeGif(gif)) {
        if (run !== generation.current) return
        image.data.set(rgba)
        fctx.putImageData(image, 0, 0)
        sctx.clearRect(0, 0, small.width, small.height)
        sctx.drawImage(full, 0, 0, small.width, small.height)
        const url = URL.createObjectURL(await canvasToBlob(small))
        if (run !== generation.current) {
          URL.revokeObjectURL(url)
          return
        }
        thumbUrls.current.push(url)
        batch.push({ url, delayMs: effectiveDelayMs(gif.frames[index].delayCs) })
        index += 1
        setProgress(index / gif.frames.length)
        if (index % 8 === 0 || index === gif.frames.length) {
          setThumbs([...batch])
          await tick()
        }
      }
    } catch (err) {
      if (run !== generation.current) return
      setLoaded(null)
      setError(err instanceof Error ? err.message : 'Could not read that GIF.')
    } finally {
      if (run === generation.current) setBusy(null)
    }
  }

  const takeFiles = (files: File[]) => {
    const gif = files.find((f) => f.type === 'image/gif' || /\.gif$/i.test(f.name))
    if (gif) void open(gif)
    else setError('That is not a GIF file.')
  }

  useEffect(() => {
    if (!incoming) return
    takeFiles(incoming.files)
    onTaken()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming])

  /** Replays the GIF up to the last wanted frame and hands each wanted one to `take` as a PNG. */
  const exportFrames = async (wanted: Set<number> | null, take: (blob: Blob, index: number) => void) => {
    if (!loaded) return
    const { gif } = loaded
    const canvas = document.createElement('canvas')
    canvas.width = gif.width
    canvas.height = gif.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable in this browser.')
    const image = ctx.createImageData(gif.width, gif.height)
    const last = wanted ? Math.max(...wanted) : gif.frames.length - 1
    let index = 0
    for (const rgba of compositeGif(gif)) {
      if (!wanted || wanted.has(index)) {
        image.data.set(rgba)
        ctx.putImageData(image, 0, 0)
        take(await canvasToBlob(canvas), index)
        setProgress((index + 1) / (last + 1))
        await tick()
      }
      if (index >= last) break
      index += 1
    }
  }

  const saveOne = async (index: number) => {
    if (!loaded) return
    setError(null)
    try {
      const holder: { blob?: Blob } = {}
      await exportFrames(new Set([index]), (blob) => (holder.blob = blob))
      if (holder.blob) {
        await downloadNamed(holder.blob, `${loaded.base}-${pad(index + 1, loaded.gif.frames.length)}.png`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that frame.')
    }
  }

  const saveZip = async () => {
    if (!loaded) return
    setBusy('Packing frames')
    setProgress(0)
    setError(null)
    try {
      const entries: { name: string; data: Uint8Array }[] = []
      const total = loaded.gif.frames.length
      const pending: Promise<void>[] = []
      await exportFrames(null, (blob, index) => {
        pending.push(
          blob.arrayBuffer().then((buffer) => {
            entries[index] = { name: `${loaded.base}-${pad(index + 1, total)}.png`, data: new Uint8Array(buffer) }
          }),
        )
      })
      await Promise.all(pending)
      const zip = zipStore(entries)
      await downloadNamed(
        new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
        `${loaded.base}-frames.zip`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not pack the frames.')
    } finally {
      setBusy(null)
    }
  }

  const gif = loaded?.gif
  const totalMs = gif ? gif.frames.reduce((sum, f) => sum + effectiveDelayMs(f.delayCs), 0) : 0

  return (
    <>
      <DropZone
        accept="image/gif,.gif"
        label={loaded ? 'Drop another GIF.' : 'Drop a GIF to split into frames.'}
        hint="Every frame is rebuilt the way a browser shows it, including transparency and partial frames."
        compact={Boolean(loaded)}
        onFiles={takeFiles}
      />
      {error ? (
        <p className="status-bad" role="alert">
          {error}
        </p>
      ) : null}

      {loaded && gif ? (
        <div className="split" style={{ marginTop: '1rem' }}>
          <section className="panel">
            <h2>Frames</h2>
            {thumbs.length ? (
              <ol className="gifm-strip" aria-label="GIF frames">
                {thumbs.map((thumb, index) => (
                  <li key={thumb.url} className="gifm-cell">
                    <div className="gifm-cell-media">
                      <img src={thumb.url} alt={`Frame ${index + 1}`} />
                    </div>
                    <div className="gifm-cell-foot">
                      <span>
                        {index + 1} · {thumb.delayMs} ms
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Download frame ${index + 1} as PNG`}
                        title="Download PNG"
                        disabled={Boolean(busy)}
                        onClick={() => void saveOne(index)}
                      >
                        <Download size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <span className="spinner" aria-label="Reading frames" />
            )}
            {busy ? (
              <div
                className="meter"
                role="progressbar"
                aria-label={busy}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
              >
                <div className="meter-fill gifm-fill" style={{ width: `${progress * 100}%` }} />
              </div>
            ) : null}
          </section>

          <aside className="panel">
            <h2>{loaded.file.name}</h2>
            <div className="preview-frame">
              <img src={loaded.url} alt="The GIF, playing" />
            </div>
            <div className="pill-row">
              <span className="pill">
                <strong>
                  {gif.width} × {gif.height}
                </strong>
                px
              </span>
              <span className="pill">
                <strong>{gif.frames.length}</strong> {gif.frames.length === 1 ? 'frame' : 'frames'}
              </span>
              <span className="pill">
                <strong>{(totalMs / 1000).toFixed(2)}</strong> s
              </span>
              <span className="pill">{playsLabel(playsFromLoopCount(gif.loopCount))}</span>
              <span className="pill">{formatBytes(loaded.file.size)}</span>
              <span className="pill">GIF{gif.version}</span>
            </div>
            {gif.truncated ? <p className="hint">The file ends early, so the last frame may be incomplete.</p> : null}
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={Boolean(busy)}
              onClick={() => void saveZip()}
            >
              <FileArchive size={16} aria-hidden="true" />
              {busy === 'Packing frames' ? `Packing… ${Math.round(progress * 100)}%` : 'Download all as PNG ZIP'}
            </button>
            <p className="hint">Each frame is a full-size PNG. Use the button under a frame to save just that one.</p>
          </aside>
        </div>
      ) : null}
    </>
  )
}
