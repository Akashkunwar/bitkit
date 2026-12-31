import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FlipHorizontal2, FlipVertical2, Pause, Play, RotateCcw, RotateCw } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { fileKind } from '../../lib/handoff'
import { useHandoff } from '../../lib/useHandoff'
import { extensionFor, formatClock, probeMedia, trimMedia, type MediaInfo } from '../../lib/media'
import {
  CROP_RATIOS,
  SPEEDS,
  cropRect,
  orientMatrix,
  orientedSize,
  outputDuration,
  outputSize,
  transformMatrix,
  turn,
  type CropRatio,
  type Rotation,
} from '../../lib/videoTransform'
import { useUnsavedWork } from '../../lib/unsaved'

type Container = 'mp4' | 'webm'
type Loaded = { file: File; url: string; info: MediaInfo }
type Output = { file: File; url: string }

const MP4_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4']
const WEBM_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
const RESOLUTIONS = [
  { value: 0, label: 'Same as the crop' },
  { value: 1080, label: '1080p' },
  { value: 720, label: '720p' },
  { value: 480, label: '480p' },
]
const PREVIEW_EDGE = 560

function firstSupported(types: string[]): string {
  if (typeof MediaRecorder === 'undefined') return ''
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? ''
}

export default function VideoTransformTool() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [ratio, setRatio] = useState<CropRatio>('original')
  const [zoom, setZoom] = useState(1)
  const [posX, setPosX] = useState(0.5)
  const [posY, setPosY] = useState(0.5)
  const [freeW, setFreeW] = useState(0.8)
  const [freeH, setFreeH] = useState(0.8)
  const [rotation, setRotation] = useState<Rotation>(0)
  const [flipH, setFlipH] = useState(false)
  const [flipV, setFlipV] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [shortEdge, setShortEdge] = useState(0)
  const [keepAudio, setKeepAudio] = useState(true)
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [output, setOutput] = useState<Output | null>(null)
  useUnsavedWork(output)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const support = useMemo(
    () => ({
      recorder: typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function',
      mp4: firstSupported(MP4_TYPES),
      webm: firstSupported(WEBM_TYPES),
    }),
    [],
  )
  const [container, setContainer] = useState<Container>(() => (support.mp4 ? 'mp4' : 'webm'))

  useEffect(() => {
    return () => {
      if (loaded) URL.revokeObjectURL(loaded.url)
    }
  }, [loaded])

  useEffect(() => {
    return () => {
      if (output) URL.revokeObjectURL(output.url)
    }
  }, [output])

  useEffect(() => () => abortRef.current?.abort(), [])

  const take = async (file: File) => {
    if (!file.type.startsWith('video/') && !/\.(mp4|m4v|mov|webm|mkv|ogv)$/i.test(file.name)) {
      setError('That is not a video file.')
      return
    }
    abortRef.current?.abort()
    setError(null)
    setNotice(null)
    setOutput(null)
    try {
      const info = await probeMedia(file)
      if (!info.width || !info.height) throw new Error('This file has no picture the browser can show.')
      setLoaded({ file, url: URL.createObjectURL(file), info })
      setStart(0)
      setEnd(info.duration)
      setTime(0)
      setPlaying(false)
      setKeepAudio(info.hasAudio !== false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'This browser cannot decode that video.')
    }
  }

  useHandoff((payload) => {
    const video = payload.files?.find((f) => fileKind(f) === 'video')
    if (video) void take(video)
  })

  const source = loaded ? { width: loaded.info.width, height: loaded.info.height } : null
  const oriented = source ? orientedSize(source.width, source.height, rotation) : null
  const crop = oriented
    ? cropRect(oriented, { ratio, x: posX, y: posY, zoom, freeWidth: freeW, freeHeight: freeH })
    : null
  const outSize = crop ? outputSize(crop, shortEdge) : null
  const seconds = outputDuration(start, end, speed)

  // Preview: the turned and mirrored frame, with everything outside the crop dimmed.
  const draw = () => {
    const canvas = canvasRef.current
    const video = videoRef.current
    if (!canvas || !video || !source || !oriented || !crop || video.readyState < 2) return
    const scale = Math.min(1, PREVIEW_EDGE / Math.max(oriented.width, oriented.height))
    const w = Math.max(1, Math.round(oriented.width * scale))
    const h = Math.max(1, Math.round(oriented.height * scale))
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const m = orientMatrix(source.width, source.height, rotation, flipH, flipV)
    ctx.setTransform(m[0] * scale, m[1] * scale, m[2] * scale, m[3] * scale, m[4] * scale, m[5] * scale)
    ctx.drawImage(video, 0, 0, source.width, source.height)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const cx = crop.x * scale
    const cy = crop.y * scale
    const cw = crop.width * scale
    const ch = crop.height * scale
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.rect(cx, cy, cw, ch)
    ctx.fill('evenodd')
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)'
    ctx.lineWidth = 2
    ctx.strokeRect(cx + 1, cy + 1, Math.max(0, cw - 2), Math.max(0, ch - 2))
    // Thirds, to help frame a subject.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = 1; i < 3; i += 1) {
      ctx.moveTo(cx + (cw * i) / 3, cy)
      ctx.lineTo(cx + (cw * i) / 3, cy + ch)
      ctx.moveTo(cx, cy + (ch * i) / 3)
      ctx.lineTo(cx + cw, cy + (ch * i) / 3)
    }
    ctx.stroke()
  }
  const drawRef = useRef(draw)
  drawRef.current = draw

  // Redraw on every change, and continuously while the preview plays.
  useEffect(() => {
    drawRef.current()
  })
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const loop = () => {
      drawRef.current()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      video.playbackRate = speed
      void video.play().catch(() => setPlaying(false))
    } else {
      video.pause()
    }
  }

  const exportVideo = async () => {
    if (!loaded || !source || !crop || !outSize) return
    const mime = container === 'mp4' ? support.mp4 : support.webm
    if (!mime) {
      setError(`This browser cannot record ${container === 'mp4' ? 'MP4' : 'WebM'}.`)
      return
    }
    videoRef.current?.pause()
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setProgress(0)
    setError(null)
    setNotice(null)
    setOutput(null)
    const matrix = transformMatrix({ source, rotation, flipH, flipV, crop, output: outSize })
    try {
      const result = await trimMedia(
        loaded.file,
        {
          start,
          end,
          speed,
          mute: !keepAudio,
          mimeType: mime,
          videoBitsPerSecond: Math.round(Math.min(12_000_000, Math.max(1_000_000, outSize.width * outSize.height * 4))),
          audioBitsPerSecond: 128_000,
          frame: {
            width: outSize.width,
            height: outSize.height,
            paint: (ctx, media) => {
              ctx.fillStyle = '#000000'
              ctx.fillRect(0, 0, outSize.width, outSize.height)
              ctx.setTransform(...matrix)
              ctx.drawImage(media, 0, 0, source.width, source.height)
            },
          },
        },
        setProgress,
        controller.signal,
      )
      if (abortRef.current !== controller) return
      const base = loaded.file.name.replace(/\.[^.]+$/, '') || 'video'
      const name = `${base}-edited.${extensionFor(result.mime)}`
      const file = new File([result.blob], name, { type: result.blob.type || result.mime })
      setOutput({ file, url: URL.createObjectURL(file) })
    } catch (err) {
      if (abortRef.current !== controller) return
      const message = err instanceof Error ? err.message : 'Could not process this video.'
      if (message === 'Cancelled.') setNotice('Stopped. Nothing was saved.')
      else setError(message)
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setBusy(false)
      }
    }
  }

  const changed = () => {
    setOutput(null)
    setNotice(null)
  }

  if (!support.recorder) {
    return (
      <ToolLayout title="Video transform" lede="Crop to a ratio, rotate, change speed, or convert WebM and MP4.">
        <ErrorText>This browser cannot record video from a canvas, so this tool cannot run here.</ErrorText>
      </ToolLayout>
    )
  }

  return (
    <ToolLayout title="Video transform" lede="Crop to a ratio, rotate, change speed, or convert WebM and MP4.">
      <DropZone
        accept="video/*"
        label={loaded ? 'Drop another video.' : 'Drop a video.'}
        hint="The browser plays it through in real time while it records, so a 1-minute clip at 1× takes about a minute."
        compact={Boolean(loaded)}
        onFiles={(files) => (files[0] ? void take(files[0]) : undefined)}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}

      {loaded && source && crop && outSize ? (
        <div className="split" style={{ marginTop: '1rem' }}>
          <section className="panel">
            <video
              ref={videoRef}
              className="vtf-source"
              src={loaded.url}
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
              tabIndex={-1}
              onLoadedData={() => drawRef.current()}
              onSeeked={() => drawRef.current()}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            />
            <div className="preview-frame vtf-stage">
              <canvas ref={canvasRef} role="img" aria-label="Preview with the crop area marked" />
            </div>
            <div className="vtf-transport">
              <button
                type="button"
                className="icon-btn"
                aria-label={playing ? 'Pause preview' : 'Play preview'}
                onClick={togglePlay}
              >
                {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
              </button>
              <label className="vtf-scrub">
                <span className="visually-hidden">Preview position</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, loaded.info.duration)}
                  step={0.05}
                  value={time}
                  onChange={(e) => {
                    const next = Number(e.target.value)
                    setTime(next)
                    if (videoRef.current) videoRef.current.currentTime = next
                  }}
                />
              </label>
              <span className="vtf-clock">
                {formatClock(time)} / {formatClock(loaded.info.duration)}
              </span>
            </div>
            <p className="hint">
              {loaded.file.name} · {loaded.info.width} × {loaded.info.height} · {formatClock(loaded.info.duration)} ·{' '}
              {formatBytes(loaded.file.size)}
            </p>

            <div className="grid-2 grid-fields">
              <label className="field">
                <span>Start · {formatClock(start)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, loaded.info.duration)}
                  step={0.1}
                  value={start}
                  onChange={(e) => {
                    const next = Math.max(0, Math.min(Number(e.target.value), end - 0.1))
                    setStart(next)
                    changed()
                    if (videoRef.current) videoRef.current.currentTime = next
                  }}
                />
              </label>
              <label className="field">
                <span>End · {formatClock(end)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, loaded.info.duration)}
                  step={0.1}
                  value={end}
                  onChange={(e) => {
                    setEnd(Math.min(loaded.info.duration, Math.max(Number(e.target.value), start + 0.1)))
                    changed()
                  }}
                />
              </label>
            </div>

            {output ? (
              <div className="vtf-result">
                <h2>Result</h2>
                <video className="media-preview" src={output.url} controls playsInline />
                <p className="hint">
                  {outSize.width} × {outSize.height} · {formatBytes(output.file.size)} · {output.file.name}
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void downloadNamed(output.file, output.file.name)}
                >
                  <Download size={16} aria-hidden="true" />
                  Download video
                </button>
                <SendTo from="videotransform" files={[output.file]} />
              </div>
            ) : null}
          </section>

          <aside className="panel">
            <h2>Crop</h2>
            <label className="field">
              <span>Shape</span>
              <select
                value={ratio}
                onChange={(e) => {
                  setRatio(e.target.value as CropRatio)
                  changed()
                }}
              >
                {CROP_RATIOS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            {ratio === 'free' ? (
              <div className="grid-2 grid-fields">
                <label className="field">
                  <span>Width · {Math.round(freeW * 100)}%</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.01}
                    value={freeW}
                    onChange={(e) => {
                      setFreeW(Number(e.target.value))
                      changed()
                    }}
                  />
                </label>
                <label className="field">
                  <span>Height · {Math.round(freeH * 100)}%</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.01}
                    value={freeH}
                    onChange={(e) => {
                      setFreeH(Number(e.target.value))
                      changed()
                    }}
                  />
                </label>
              </div>
            ) : ratio !== 'original' ? (
              <label className="field">
                <span>Size · {Math.round(zoom * 100)}%</span>
                <input
                  type="range"
                  min={0.3}
                  max={1}
                  step={0.01}
                  value={zoom}
                  onChange={(e) => {
                    setZoom(Number(e.target.value))
                    changed()
                  }}
                />
              </label>
            ) : null}
            {ratio !== 'original' ? (
              <div className="grid-2 grid-fields">
                <label className="field">
                  <span>Left to right · {Math.round(posX * 100)}%</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={posX}
                    onChange={(e) => {
                      setPosX(Number(e.target.value))
                      changed()
                    }}
                  />
                </label>
                <label className="field">
                  <span>Top to bottom · {Math.round(posY * 100)}%</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={posY}
                    onChange={(e) => {
                      setPosY(Number(e.target.value))
                      changed()
                    }}
                  />
                </label>
              </div>
            ) : null}

            <h2>Turn and mirror</h2>
            <div className="vtf-turns">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setRotation((r) => turn(r, -90))
                  changed()
                }}
              >
                <RotateCcw size={15} aria-hidden="true" />
                Left
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setRotation((r) => turn(r, 90))
                  changed()
                }}
              >
                <RotateCw size={15} aria-hidden="true" />
                Right
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-pressed={flipH}
                onClick={() => {
                  setFlipH((v) => !v)
                  changed()
                }}
              >
                <FlipHorizontal2 size={15} aria-hidden="true" />
                Mirror
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-pressed={flipV}
                onClick={() => {
                  setFlipV((v) => !v)
                  changed()
                }}
              >
                <FlipVertical2 size={15} aria-hidden="true" />
                Flip
              </button>
            </div>
            <p className="hint">Turned {rotation}° clockwise.</p>

            <h2>Output</h2>
            <div className="grid-2 grid-fields">
              <label className="field">
                <span>Speed</span>
                <select
                  value={speed}
                  onChange={(e) => {
                    const next = Number(e.target.value)
                    setSpeed(next)
                    if (videoRef.current) videoRef.current.playbackRate = next
                    changed()
                  }}
                >
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Resolution</span>
                <select
                  value={shortEdge}
                  onChange={(e) => {
                    setShortEdge(Number(e.target.value))
                    changed()
                  }}
                >
                  {RESOLUTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Segmented
              label="Format"
              value={container}
              onChange={(next) => {
                setContainer(next)
                changed()
              }}
              block
              options={[
                { value: 'mp4', label: 'MP4', title: support.mp4 ? undefined : 'Not available in this browser' },
                { value: 'webm', label: 'WebM', title: support.webm ? undefined : 'Not available in this browser' },
              ]}
            />
            {(container === 'mp4' && !support.mp4) || (container === 'webm' && !support.webm) ? (
              <p className="hint">
                This browser cannot record {container === 'mp4' ? 'MP4' : 'WebM'}. Pick{' '}
                {container === 'mp4' ? 'WebM' : 'MP4'}.
              </p>
            ) : null}
            <label className="row">
              <input
                type="checkbox"
                checked={keepAudio}
                disabled={loaded.info.hasAudio === false}
                onChange={(e) => {
                  setKeepAudio(e.target.checked)
                  changed()
                }}
              />
              Keep the sound
            </label>
            {loaded.info.hasAudio === false ? <p className="hint">This video has no sound track.</p> : null}
            {keepAudio && speed !== 1 ? (
              <p className="hint">The pitch of the sound is kept where the browser supports it.</p>
            ) : null}

            <p className="hint">
              Output {outSize.width} × {outSize.height} · {formatClock(seconds)} long. Recording takes about{' '}
              {formatClock(seconds)}: it plays through in real time, so keep this tab in front.
            </p>

            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void exportVideo()}>
                {busy ? `Recording… ${Math.round(progress * 100)}%` : 'Export video'}
              </button>
              {busy ? (
                <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
                  Cancel
                </button>
              ) : null}
            </div>
            {busy ? (
              <div
                className="meter"
                role="progressbar"
                aria-label="Recording progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
              >
                <div className="meter-fill vtf-fill" style={{ width: `${progress * 100}%` }} />
              </div>
            ) : null}
            <StatusText tone="quiet">{notice}</StatusText>
          </aside>
        </div>
      ) : null}
    </ToolLayout>
  )
}
