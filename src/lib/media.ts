/**
 * Video work here is re-encode-by-playback: draw the source into a canvas,
 * capture that canvas as a stream, and record it. It costs real time (roughly
 * the clip's duration) but needs no multi-megabyte ffmpeg build, runs on every
 * modern browser, and never sends a frame anywhere.
 */

export type MediaKind = 'video' | 'audio'

export type MediaInfo = {
  kind: MediaKind
  duration: number
  width: number
  height: number
  hasAudio: boolean | null
}

/** Container/codec combinations, best first. Safari only does mp4. */
const VIDEO_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
]

const AUDIO_TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']

export function pickMimeType(kind: MediaKind, prefer?: string): string {
  const list = kind === 'audio' ? AUDIO_TYPES : VIDEO_TYPES
  const ordered = prefer ? [prefer, ...list] : list
  for (const type of ordered) {
    if (MediaRecorder.isTypeSupported(type)) return type
  }
  return ''
}

export function extensionFor(mime: string): string {
  if (mime.includes('mp4')) return mime.startsWith('audio') ? 'm4a' : 'mp4'
  if (mime.includes('ogg')) return 'ogg'
  return mime.startsWith('audio') ? 'weba' : 'webm'
}

export function probeMedia(file: File): Promise<MediaInfo> {
  const kind: MediaKind = file.type.startsWith('audio/') ? 'audio' : 'video'
  const url = URL.createObjectURL(file)
  const el = document.createElement(kind === 'audio' ? 'audio' : 'video')
  el.preload = 'metadata'

  return new Promise<MediaInfo>((resolve, reject) => {
    const done = (info: MediaInfo) => {
      URL.revokeObjectURL(url)
      resolve(info)
    }
    el.onloadedmetadata = () => {
      const video = el as HTMLVideoElement
      done({
        kind,
        duration: Number.isFinite(el.duration) ? el.duration : 0,
        width: kind === 'video' ? video.videoWidth : 0,
        height: kind === 'video' ? video.videoHeight : 0,
        hasAudio: (() => {
          if (kind === 'audio') return true
          const probe = video as HTMLVideoElement & { mozHasAudio?: boolean; audioTracks?: { length: number } }
          if (typeof probe.mozHasAudio === 'boolean') return probe.mozHasAudio
          if (probe.audioTracks) return probe.audioTracks.length > 0
          return null
        })(),
      })
    }
    el.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('This browser cannot decode that file.'))
    }
    el.src = url
  })
}

export type Cue = { start: number; end: number; text: string }

function stampToSeconds(value: string): number {
  const match = value.trim().match(/(?:(\d+):)?(\d{2}):(\d{2})[,.](\d{1,3})/)
  if (!match) throw new Error(`Could not read the time “${value.trim()}”.`)
  const hours = Number(match[1] ?? 0)
  const ms = match[4].padEnd(3, '0').slice(0, 3)
  return hours * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(ms) / 1000
}

/** SubRip cues. Index lines are ignored. Times may use a comma or a dot. */
export function parseSrt(input: string): Cue[] {
  const blocks = input
    .replaceAll('\r', '')
    .trim()
    .split(/\n{2,}/)
  const cues: Cue[] = []
  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trimEnd())
    const time = lines.find((line) => line.includes('-->'))
    if (!time) continue
    const [start, end] = time.split('-->')
    const text = lines
      .filter((line) => line !== time && !/^\d+$/.test(line.trim()))
      .join('\n')
      .trim()
    if (!text || !start || !end) continue
    cues.push({ start: stampToSeconds(start), end: stampToSeconds(end), text })
  }
  if (!cues.length) throw new Error('No subtitles in that text. Use SubRip times, like 00:00:01,000 --> 00:00:03,000.')
  return cues
}

export function cueAt(cues: Cue[], time: number): string {
  return cues.find((cue) => time >= cue.start && time < cue.end)?.text ?? ''
}

export type TrimOptions = {
  start: number
  end: number
  /** Longest edge of the output. 0 keeps the source size. */
  maxEdge?: number
  videoBitsPerSecond?: number
  audioBitsPerSecond?: number
  mute?: boolean
  audioOnly?: boolean
  mimeType?: string
  /** Burned into the picture. The browser re-encodes the clip to do this. */
  captions?: Cue[]
  /** Playback rate while recording: 2 halves the clip's length. Pitch is kept where the browser can. */
  speed?: number
  /** Output size and painter that replace the default scaled draw, e.g. to crop, rotate or flip. */
  frame?: { width: number; height: number; paint: (ctx: CanvasRenderingContext2D, media: HTMLVideoElement) => void }
}

export type TrimResult = { blob: Blob; mime: string; durationSec: number }

function scaledSize(width: number, height: number, maxEdge?: number): { width: number; height: number } {
  if (!maxEdge || Math.max(width, height) <= maxEdge) {
    // Encoders reject odd dimensions in several H.264 profiles.
    return { width: width - (width % 2), height: height - (height % 2) }
  }
  const scale = maxEdge / Math.max(width, height)
  const w = Math.round(width * scale)
  const h = Math.round(height * scale)
  return { width: w - (w % 2), height: h - (h % 2) }
}

export async function trimMedia(
  file: File,
  options: TrimOptions,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<TrimResult> {
  const url = URL.createObjectURL(file)
  const isAudioSource = file.type.startsWith('audio/')
  const wantAudioOnly = options.audioOnly || isAudioSource
  const media = document.createElement(isAudioSource ? 'audio' : 'video') as HTMLVideoElement
  media.src = url
  media.muted = true
  media.playsInline = true

  const cleanup: (() => void)[] = [() => URL.revokeObjectURL(url)]

  try {
    await new Promise<void>((resolve, reject) => {
      media.onloadedmetadata = () => resolve()
      media.onerror = () => reject(new Error('This browser cannot decode that file.'))
    })

    const start = Math.max(0, options.start)
    const end = Math.min(options.end || media.duration, media.duration)
    if (!(end > start)) throw new Error('The end point must come after the start point.')

    const tracks: MediaStreamTrack[] = []

    let draw: (() => void) | null = null
    let canvas: HTMLCanvasElement | null = null

    if (!wantAudioOnly) {
      const size = options.frame ?? scaledSize(media.videoWidth, media.videoHeight, options.maxEdge)
      canvas = document.createElement('canvas')
      canvas.width = Math.max(2, size.width)
      canvas.height = Math.max(2, size.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas is unavailable in this browser.')
      const paint = options.frame?.paint
      draw = () => {
        if (paint) {
          ctx.save()
          paint(ctx, media)
          ctx.restore()
        } else {
          ctx.drawImage(media, 0, 0, canvas!.width, canvas!.height)
        }
        const line = options.captions ? cueAt(options.captions, media.currentTime) : ''
        if (!line) return
        const size = Math.max(16, Math.round(canvas!.height / 18))
        ctx.font = `600 ${size}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'bottom'
        const parts = line.split('\n').slice(0, 3)
        parts.forEach((part, index) => {
          const y = canvas!.height - 12 - (parts.length - 1 - index) * (size + 6)
          const width = ctx.measureText(part).width
          ctx.fillStyle = 'rgba(0,0,0,0.6)'
          ctx.fillRect((canvas!.width - width) / 2 - 10, y - size - 4, width + 20, size + 10)
          ctx.fillStyle = '#ffffff'
          ctx.fillText(part, canvas!.width / 2, y)
        })
      }
      const canvasStream = canvas.captureStream(30)
      tracks.push(...canvasStream.getVideoTracks())
    }

    if (!options.mute) {
      // Route audio through Web Audio rather than the element's own output:
      // a muted element captures silence, and an unmuted one would blast the
      // clip through the speakers while it re-encodes. This does neither.
      const audioCtx = new AudioContext()
      cleanup.push(() => void audioCtx.close())
      const sourceNode = audioCtx.createMediaElementSource(media)
      const destination = audioCtx.createMediaStreamDestination()
      sourceNode.connect(destination)
      tracks.push(...destination.stream.getAudioTracks())
    }
    if (!tracks.length) throw new Error('Nothing to record — the clip has no usable track.')

    const mime = options.mimeType || pickMimeType(wantAudioOnly ? 'audio' : 'video')
    const stream = new MediaStream(tracks)
    const recorder = new MediaRecorder(stream, {
      ...(mime ? { mimeType: mime } : {}),
      ...(options.videoBitsPerSecond ? { videoBitsPerSecond: options.videoBitsPerSecond } : {}),
      ...(options.audioBitsPerSecond ? { audioBitsPerSecond: options.audioBitsPerSecond } : {}),
    })
    const chunks: BlobPart[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data)
    }

    // Web Audio owns the sound now, so the element itself stays silent-by-routing
    // rather than muted, which would starve the recorder. With the sound dropped
    // there is no Web Audio route, so the element stays muted or it would play aloud.
    media.muted = Boolean(options.mute)
    const speed = Math.min(16, Math.max(0.0625, options.speed ?? 1))
    if (speed !== 1) {
      const pitched = media as HTMLVideoElement & { webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean }
      pitched.preservesPitch = true
      pitched.webkitPreservesPitch = true
      pitched.mozPreservesPitch = true
      media.defaultPlaybackRate = speed
      media.playbackRate = speed
    }
    media.currentTime = start
    await new Promise<void>((resolve) => {
      const onSeek = () => resolve()
      media.addEventListener('seeked', onSeek, { once: true })
    })

    const finished = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mime || 'video/webm' }))
    })

    let raf = 0
    const step = () => {
      draw?.()
      const done = media.currentTime >= end || media.ended
      onProgress?.(Math.min(1, (media.currentTime - start) / (end - start)))
      if (done || signal?.aborted) {
        if (recorder.state !== 'inactive') recorder.stop()
        media.pause()
        return
      }
      raf = requestAnimationFrame(step)
    }
    cleanup.push(() => cancelAnimationFrame(raf))

    cleanup.push(() => {
      if (recorder.state !== 'inactive') recorder.stop()
      for (const track of stream.getTracks()) track.stop()
    })

    recorder.start(250)
    await media.play()
    // Some browsers reset the rate when playback starts.
    if (media.playbackRate !== speed) media.playbackRate = speed
    raf = requestAnimationFrame(step)

    const blob = await finished
    if (signal?.aborted) throw new Error('Cancelled.')
    onProgress?.(1)
    return { blob, mime: recorder.mimeType || mime, durationSec: (end - start) / speed }
  } finally {
    media.pause()
    media.removeAttribute('src')
    media.load()
    for (const fn of cleanup) fn()
  }
}

/** Bitrate that lands a clip of this length near a byte budget, with headroom. */
export function bitrateForTarget(maxBytes: number, seconds: number, audioBps = 96_000): number {
  if (!seconds) return 1_000_000
  const totalBits = maxBytes * 8 * 0.92
  const videoBits = totalBits - audioBps * seconds
  return Math.max(120_000, Math.round(videoBits / seconds))
}

export function captureFrame(video: HTMLVideoElement, maxEdge = 0): Promise<Blob> {
  const size = scaledSize(video.videoWidth, video.videoHeight, maxEdge || undefined)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, size.width)
  canvas.height = Math.max(1, size.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new Error('Canvas is unavailable.'))
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Frame export failed.'))), 'image/png')
  })
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}
