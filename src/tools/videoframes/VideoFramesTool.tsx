import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, FileArchive } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { fileKind, filesFromBlobs } from '../../lib/handoff'
import { useHandoff } from '../../lib/useHandoff'
import { zipStore } from '../../lib/zip'
import {
  contactSheetLayout,
  evenTimes,
  fileTimestamp,
  formatTimestamp,
  intervalTimes,
  measureFps,
  seekForFrame,
  stepTime,
  videoTypeLabel,
} from '../../lib/videoFrames'
import { useQueryMode } from '../../lib/useQueryMode'
import { useI18n } from '../../lib/i18n'
import { CopyImageButton } from '../../components/CopyImageButton'

type Loaded = { file: File; url: string; duration: number; width: number; height: number; base: string }
const TABS = ['grab', 'grid'] as const
type Tab = (typeof TABS)[number]
type Which = 'current' | 'every' | 'even'
type Format = 'png' | 'jpeg'
type Shot = { time: number; blob: Blob; url: string; name: string }
type Fps = { state: 'measuring' } | { state: 'done'; fps: number | null }

const MAX_SHOTS = 200

function toBlob(canvas: HTMLCanvasElement, format: Format, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image.'))),
      format === 'png' ? 'image/png' : 'image/jpeg',
      quality,
    ),
  )
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('The video took too long to load.')), 15000)
    video.onloadeddata = () => {
      window.clearTimeout(timer)
      resolve(video)
    }
    video.onerror = () => {
      window.clearTimeout(timer)
      reject(new Error('This browser cannot decode that video.'))
    }
    video.src = url
  })
}

function release(video: HTMLVideoElement | null): void {
  if (!video) return
  video.pause()
  video.removeAttribute('src')
  video.load()
}

export default function VideoFramesTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [fps, setFps] = useState<Fps | null>(null)
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'grab')
  const [which, setWhich] = useState<Which>('current')
  const [every, setEvery] = useState(5)
  const [count, setCount] = useState(10)
  const [format, setFormat] = useState<Format>('png')
  const [quality, setQuality] = useState(0.9)
  const [maxWidth, setMaxWidth] = useState(0)
  const [current, setCurrent] = useState(0)
  const [shots, setShots] = useState<Shot[]>([])
  const [sheet, setSheet] = useState<{ blob: Blob; url: string; name: string } | null>(null)
  const [gridCount, setGridCount] = useState(12)
  const [gridColumns, setGridColumns] = useState(4)
  const [gridWidth, setGridWidth] = useState(1600)
  const [gridStamps, setGridStamps] = useState(true)
  const [gridHeader, setGridHeader] = useState(true)
  const [gridTheme, setGridTheme] = useState<'dark' | 'light'>('dark')
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const playerRef = useRef<HTMLVideoElement>(null)
  const workerRef = useRef<HTMLVideoElement | null>(null)
  const cancelRef = useRef(false)
  const urlsRef = useRef<string[]>([])

  const own = (url: string) => {
    urlsRef.current.push(url)
    return url
  }

  useEffect(() => {
    const urls = urlsRef
    return () => {
      for (const url of urls.current) URL.revokeObjectURL(url)
      release(workerRef.current)
    }
  }, [])

  const dropShots = () => {
    setShots((list) => {
      for (const shot of list) URL.revokeObjectURL(shot.url)
      return []
    })
  }

  const take = (file: File) => {
    if (!file.type.startsWith('video/') && !/\.(mp4|m4v|mov|webm|mkv|ogv)$/i.test(file.name)) {
      setError('That is not a video file.')
      return
    }
    setError(null)
    dropShots()
    setSheet(null)
    release(workerRef.current)
    workerRef.current = null
    const url = URL.createObjectURL(file)
    const probe = document.createElement('video')
    probe.preload = 'metadata'
    probe.muted = true
    probe.onloadedmetadata = () => {
      const duration = Number.isFinite(probe.duration) ? probe.duration : 0
      const width = probe.videoWidth
      const height = probe.videoHeight
      release(probe)
      setLoaded({ file, url, duration, width, height, base: file.name.replace(/\.[^.]+$/, '') || 'video' })
      setCurrent(0)
      if (!width) {
        setFps(null)
        setError('This file has no picture the browser can show.')
        return
      }
      setFps({ state: 'measuring' })
      void measureFps(url).then((value) => setFps({ state: 'done', fps: value }))
    }
    probe.onerror = () => setError('This browser cannot decode that video. Try MP4 (H.264) or WebM.')
    probe.src = url
  }

  useHandoff((payload) => {
    const video = payload.files?.find((f) => fileKind(f) === 'video')
    if (video) take(video)
  })

  const worker = async (): Promise<HTMLVideoElement> => {
    if (workerRef.current) return workerRef.current
    if (!loaded) throw new Error('Load a video first.')
    workerRef.current = await loadVideo(loaded.url)
    return workerRef.current
  }

  const frameStep = fps?.state === 'done' && fps.fps ? 1 / fps.fps : 1 / 30

  const nudge = (delta: number) => {
    const player = playerRef.current
    if (!player || !loaded) return
    player.pause()
    const next = stepTime(player.currentTime, delta, loaded.duration)
    player.currentTime = next
    setCurrent(next)
  }

  const timesToGrab = (): { times: number[]; note: string | null } => {
    if (!loaded) return { times: [], note: null }
    if (which === 'current') return { times: [playerRef.current?.currentTime ?? current], note: null }
    if (which === 'every') {
      const { times, capped } = intervalTimes(loaded.duration, Math.max(0.1, every), MAX_SHOTS)
      return { times, note: capped ? `Stopped at ${MAX_SHOTS} frames.` : null }
    }
    return { times: evenTimes(loaded.duration, Math.min(MAX_SHOTS, Math.max(1, count))), note: null }
  }

  const grab = async () => {
    if (!loaded) return
    const { times, note } = timesToGrab()
    setBusy('Grabbing frames')
    setProgress(0)
    setError(null)
    cancelRef.current = false
    dropShots()
    try {
      const video = await worker()
      const scale = maxWidth && video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas is unavailable in this browser.')
      const ext = format === 'png' ? 'png' : 'jpg'
      const out: Shot[] = []
      for (let i = 0; i < times.length; i += 1) {
        if (cancelRef.current) break
        await seekForFrame(video, times[i])
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        const blob = await toBlob(canvas, format, quality)
        out.push({
          time: times[i],
          blob,
          url: own(URL.createObjectURL(blob)),
          name: `${loaded.base}-${fileTimestamp(times[i])}.${ext}`,
        })
        setProgress((i + 1) / times.length)
        if (out.length % 6 === 0 || i === times.length - 1) setShots([...out])
      }
      setShots([...out])
      if (note) setError(note)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not grab frames from this video.')
    } finally {
      setBusy(null)
    }
  }

  const sendable = useMemo(
    () => filesFromBlobs(tab === 'grab' ? shots : tab === 'grid' && sheet ? [sheet] : []),
    [tab, shots, sheet],
  )

  const saveZip = async () => {
    if (!loaded || !shots.length) return
    setBusy('Packing')
    try {
      const entries = await Promise.all(
        shots.map(async (shot) => ({ name: shot.name, data: new Uint8Array(await shot.blob.arrayBuffer()) })),
      )
      const zip = zipStore(entries)
      await downloadNamed(
        new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
        `${loaded.base}-frames.zip`,
      )
    } finally {
      setBusy(null)
    }
  }

  const makeSheet = async () => {
    if (!loaded) return
    setBusy('Building the grid')
    setProgress(0)
    setError(null)
    cancelRef.current = false
    setSheet((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return null
    })
    try {
      const video = await worker()
      const aspect = video.videoWidth / Math.max(1, video.videoHeight)
      const header = gridHeader ? Math.max(48, Math.round(gridWidth / 28)) : 0
      const gap = Math.max(4, Math.round(gridWidth / 160))
      const layout = contactSheetLayout({
        count: gridCount,
        columns: gridColumns,
        width: gridWidth,
        aspect,
        gap,
        header,
      })
      if (layout.width * layout.height > 16_000_000)
        throw new Error('That grid is too large. Use fewer frames or a smaller width.')
      const canvas = document.createElement('canvas')
      canvas.width = layout.width
      canvas.height = layout.height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas is unavailable in this browser.')
      const dark = gridTheme === 'dark'
      ctx.fillStyle = dark ? '#121212' : '#ffffff'
      ctx.fillRect(0, 0, layout.width, layout.height)
      if (header) {
        ctx.fillStyle = dark ? '#f2f2f2' : '#161616'
        ctx.textBaseline = 'middle'
        ctx.font = `600 ${Math.round(header * 0.36)}px system-ui, sans-serif`
        const title = loaded.file.name
        ctx.fillText(title, gap, header / 2 + gap / 2, layout.width * 0.6)
        ctx.textAlign = 'right'
        ctx.font = `${Math.round(header * 0.3)}px system-ui, sans-serif`
        ctx.fillStyle = dark ? '#b5b5b5' : '#555555'
        ctx.fillText(
          `${formatTimestamp(loaded.duration, 0)} · ${loaded.width}×${loaded.height} · ${formatBytes(loaded.file.size)}`,
          layout.width - gap,
          header / 2 + gap / 2,
          layout.width * 0.38,
        )
        ctx.textAlign = 'left'
      }
      const times = evenTimes(loaded.duration, layout.cells.length)
      for (let i = 0; i < times.length; i += 1) {
        if (cancelRef.current) throw new Error('Cancelled.')
        await seekForFrame(video, times[i])
        const cell = layout.cells[i]
        ctx.drawImage(video, cell.x, cell.y, cell.width, cell.height)
        if (gridStamps) {
          const size = Math.max(11, Math.round(cell.height / 10))
          ctx.font = `600 ${size}px ui-monospace, monospace`
          const label = formatTimestamp(times[i], loaded.duration < 600 ? 1 : 0)
          const w = ctx.measureText(label).width + size * 0.8
          ctx.fillStyle = 'rgba(0,0,0,0.65)'
          ctx.fillRect(cell.x + cell.width - w - 4, cell.y + cell.height - size * 1.5 - 4, w, size * 1.5)
          ctx.fillStyle = '#ffffff'
          ctx.textBaseline = 'middle'
          ctx.fillText(label, cell.x + cell.width - w - 4 + size * 0.4, cell.y + cell.height - size * 0.75 - 4)
        }
        setProgress((i + 1) / times.length)
      }
      const blob = await toBlob(canvas, format, quality)
      setSheet({
        blob,
        url: URL.createObjectURL(blob),
        name: `${loaded.base}-grid.${format === 'png' ? 'png' : 'jpg'}`,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not build the grid.'
      setError(message === 'Cancelled.' ? null : message)
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    return () => {
      if (sheet) URL.revokeObjectURL(sheet.url)
    }
  }, [sheet])

  useEffect(() => {
    return () => {
      if (loaded) URL.revokeObjectURL(loaded.url)
    }
  }, [loaded])

  const plan =
    !loaded || which === 'current'
      ? 1
      : which === 'every'
        ? intervalTimes(loaded.duration, Math.max(0.1, every), MAX_SHOTS).times.length
        : Math.min(MAX_SHOTS, Math.max(1, count))

  const fpsText =
    fps === null
      ? '…'
      : fps.state === 'measuring'
        ? 'Measuring…'
        : fps.fps
          ? `about ${fps.fps} fps (estimate)`
          : 'Not available in this browser'

  return (
    <ToolLayout title="Video frames" lede="Stills at a time or interval, a thumbnail grid, and file details.">
      <DropZone
        accept="video/*"
        label={loaded ? 'Drop another video.' : 'Drop a video.'}
        hint="MP4, WebM or MOV that your browser can play."
        compact={Boolean(loaded)}
        onFiles={(files) => (files[0] ? take(files[0]) : undefined)}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}

      {loaded ? (
        <div className="split" style={{ marginTop: '1rem' }}>
          <section className="panel">
            <video
              ref={playerRef}
              className="media-preview vfr-player"
              src={loaded.url}
              controls
              playsInline
              muted
              preload="metadata"
              onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
              onSeeked={(e) => setCurrent(e.currentTarget.currentTime)}
            />
            <h2 className="vfr-title">Details</h2>
            <dl className="vfr-details">
              <div>
                <dt>File</dt>
                <dd>{loaded.file.name}</dd>
              </div>
              <div>
                <dt>Type</dt>
                <dd>{videoTypeLabel(loaded.file.name, loaded.file.type)}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{formatBytes(loaded.file.size)}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{formatTimestamp(loaded.duration)}</dd>
              </div>
              <div>
                <dt>Resolution</dt>
                <dd>
                  {loaded.width} × {loaded.height}
                </dd>
              </div>
              <div>
                <dt>Frame rate</dt>
                <dd>{fpsText}</dd>
              </div>
            </dl>
            {busy ? (
              <div
                className="meter"
                role="progressbar"
                aria-label={busy}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
              >
                <div className="meter-fill vfr-fill" style={{ width: `${progress * 100}%` }} />
              </div>
            ) : null}

            <StatusText busy={busy ? `${busy}…` : null}>
              {tab === 'grab' && shots.length
                ? L(
                    `${shots.length} ${shots.length === 1 ? 'picture' : 'pictures'} ready to save.`,
                    `${shots.length} तस्वीरें सहेजने के लिए तैयार।`,
                  )
                : tab === 'grid' && sheet
                  ? L('The picture grid is ready to save.', 'तस्वीरों का ग्रिड सहेजने के लिए तैयार है।')
                  : null}
            </StatusText>

            {tab === 'grab' && shots.length ? (
              <>
                <h2 className="vfr-title">
                  {shots.length} {shots.length === 1 ? 'frame' : 'frames'}
                </h2>
                <ul className="vfr-shots">
                  {shots.map((shot) => (
                    <li key={shot.url}>
                      <img src={shot.url} alt={`Frame at ${formatTimestamp(shot.time)}`} />
                      <div className="vfr-shot-foot">
                        <span>{formatTimestamp(shot.time)}</span>
                        <CopyImageButton className="icon-btn" name={L('the frame', 'फ़्रेम')} image={shot.blob} />
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Download the frame at ${formatTimestamp(shot.time)}`}
                          onClick={() => void downloadNamed(shot.blob, shot.name)}
                        >
                          <Download size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            {tab === 'grid' && sheet ? (
              <>
                <h2 className="vfr-title">Thumbnail grid</h2>
                <div className="preview-frame">
                  <img src={sheet.url} alt="Thumbnail grid of the video" />
                </div>
                <p className="hint">{formatBytes(sheet.blob.size)}</p>
              </>
            ) : null}
          </section>

          <aside className="panel">
            <Segmented
              label="Make"
              value={tab}
              onChange={setTab}
              block
              options={[
                { value: 'grab', label: 'Frames' },
                { value: 'grid', label: 'Thumbnail grid' },
              ]}
            />

            {tab === 'grab' ? (
              <>
                <label className="field">
                  <span>Which frames</span>
                  <select value={which} onChange={(e) => setWhich(e.target.value as Which)}>
                    <option value="current">The current frame</option>
                    <option value="every">Every few seconds</option>
                    <option value="even">A number of evenly spaced frames</option>
                  </select>
                </label>
                {which === 'current' ? (
                  <>
                    <p className="vfr-time" aria-live="polite">
                      At {formatTimestamp(current)}
                    </p>
                    <div className="vfr-steps" role="group" aria-label="Step through the video">
                      <button type="button" className="btn btn-sm" onClick={() => nudge(-1)} aria-label="Back 1 second">
                        <ChevronsLeft size={16} aria-hidden="true" />1 s
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => nudge(-frameStep)}
                        aria-label="Back one frame"
                      >
                        <ChevronLeft size={16} aria-hidden="true" />
                        Frame
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => nudge(frameStep)}
                        aria-label="Forward one frame"
                      >
                        Frame
                        <ChevronRight size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => nudge(1)}
                        aria-label="Forward 1 second"
                      >
                        1 s<ChevronsRight size={16} aria-hidden="true" />
                      </button>
                    </div>
                    <p className="hint">
                      A frame step is 1/{Math.round(1 / frameStep)} s. Pause the player where you want the still.
                    </p>
                  </>
                ) : null}
                {which === 'every' ? (
                  <label className="field">
                    <span>Every (seconds)</span>
                    <input
                      className="text-input"
                      type="number"
                      min={0.1}
                      step={0.5}
                      value={every}
                      onChange={(e) => setEvery(Number(e.target.value) || 0)}
                    />
                  </label>
                ) : null}
                {which === 'even' ? (
                  <label className="field">
                    <span>How many frames</span>
                    <input
                      className="text-input"
                      type="number"
                      min={1}
                      max={MAX_SHOTS}
                      value={count}
                      onChange={(e) => setCount(Math.round(Number(e.target.value)) || 1)}
                    />
                  </label>
                ) : null}
                <label className="field">
                  <span>Width</span>
                  <select value={maxWidth} onChange={(e) => setMaxWidth(Number(e.target.value))}>
                    <option value={0}>Full ({loaded.width}px)</option>
                    {[1920, 1280, 640, 320]
                      .filter((w) => w < loaded.width)
                      .map((w) => (
                        <option key={w} value={w}>
                          {w}px
                        </option>
                      ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <div className="grid-2 grid-fields">
                  <label className="field">
                    <span>Frames</span>
                    <input
                      className="text-input"
                      type="number"
                      min={2}
                      max={100}
                      value={gridCount}
                      onChange={(e) =>
                        setGridCount(Math.min(100, Math.max(1, Math.round(Number(e.target.value)) || 1)))
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Columns</span>
                    <input
                      className="text-input"
                      type="number"
                      min={1}
                      max={10}
                      value={gridColumns}
                      onChange={(e) =>
                        setGridColumns(Math.min(10, Math.max(1, Math.round(Number(e.target.value)) || 1)))
                      }
                    />
                  </label>
                </div>
                <label className="field">
                  <span>Width (px)</span>
                  <select value={gridWidth} onChange={(e) => setGridWidth(Number(e.target.value))}>
                    {[960, 1280, 1600, 2400, 3200].map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </label>
                <Segmented
                  label="Background"
                  value={gridTheme}
                  onChange={setGridTheme}
                  block
                  options={[
                    { value: 'dark', label: 'Dark' },
                    { value: 'light', label: 'Light' },
                  ]}
                />
                <label className="row">
                  <input type="checkbox" checked={gridStamps} onChange={(e) => setGridStamps(e.target.checked)} />
                  Timestamps on each frame
                </label>
                <label className="row">
                  <input type="checkbox" checked={gridHeader} onChange={(e) => setGridHeader(e.target.checked)} />
                  Title with file details
                </label>
              </>
            )}

            <Segmented
              label="Image format"
              value={format}
              onChange={setFormat}
              block
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'jpeg', label: 'JPEG' },
              ]}
            />
            {format === 'jpeg' ? (
              <label className="field">
                <span>JPEG quality · {Math.round(quality * 100)}</span>
                <input
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.01}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                />
              </label>
            ) : null}

            <div className="row" style={{ flexWrap: 'wrap' }}>
              {tab === 'grab' ? (
                <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => void grab()}>
                  {busy === 'Grabbing frames'
                    ? `Grabbing… ${Math.round(progress * 100)}%`
                    : plan === 1
                      ? 'Grab frame'
                      : `Grab ${plan} frames`}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={Boolean(busy)}
                  onClick={() => void makeSheet()}
                >
                  {busy === 'Building the grid' ? `Building… ${Math.round(progress * 100)}%` : 'Make grid'}
                </button>
              )}
              {busy && busy !== 'Packing' ? (
                <button type="button" className="btn" onClick={() => (cancelRef.current = true)}>
                  Cancel
                </button>
              ) : null}
            </div>

            {tab === 'grab' && shots.length === 1 && !busy ? (
              <button
                type="button"
                className="btn btn-block"
                onClick={() => void downloadNamed(shots[0].blob, shots[0].name)}
              >
                <Download size={16} aria-hidden="true" />
                Download image{' '}
              </button>
            ) : null}
            <CopyImageButton
              className="btn btn-block"
              image={tab === 'grab' && shots.length === 1 && !busy ? shots[0].blob : null}
            />
            {tab === 'grab' && shots.length > 1 && !busy ? (
              <button type="button" className="btn btn-block" onClick={() => void saveZip()}>
                <FileArchive size={16} aria-hidden="true" />
                Download all as ZIP
              </button>
            ) : null}
            {tab === 'grid' && sheet && !busy ? (
              <button
                type="button"
                className="btn btn-block"
                onClick={() => void downloadNamed(sheet.blob, sheet.name)}
              >
                <Download size={16} aria-hidden="true" />
                Download grid{' '}
              </button>
            ) : null}
            <CopyImageButton className="btn btn-block" image={tab === 'grid' && sheet && !busy ? sheet.blob : null} />
            {!busy && sendable.length ? <SendTo from="videoframes" files={sendable} /> : null}
            <p className="hint">
              Each still comes from seeking the video, so it lands on the nearest frame the browser decodes.
            </p>
          </aside>
        </div>
      ) : null}
    </ToolLayout>
  )
}
