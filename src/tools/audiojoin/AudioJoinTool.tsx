import { useMemo, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import { SortableGrid } from '../../components/SortableGrid'
import { downloadNamed } from '../../lib/download'
import { formatClock } from '../../lib/media'
import { AUDIO_ACCEPT, decodeAudioFile, looksLikeMedia } from '../../lib/audioDecode'
import { durationOf, frameCount, joinedFrames, type AudioData, type JoinOptions } from '../../lib/audioDsp'
import { isAbort, runAudioJob } from '../../lib/audioJobs'
import { wavBlob, type WavFormat } from '../../lib/wav'
import { Busy } from '../audio/Busy'
import { canPlayAudio, useAudioPlayer } from '../audio/useAudioPlayer'
import { MiniWave } from '../audio/Waveform'

type Clip = { id: number; name: string; audio: AudioData }

const RATES = [16000, 22050, 32000, 44100, 48000, 96000]

let clipId = 1

export default function AudioJoinTool() {
  const [clips, setClips] = useState<Clip[]>([])
  const [mode, setMode] = useState<JoinOptions['mode']>('gap')
  const [seconds, setSeconds] = useState(0.5)
  const [rateMode, setRateMode] = useState<'highest' | 'fixed'>('highest')
  const [fixedRate, setFixedRate] = useState(44100)
  const [channelMode, setChannelMode] = useState<'auto' | 'mono' | 'stereo'>('auto')
  const [normalize, setNormalize] = useState(false)
  const [normalizeDb, setNormalizeDb] = useState(-1)
  const [fadeIn, setFadeIn] = useState(0)
  const [fadeOut, setFadeOut] = useState(0)
  const [format, setFormat] = useState<WavFormat>('pcm16')
  const [busy, setBusy] = useState<{ label: string; fraction?: number } | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [joined, setJoined] = useState<{ key: string; audio: AudioData } | null>(null)
  const player = useAudioPlayer()
  const abortRef = useRef<AbortController | null>(null)

  const options: JoinOptions | null = useMemo(() => {
    if (!clips.length) return null
    const sampleRate = rateMode === 'highest' ? Math.max(...clips.map((c) => c.audio.sampleRate)) : fixedRate
    const most = Math.max(...clips.map((c) => c.audio.channels.length))
    const channelCount: 1 | 2 = channelMode === 'mono' ? 1 : channelMode === 'stereo' ? 2 : most > 1 ? 2 : 1
    return {
      mode,
      seconds,
      sampleRate,
      channelCount,
      normalizeDb: normalize ? normalizeDb : null,
      fadeIn,
      fadeOut,
    }
  }, [clips, rateMode, fixedRate, channelMode, mode, seconds, normalize, normalizeDb, fadeIn, fadeOut])

  const key = JSON.stringify({ ids: clips.map((c) => c.id), options })
  const current = joined && joined.key === key ? joined.audio : null

  const totalSeconds = useMemo(() => {
    if (!options) return 0
    const lengths = clips.map((c) => Math.round((frameCount(c.audio) * options.sampleRate) / c.audio.sampleRate))
    return joinedFrames(lengths, options.mode, Math.round(options.seconds * options.sampleRate)) / options.sampleRate
  }, [clips, options])

  const add = async (files: File[]) => {
    const media = files.filter(looksLikeMedia)
    const problems: string[] = []
    if (media.length < files.length) problems.push('Some files were skipped because they are not audio or video.')
    for (let i = 0; i < media.length; i += 1) {
      setBusy({ label: `Decoding ${media[i].name}`, fraction: i / media.length })
      try {
        const decoded = await decodeAudioFile(media[i])
        setClips((prev) => [...prev, { id: clipId++, name: decoded.name, audio: decoded.audio }])
      } catch (err) {
        problems.push(err instanceof Error ? err.message : `${media[i].name} could not be read.`)
      }
    }
    setErrors(problems)
    setBusy(null)
  }

  const build = async (): Promise<AudioData | null> => {
    if (!options || !clips.length) return null
    if (current) return current
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    player.stop()
    setBusy({ label: 'Joining', fraction: 0 })
    try {
      const audio = await runAudioJob(
        { type: 'join', clips: clips.map((c) => c.audio), options },
        (p) => setBusy({ label: p.label, fraction: p.fraction }),
        controller.signal,
      )
      setJoined({ key, audio })
      return audio
    } catch (err) {
      if (!isAbort(err)) setErrors([err instanceof Error ? err.message : 'Could not join those clips.'])
      return null
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setBusy(null)
      }
    }
  }

  const preview = async () => {
    if (player.playing) {
      player.pause()
      return
    }
    const audio = await build()
    if (audio) {
      const from = player.position()
      const d = durationOf(audio)
      player.play(audio, from >= d - 0.01 ? 0 : from, d)
    }
  }

  const download = async () => {
    const audio = await build()
    if (!audio) return
    const blob = wavBlob(audio.channels, audio.sampleRate, format)
    await downloadNamed(blob, 'joined.wav')
  }

  return (
    <ToolLayout title="Audio joiner" lede="Join clips with gaps or crossfades into one WAV.">
      <DropZone
        accept={AUDIO_ACCEPT}
        multiple
        compact={clips.length > 0}
        label={clips.length ? 'Add more clips.' : 'Drop audio or video files.'}
        hint="Each file is decoded in this tab. Drag the cards, or use their number menus, to set the order."
        onFiles={(files) => void add(files)}
      />
      {errors.map((message) => (
        <p key={message} className="status-bad">
          {message}
        </p>
      ))}
      {busy ? <Busy label={busy.label} fraction={busy.fraction} /> : null}

      {clips.length ? (
        <div className="aud-stack">
          <section className="panel" aria-labelledby="join-clips">
            <div className="panel-title">
              <h2 id="join-clips">
                {clips.length} {clips.length === 1 ? 'clip' : 'clips'}
              </h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  player.stop()
                  setClips([])
                  setJoined(null)
                }}
              >
                Clear all
              </button>
            </div>
            <SortableGrid
              ariaLabel="Clips, in order"
              items={clips}
              getKey={(c) => String(c.id)}
              getLabel={(c) => c.name}
              onMove={(from, to) =>
                setClips((prev) => {
                  const next = prev.slice()
                  const [item] = next.splice(from, 1)
                  next.splice(to, 0, item)
                  return next
                })
              }
              renderMedia={(c) => (
                <div className="join-media">
                  <MiniWave audio={c.audio} />
                  <span className="join-duration">{formatClock(durationOf(c.audio))}</span>
                  <span className="hint">
                    {(c.audio.sampleRate / 1000).toLocaleString()} kHz ·{' '}
                    {c.audio.channels.length === 1 ? 'mono' : `${c.audio.channels.length} ch`}
                  </span>
                </div>
              )}
              renderActions={(c) => (
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label={`Remove ${c.name}`}
                  onClick={() => setClips((prev) => prev.filter((x) => x.id !== c.id))}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            />
          </section>

          <section className="panel" aria-labelledby="join-settings">
            <h2 id="join-settings">Join</h2>
            <Segmented
              label="Between clips"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'gap', label: 'Gap of silence' },
                { value: 'crossfade', label: 'Crossfade' },
              ]}
            />
            <NumberSlider
              label={mode === 'gap' ? 'Gap' : 'Crossfade'}
              suffix="s"
              value={seconds}
              min={0}
              max={10}
              step={0.1}
              typedMax={60}
              onChange={(v) => setSeconds(Math.max(0, v))}
            />
            {mode === 'crossfade' ? (
              <p className="hint">Equal-power crossfade. It never runs longer than the shorter of two neighbours.</p>
            ) : null}
            <div className="grid-2">
              <div>
                <Segmented
                  label="Sample rate"
                  value={rateMode}
                  onChange={setRateMode}
                  options={[
                    { value: 'highest', label: 'Highest' },
                    { value: 'fixed', label: 'Choose' },
                  ]}
                />
                {rateMode === 'fixed' ? (
                  <label className="field">
                    <span>Rate</span>
                    <select value={fixedRate} onChange={(e) => setFixedRate(Number(e.target.value))}>
                      {RATES.map((r) => (
                        <option key={r} value={r}>
                          {r.toLocaleString()} Hz
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
              <Segmented
                label="Channels"
                value={channelMode}
                onChange={setChannelMode}
                options={[
                  { value: 'auto', label: 'Match clips' },
                  { value: 'mono', label: 'Mono' },
                  { value: 'stereo', label: 'Stereo' },
                ]}
              />
            </div>
            <label className="switch">
              <input type="checkbox" checked={normalize} onChange={(e) => setNormalize(e.target.checked)} />
              Normalize each clip to the same peak
            </label>
            {normalize ? (
              <NumberSlider
                label="Peak"
                suffix="dBFS"
                value={normalizeDb}
                min={-20}
                max={0}
                step={0.1}
                onChange={(v) => setNormalizeDb(Math.min(0, v))}
              />
            ) : null}
            <div className="grid-2 aud-gap-top">
              <NumberSlider
                label="Fade in at the start"
                suffix="s"
                value={fadeIn}
                min={0}
                max={10}
                step={0.1}
                onChange={(v) => setFadeIn(Math.max(0, v))}
              />
              <NumberSlider
                label="Fade out at the end"
                suffix="s"
                value={fadeOut}
                min={0}
                max={10}
                step={0.1}
                onChange={(v) => setFadeOut(Math.max(0, v))}
              />
            </div>
          </section>

          <section className="panel" aria-labelledby="join-out">
            <h2 id="join-out">Result</h2>
            <p className="join-total">
              Total {formatClock(totalSeconds)} ({totalSeconds.toFixed(2)} s) · {options?.sampleRate.toLocaleString()}{' '}
              Hz · {options?.channelCount === 1 ? 'mono' : 'stereo'}
            </p>
            <Segmented
              label="WAV format"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'pcm16', label: '16-bit PCM' },
                { value: 'float32', label: '32-bit float' },
              ]}
            />
            <div className="row">
              <button
                type="button"
                className="btn"
                disabled={!canPlayAudio() || (Boolean(busy) && !player.playing)}
                onClick={() => void preview()}
              >
                {player.playing ? 'Pause' : 'Preview'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={!player.playing && player.position() === 0}
                onClick={() => player.stop()}
              >
                Stop
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={Boolean(busy)}
                onClick={() => void download()}
              >
                Download WAV
              </button>
            </div>
            <p className="hint">
              MP3 export is not available: browsers have no built-in MP3 encoder. Clips are resampled to one rate and
              channel count before they are joined.
            </p>
          </section>
        </div>
      ) : null}
    </ToolLayout>
  )
}
