import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { formatClock } from '../../lib/media'
import { AUDIO_ACCEPT, decodeAudioFile, looksLikeMedia, type DecodedAudio } from '../../lib/audioDecode'
import {
  durationOf,
  waveformPeaks,
  OP_LABELS,
  type AudioData,
  type AudioOp,
  type AudioOpKind,
  type AudioStats,
} from '../../lib/audioDsp'
import { isAbort, runAudioJob } from '../../lib/audioJobs'
import { wavBlob, type WavFormat } from '../../lib/wav'
import { Busy } from './Busy'
import { StepEditor } from './StepEditor'
import { canPlayAudio, useAudioPlayer } from './useAudioPlayer'
import { Waveform, type Selection } from './Waveform'

type Step = { id: number; op: AudioOp }

const KINDS = Object.keys(OP_LABELS) as AudioOpKind[]

let stepId = 1

function defaultOp(kind: AudioOpKind, selection: Selection | null, duration: number): AudioOp {
  // With no selection, trim keeps everything and cut removes nothing until edited.
  const range = selection ?? { start: 0, end: kind === 'cut' ? 0 : duration }
  switch (kind) {
    case 'trim':
    case 'cut':
      return { kind, start: Number(range.start.toFixed(3)), end: Number(range.end.toFixed(3)) }
    case 'gain':
      return { kind, db: 3 }
    case 'fade':
      return { kind, fadeIn: 1, fadeOut: 1, curve: 'equal-power' }
    case 'normalize':
      return { kind, peakDb: -1 }
    case 'reverse':
      return { kind }
    case 'silence':
      return { kind, thresholdDb: -45, minSilence: 0.5, padding: 0.1 }
    case 'channels':
      return { kind, mode: 'mono' }
    case 'speed':
      return { kind, factor: 1.25 }
    case 'tempo':
      return { kind, factor: 1.25 }
    case 'pitch':
      return { kind, semitones: 2 }
    case 'resample':
      return { kind, rate: 44100 }
  }
}

const fmtDb = (db: number) => (Number.isFinite(db) ? `${db.toFixed(1)}` : '−∞')

function describeChannels(count: number) {
  return count === 1 ? 'Mono' : count === 2 ? 'Stereo' : `${count} channels`
}

type BusyState = { label: string; fraction?: number } | null

export default function AudioTool() {
  const [file, setFile] = useState<DecodedAudio | null>(null)
  const [steps, setSteps] = useState<Step[]>([])
  const [result, setResult] = useState<AudioData | null>(null)
  const [sourceStats, setSourceStats] = useState<AudioStats | null>(null)
  const [resultStats, setResultStats] = useState<AudioStats | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [addKind, setAddKind] = useState<AudioOpKind>('gain')
  const [format, setFormat] = useState<WavFormat>('pcm16')
  const [busy, setBusy] = useState<BusyState>(null)
  const [error, setError] = useState<string | null>(null)
  const [chainError, setChainError] = useState<string | null>(null)
  const [, setTick] = useState(0)
  const player = useAudioPlayer()
  const runRef = useRef<AbortController | null>(null)

  const take = async (next: File) => {
    setError(null)
    if (!looksLikeMedia(next)) {
      setError('That is not an audio or video file.')
      return
    }
    player.stop()
    runRef.current?.abort()
    setBusy({ label: `Decoding ${next.name}` })
    try {
      const decoded = await decodeAudioFile(next)
      setFile(decoded)
      setSteps([])
      setSelection(null)
      setResult(decoded.audio)
      setSourceStats(null)
      setResultStats(null)
      setChainError(null)
      const stats = await runAudioJob({ type: 'stats', audio: decoded.audio })
      setSourceStats(stats)
      setResultStats(stats)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.')
    } finally {
      setBusy(null)
    }
  }

  // Replay the chain from the untouched source whenever it changes.
  useEffect(() => {
    if (!file) return
    if (!steps.length) {
      runRef.current?.abort()
      setResult(file.audio)
      setResultStats(sourceStats)
      setChainError(null)
      setBusy(null)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      runRef.current?.abort()
      runRef.current = controller
      setBusy({ label: 'Processing', fraction: 0 })
      try {
        const out = await runAudioJob(
          { type: 'chain', audio: file.audio, ops: steps.map((s) => s.op) },
          (p) => setBusy({ label: p.label, fraction: p.fraction }),
          controller.signal,
        )
        setBusy({ label: 'Measuring levels' })
        const stats = await runAudioJob({ type: 'stats', audio: out }, undefined, controller.signal)
        if (controller.signal.aborted) return
        player.stop()
        setResult(out)
        setResultStats(stats)
        setChainError(null)
        setSelection((sel) => {
          const d = durationOf(out)
          return sel && sel.start < d ? { start: sel.start, end: Math.min(sel.end, d) } : null
        })
      } catch (err) {
        if (isAbort(err)) return
        setChainError(err instanceof Error ? err.message : 'That step could not run.')
      } finally {
        if (runRef.current === controller) {
          runRef.current = null
          setBusy(null)
        }
      }
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
    // player.stop is stable; sourceStats is read only for the no-steps case.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, steps])

  useEffect(() => () => runRef.current?.abort(), [])

  const duration = result ? durationOf(result) : 0
  const peaksFor = useCallback((columns: number) => waveformPeaks(result?.channels ?? [], columns), [result])

  const togglePlay = () => {
    if (!result) return
    if (player.playing) {
      player.pause()
      return
    }
    if (selection && selection.end - selection.start > 0.01) player.play(result, selection.start, selection.end)
    else {
      const from = player.position()
      player.play(result, from >= duration - 0.01 ? 0 : from, duration)
    }
  }

  const seek = useCallback(
    (seconds: number) => {
      if (player.playing && result) player.play(result, seconds, duration)
      else player.seek(seconds)
      setTick((t) => t + 1)
    },
    [player, result, duration],
  )

  const updateStep = (id: number, op: AudioOp) => setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, op } : s)))
  const moveStep = (index: number, delta: number) =>
    setSteps((prev) => {
      const to = index + delta
      if (to < 0 || to >= prev.length) return prev
      const next = prev.slice()
      const [item] = next.splice(index, 1)
      next.splice(to, 0, item)
      return next
    })

  const exportWav = async () => {
    if (!result || !file) return
    setBusy({ label: 'Encoding WAV' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    try {
      const blob = wavBlob(result.channels, result.sampleRate, format)
      setBusy(null)
      await downloadNamed(blob, `${file.name.replace(/\.[^.]+$/, '')}-edited.wav`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not encode the WAV file.')
    } finally {
      setBusy(null)
    }
  }

  const exportBytes = result ? result.channels[0].length * result.channels.length * (format === 'pcm16' ? 2 : 4) : 0

  return (
    <ToolLayout title="Audio editor" lede="Volume, fades, speed, pitch, silence, channels, and WAV export.">
      <DropZone
        accept={AUDIO_ACCEPT}
        compact={Boolean(file)}
        label={file ? 'Open another file.' : 'Drop an audio or video file.'}
        hint="MP3, M4A, Ogg, Opus, FLAC and WAV, or a video's soundtrack, as far as this browser can decode them. The whole file is held in memory."
        onFiles={(files) => {
          const media = files.find(looksLikeMedia) ?? files[0]
          if (media) void take(media)
        }}
      />
      {error ? <p className="status-bad">{error}</p> : null}
      {!canPlayAudio() ? <p className="hint">This browser has no Web Audio, so previews cannot play.</p> : null}
      {busy && !file ? <Busy label={busy.label} fraction={busy.fraction} /> : null}

      {file && result ? (
        <div className="aud-stack">
          <section className="panel" aria-labelledby="aud-info">
            <h2 id="aud-info">File</h2>
            <dl className="aud-facts">
              <div>
                <dt>Name</dt>
                <dd className="aud-name">{file.name}</dd>
              </div>
              <div>
                <dt>Type</dt>
                <dd>
                  {file.format}
                  {file.mime ? ` · ${file.mime}` : ''}
                </dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{formatBytes(file.size)}</dd>
              </div>
              <div>
                <dt>Sample rate</dt>
                <dd>{file.audio.sampleRate.toLocaleString()} Hz</dd>
              </div>
              <div>
                <dt>Channels</dt>
                <dd>{describeChannels(file.audio.channels.length)}</dd>
              </div>
            </dl>
            <div className="table-wrap">
              <table className="data-table aud-levels">
                <caption className="visually-hidden">Levels before and after the steps</caption>
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">Original</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Duration</th>
                    <td>{formatClock(durationOf(file.audio))}</td>
                    <td>{formatClock(duration)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Peak</th>
                    <td>{sourceStats ? `${fmtDb(sourceStats.peakDb)} dBFS` : '…'}</td>
                    <td>{resultStats ? `${fmtDb(resultStats.peakDb)} dBFS` : '…'}</td>
                  </tr>
                  <tr>
                    <th scope="row">RMS</th>
                    <td>{sourceStats ? `${fmtDb(sourceStats.rmsDb)} dBFS` : '…'}</td>
                    <td>{resultStats ? `${fmtDb(resultStats.rmsDb)} dBFS` : '…'}</td>
                  </tr>
                  <tr>
                    <th scope="row">Loudness (approx.)</th>
                    <td>{sourceStats ? `${fmtDb(sourceStats.loudness)} LUFS` : '…'}</td>
                    <td>{resultStats ? `${fmtDb(resultStats.loudness)} LUFS` : '…'}</td>
                  </tr>
                  <tr>
                    <th scope="row">Format</th>
                    <td>
                      {file.audio.sampleRate} Hz · {describeChannels(file.audio.channels.length)}
                    </td>
                    <td>
                      {result.sampleRate} Hz · {describeChannels(result.channels.length)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="hint">
              Loudness is an approximate integrated LUFS (K-weighted, gated, every channel weighted equally). Use a
              dedicated meter when a delivery spec has to be met exactly.
            </p>
          </section>

          <section className="panel" aria-labelledby="aud-wave">
            <h2 id="aud-wave">Waveform</h2>
            <Waveform
              duration={duration}
              peaksFor={peaksFor}
              selection={selection}
              onSelect={setSelection}
              onSeek={seek}
              position={player.position}
              playing={player.playing}
              label="Waveform of the result"
            />
            <div className="row aud-transport">
              <button
                type="button"
                className="btn btn-primary"
                onClick={togglePlay}
                disabled={!canPlayAudio() || Boolean(busy)}
              >
                {player.playing ? 'Pause' : selection ? 'Play selection' : 'Play'}
              </button>
              <button type="button" className="btn" onClick={() => seek(0)} disabled={!canPlayAudio()}>
                Back to start
              </button>
              <span className="hint aud-time">
                {selection
                  ? `Selected ${selection.start.toFixed(2)}–${selection.end.toFixed(2)} s (${(selection.end - selection.start).toFixed(2)} s)`
                  : `Length ${formatClock(duration)} (${duration.toFixed(2)} s)`}
              </span>
            </div>
            <div className="row aud-range">
              <label className="field">
                <span>Selection start (s)</span>
                <input
                  type="number"
                  min={0}
                  max={duration}
                  step={0.01}
                  value={selection ? Number(selection.start.toFixed(3)) : ''}
                  placeholder="0"
                  onChange={(e) => {
                    const start = Math.max(0, Math.min(duration, Number(e.target.value)))
                    setSelection((sel) => ({ start, end: Math.max(start, sel?.end ?? duration) }))
                  }}
                />
              </label>
              <label className="field">
                <span>Selection end (s)</span>
                <input
                  type="number"
                  min={0}
                  max={duration}
                  step={0.01}
                  value={selection ? Number(selection.end.toFixed(3)) : ''}
                  placeholder={duration.toFixed(2)}
                  onChange={(e) => {
                    const end = Math.max(0, Math.min(duration, Number(e.target.value)))
                    setSelection((sel) => ({ start: Math.min(sel?.start ?? 0, end), end }))
                  }}
                />
              </label>
              <button type="button" className="btn" disabled={!selection} onClick={() => setSelection(null)}>
                Clear selection
              </button>
            </div>
            <p className="hint">
              Drag across the waveform to select. Click to move the playhead. Play previews the result, or just the
              selection.
            </p>
          </section>

          <section className="panel" aria-labelledby="aud-steps">
            <h2 id="aud-steps">Steps</h2>
            <p className="hint">
              Steps run top to bottom on the original file, so you can change or reorder them at any time. Trim and cut
              take the current selection when you add them.
            </p>
            <div className="row aud-add">
              <label className="field">
                <span>Add a step</span>
                <select value={addKind} onChange={(e) => setAddKind(e.target.value as AudioOpKind)}>
                  {KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {OP_LABELS[kind]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSteps((prev) => [...prev, { id: stepId++, op: defaultOp(addKind, selection, duration) }])
                  if (addKind === 'trim' || addKind === 'cut') setSelection(null)
                }}
              >
                Add
              </button>
            </div>
            {steps.length ? (
              <ol className="aud-steps">
                {steps.map((step, index) => (
                  <li key={step.id} className="aud-step">
                    <div className="aud-step-head">
                      <h3>
                        {index + 1}. {OP_LABELS[step.op.kind]}
                      </h3>
                      <div className="row">
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label={`Move step ${index + 1} up`}
                          disabled={index === 0}
                          onClick={() => moveStep(index, -1)}
                        >
                          <ArrowUp size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label={`Move step ${index + 1} down`}
                          disabled={index === steps.length - 1}
                          onClick={() => moveStep(index, 1)}
                        >
                          <ArrowDown size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label={`Remove step ${index + 1}`}
                          onClick={() => setSteps((prev) => prev.filter((s) => s.id !== step.id))}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <StepEditor
                      op={step.op}
                      onChange={(op) => updateStep(step.id, op)}
                      selection={selection}
                      maxTime={Math.max(duration, durationOf(file.audio))}
                    />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="hint">No steps yet. The result is the original file.</p>
            )}
            {busy && file ? <Busy label={busy.label} fraction={busy.fraction} /> : null}
            {chainError ? <p className="status-bad">{chainError}</p> : null}
          </section>

          <section className="panel" aria-labelledby="aud-export">
            <h2 id="aud-export">Export</h2>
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
                className="btn btn-primary"
                disabled={Boolean(busy)}
                onClick={() => void exportWav()}
              >
                Download WAV
              </button>
              <span className="hint">
                About {formatBytes(exportBytes + 58)} · {result.sampleRate} Hz ·{' '}
                {describeChannels(result.channels.length)}
              </span>
            </div>
            <p className="hint">
              MP3 export is not available: browsers have no built-in MP3 encoder. 16-bit WAV plays everywhere; 32-bit
              float keeps peaks above 0 dBFS from clipping.
            </p>
          </section>
        </div>
      ) : null}
    </ToolLayout>
  )
}
