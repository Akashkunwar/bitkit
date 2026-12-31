import { useEffect, useRef, useState } from 'react'
import { Download, FileArchive } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { SendMade } from '../../components/SendMade'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { zipStore } from '../../lib/zip'
import { compositeGif, effectiveDelayMs, playsFromLoopCount, type ParsedGif } from '../../lib/gifDecode'
import { openGif } from '../../lib/gifJobs'
import { playsLabel } from '../../lib/gifMaker'
import { useI18n } from '../../lib/i18n'
import { CopyImageButton } from '../../components/CopyImageButton'

type Loaded = { file: File; url: string; gif: ParsedGif; base: string }
type Thumb = { url: string; delayMs: number }

const THUMB_EDGE = 140
const tick = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0))

function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(''))), type))
}

const problem = (err: unknown, other: string) => (err instanceof Error && err.message ? err.message : other)

const pad = (n: number, total: number) => String(n).padStart(Math.max(3, String(total).length), '0')

type Props = { incoming: { files: File[]; id: number } | null; onTaken: () => void }

export function GifSplit({ incoming, onTaken }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [thumbs, setThumbs] = useState<Thumb[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'reading' | 'packing' | null>(null)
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
      const gif = await openGif(await file.arrayBuffer())
      if (gif.width * gif.height > 4096 * 4096)
        throw new Error(L('This GIF is too large to open here.', 'यह GIF यहाँ खुलने के लिए बहुत बड़ी है।'))
      if (run !== generation.current) return
      const base = file.name.replace(/\.[^.]+$/, '') || 'gif'
      setLoaded({ file, url: URL.createObjectURL(file), gif, base })
      // Thumbnails, a few frames per tick so a long GIF does not freeze the page.
      setBusy('reading')
      const full = document.createElement('canvas')
      full.width = gif.width
      full.height = gif.height
      const fctx = full.getContext('2d')
      const scale = Math.min(1, THUMB_EDGE / Math.max(gif.width, gif.height))
      const small = document.createElement('canvas')
      small.width = Math.max(1, Math.round(gif.width * scale))
      small.height = Math.max(1, Math.round(gif.height * scale))
      const sctx = small.getContext('2d')
      if (!fctx || !sctx) throw new Error('')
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
      setError(problem(err, L('Could not open that GIF.', 'यह GIF नहीं खुली।')))
    } finally {
      if (run === generation.current) setBusy(null)
    }
  }

  const takeFiles = (files: File[]) => {
    const gif = files.find((f) => f.type === 'image/gif' || /\.gif$/i.test(f.name))
    if (gif) void open(gif)
    else setError(L('That is not a GIF. Choose a .gif file.', 'यह GIF नहीं है। .gif फ़ाइल चुनें।'))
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
    if (!ctx) throw new Error('')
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

  const drawFrame = async (index: number) => {
    const holder: { blob?: Blob } = {}
    await exportFrames(new Set([index]), (blob) => (holder.blob = blob))
    return holder.blob ?? null
  }

  const saveOne = async (index: number) => {
    if (!loaded) return
    setError(null)
    try {
      const blob = await drawFrame(index)
      if (blob) await downloadNamed(blob, frameName(index))
    } catch (err) {
      setError(problem(err, L('Could not save that frame.', 'यह फ़्रेम सेव नहीं हुआ।')))
    }
  }

  const frameName = (index: number) => `${loaded?.base}-${pad(index + 1, loaded?.gif.frames.length ?? 1)}.png`

  const allFrames = async (): Promise<File[] | null> => {
    if (!loaded) return null
    setBusy('packing')
    setProgress(0)
    try {
      const files: File[] = []
      await exportFrames(null, (blob, index) => {
        files[index] = new File([blob], frameName(index), { type: 'image/png' })
      })
      return files
    } finally {
      setBusy(null)
    }
  }

  const saveZip = async () => {
    if (!loaded) return
    setError(null)
    try {
      const files = await allFrames()
      if (!files) return
      const zip = zipStore(
        await Promise.all(
          files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })),
        ),
      )
      await downloadNamed(
        new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
        `${loaded.base}-frames.zip`,
      )
    } catch (err) {
      setError(problem(err, L('Could not pack the frames.', 'फ़्रेम पैक नहीं हुए।')))
    }
  }

  const gif = loaded?.gif
  const totalMs = gif ? gif.frames.reduce((sum, f) => sum + effectiveDelayMs(f.delayCs), 0) : 0

  return (
    <>
      <DropZone
        accept="image/gif,.gif"
        label={
          loaded
            ? L('Drop another GIF', 'दूसरी GIF यहाँ छोड़ें')
            : L('Drop a GIF to split into frames', 'फ़्रेम निकालने के लिए GIF यहाँ छोड़ें')
        }
        hint={L(
          'Each frame comes out whole, as you see it when it plays.',
          'हर फ़्रेम पूरा निकलता है, जैसा चलते समय दिखता है।',
        )}
        compact={Boolean(loaded)}
        onFiles={takeFiles}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}

      {loaded && gif ? (
        <div className="split" style={{ marginTop: '1rem' }}>
          <section className="panel">
            <h2>{L('Frames', 'फ़्रेम')}</h2>
            {thumbs.length ? (
              <ol className="gifm-strip" aria-label={L('GIF frames', 'GIF के फ़्रेम')}>
                {thumbs.map((thumb, index) => (
                  <li key={thumb.url} className="gifm-cell">
                    <div className="gifm-cell-media">
                      <img src={thumb.url} alt={L(`Frame ${index + 1}`, `फ़्रेम ${index + 1}`)} />
                    </div>
                    <div className="gifm-cell-foot">
                      <span>
                        {index + 1} · {thumb.delayMs} ms
                      </span>
                      <CopyImageButton
                        className="icon-btn"
                        name={L(`frame ${index + 1}`, `फ़्रेम ${index + 1}`)}
                        disabled={Boolean(busy)}
                        image={() => drawFrame(index)}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`Download frame ${index + 1} as PNG`, `फ़्रेम ${index + 1} PNG में डाउनलोड करें`)}
                        title={L('Download PNG', 'PNG डाउनलोड करें')}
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
              <span className="spinner" role="img" aria-label={L('Opening the frames', 'फ़्रेम खुल रहे हैं')} />
            )}
            {busy ? (
              <JobProgress
                label={
                  busy === 'reading'
                    ? L('Opening the frames', 'फ़्रेम खुल रहे हैं')
                    : L('Packing the frames', 'फ़्रेम पैक हो रहे हैं')
                }
                value={progress}
              />
            ) : null}
          </section>

          <aside className="panel">
            <h2>{loaded.file.name}</h2>
            <div className="preview-frame">
              <img src={loaded.url} alt={L('The GIF, playing', 'चलती हुई GIF')} />
            </div>
            <div className="pill-row">
              <span className="pill">
                <strong>
                  {gif.width} × {gif.height}
                </strong>
                px
              </span>
              <span className="pill">
                <strong>{gif.frames.length}</strong>{' '}
                {gif.frames.length === 1 ? L('frame', 'फ़्रेम') : L('frames', 'फ़्रेम')}
              </span>
              <span className="pill">
                <strong>{(totalMs / 1000).toFixed(2)}</strong> {L('s', 'से.')}
              </span>
              <span className="pill">{playsLabel(playsFromLoopCount(gif.loopCount), language)}</span>
              <span className="pill">{formatBytes(loaded.file.size)}</span>
              <span className="pill">GIF{gif.version}</span>
            </div>
            {gif.truncated ? (
              <p className="hint">
                {L(
                  'The file ends early, so the last frame may be cut.',
                  'फ़ाइल अधूरी है, इसलिए आखिरी फ़्रेम कटा हो सकता है।',
                )}
              </p>
            ) : null}
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={Boolean(busy)}
              onClick={() => void saveZip()}
            >
              <FileArchive size={16} aria-hidden="true" />
              {L('Download all frames (ZIP)', 'सारे फ़्रेम डाउनलोड करें (ZIP)')}
            </button>
            <SendMade from="gif" name={frameName(0)} count={gif.frames.length} make={allFrames} />
            <p className="hint">
              {L(
                'Each frame is a full-size PNG. To save just one, use the button under it.',
                'हर फ़्रेम पूरे आकार की PNG है। सिर्फ़ एक सेव करने के लिए उसके नीचे का बटन दबाएँ।',
              )}
            </p>
          </aside>
        </div>
      ) : null}
    </>
  )
}
