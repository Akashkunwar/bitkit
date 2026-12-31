import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { formatClock } from '../../lib/media'
import { AUDIO_ACCEPT, decodeAudioFile, looksLikeMedia, type DecodedAudio } from '../../lib/audioDecode'
import { durationOf, frequencyToNote, mixToMono, waveformPeaks, type FreqScale } from '../../lib/audioDsp'
import type { ColormapId } from '../../lib/audioColormap'
import { isAbort, runAudioJob, type PitchResult, type SpectrogramResult } from '../../lib/audioJobs'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { Busy } from '../audio/Busy'
import { useThemeColors } from '../audio/useThemeColors'
import { drawPitchChart, drawSpectrogram, drawWaveImage, type WaveStyle } from './draw'
import { CopyImageButton } from '../../components/CopyImageButton'
import { showNumber } from '../../lib/numberStyle'

const TABS = ['wave', 'spectrogram', 'pitch'] as const
type Tab = (typeof TABS)[number]

const FFT_SIZES = [512, 1024, 2048, 4096, 8192]
const HOPS = [
  { value: 2, label: '1/2 window' },
  { value: 4, label: '1/4 window' },
  { value: 8, label: '1/8 window' },
]

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not make the PNG.'))), 'image/png'),
  )
}

function baseName(name: string) {
  return name.replace(/\.[^.]+$/, '') || 'audio'
}

function describeNote(freq: number, a4: number) {
  const note = frequencyToNote(freq, a4)
  if (!note) return '—'
  const cents = note.cents === 0 ? '±0' : note.cents > 0 ? `+${note.cents}` : `${note.cents}`
  return `${note.label} ${cents} cents`
}

export default function SpectrumTool() {
  const [file, setFile] = useState<DecodedAudio | null>(null)
  const [mono, setMono] = useState<Float32Array | null>(null)
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'wave')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<{ label: string; fraction?: number } | null>(null)
  const colors = useThemeColors()

  // Waveform image
  const [waveWidth, setWaveWidth] = useState(1200)
  const [waveHeight, setWaveHeight] = useState(240)
  const [waveStyle, setWaveStyle] = useState<WaveStyle>('mirrored')
  const [waveColor, setWaveColor] = useState('#1c5e41')
  const [waveBg, setWaveBg] = useState('#ffffff')
  const [transparent, setTransparent] = useState(true)
  const [barWidth, setBarWidth] = useState(4)
  const [barGap, setBarGap] = useState(2)
  const [previewExport, setPreviewExport] = useState(false)
  const waveCanvas = useRef<HTMLCanvasElement>(null)

  // Spectrogram
  const [fftSize, setFftSize] = useState(2048)
  const [hopDiv, setHopDiv] = useState(4)
  const [scale, setScale] = useState<FreqScale>('log')
  const [rangeDb, setRangeDb] = useState(90)
  const [colormap, setColormap] = useState<ColormapId>('magma')
  const [specWidth, setSpecWidth] = useState(1000)
  const [specHeight, setSpecHeight] = useState(400)
  const [spec, setSpec] = useState<{ key: string; result: SpectrogramResult } | null>(null)
  const specCanvas = useRef<HTMLCanvasElement>(null)

  // Pitch
  const [a4, setA4] = useState(440)
  const [minFreq, setMinFreq] = useState(60)
  const [maxFreq, setMaxFreq] = useState(1500)
  const [pitch, setPitch] = useState<{ key: string; result: PitchResult } | null>(null)
  const pitchCanvas = useRef<HTMLCanvasElement>(null)
  const pitchWrap = useRef<HTMLDivElement>(null)
  const [pitchWidth, setPitchWidth] = useState(640)

  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  const take = async (next: File) => {
    setError(null)
    if (!looksLikeMedia(next)) {
      setError('That is not an audio or video file.')
      return
    }
    abortRef.current?.abort()
    setBusy({ label: `Decoding ${next.name}` })
    try {
      const decoded = await decodeAudioFile(next)
      setFile(decoded)
      setMono(mixToMono(decoded.audio.channels))
      setSpec(null)
      setPitch(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.')
    } finally {
      setBusy(null)
    }
  }

  useHandoff((payload) => {
    const media = payload.files?.find(looksLikeMedia) ?? payload.files?.[0]
    if (media) void take(media)
  })

  const duration = file ? durationOf(file.audio) : 0
  const sampleRate = file?.audio.sampleRate ?? 44100

  /* ---- waveform image ---- */
  const columns = waveStyle === 'bars' ? Math.max(1, Math.floor((waveWidth + barGap) / (barWidth + barGap))) : waveWidth
  const peaks = useMemo(() => (file ? waveformPeaks(file.audio.channels, columns) : null), [file, columns])

  useEffect(() => {
    const canvas = waveCanvas.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !peaks || tab !== 'wave') return
    canvas.width = waveWidth
    canvas.height = waveHeight
    drawWaveImage(ctx, peaks, {
      width: waveWidth,
      height: waveHeight,
      style: waveStyle,
      color: previewExport ? waveColor : colors.accent,
      background: previewExport ? (transparent ? null : waveBg) : colors.sunken,
      barWidth,
      barGap,
    })
  }, [
    peaks,
    tab,
    waveWidth,
    waveHeight,
    waveStyle,
    waveColor,
    waveBg,
    transparent,
    barWidth,
    barGap,
    previewExport,
    colors,
  ])

  const drawWave = async () => {
    if (!peaks) return null
    const canvas = document.createElement('canvas')
    canvas.width = waveWidth
    canvas.height = waveHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    drawWaveImage(ctx, peaks, {
      width: waveWidth,
      height: waveHeight,
      style: waveStyle,
      color: waveColor,
      background: transparent ? null : waveBg,
      barWidth,
      barGap,
    })
    return canvasBlob(canvas)
  }

  const exportWave = async () => {
    const png = await drawWave()
    if (file && png) await downloadNamed(png, `${baseName(file.name)}-waveform.png`)
  }

  /* ---- spectrogram ---- */
  const specKey = JSON.stringify({ f: file?.name, size: file?.size, fftSize, hopDiv, specWidth })
  const specResult = spec && spec.key === specKey ? spec.result : null

  useEffect(() => {
    if (tab !== 'spectrogram' || !file || !mono || specResult) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      abortRef.current?.abort()
      abortRef.current = controller
      setBusy({ label: 'Spectrogram', fraction: 0 })
      try {
        const result = await runAudioJob(
          {
            type: 'spectrogram',
            channel: mono,
            sampleRate: file.audio.sampleRate,
            fftSize,
            hop: Math.max(1, Math.round(fftSize / hopDiv)),
            columns: specWidth,
          },
          (p) => setBusy({ label: p.label, fraction: p.fraction }),
          controller.signal,
        )
        setSpec({ key: specKey, result })
      } catch (err) {
        if (!isAbort(err)) setError(err instanceof Error ? err.message : 'Could not analyse that file.')
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
          setBusy(null)
        }
      }
    }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [tab, file, mono, fftSize, hopDiv, specWidth, specKey, specResult])

  const specColors = useMemo(() => ({ background: colors.surface, text: colors.ink, tick: colors.muted }), [colors])

  useEffect(() => {
    const canvas = specCanvas.current
    if (!canvas || !specResult || tab !== 'spectrogram') return
    drawSpectrogram(canvas, {
      result: specResult,
      sampleRate,
      fftSize,
      duration,
      plotHeight: specHeight,
      scale,
      rangeDb,
      colormap,
      colors: specColors,
    })
  }, [specResult, tab, sampleRate, fftSize, duration, specHeight, scale, rangeDb, colormap, specColors])

  const drawSpec = async () => {
    if (!specResult) return null
    const canvas = document.createElement('canvas')
    drawSpectrogram(canvas, {
      result: specResult,
      sampleRate,
      fftSize,
      duration,
      plotHeight: specHeight,
      scale,
      rangeDb,
      colormap,
      colors: { background: '#000000', text: '#e6e6e6', tick: '#9a9a9a' },
    })
    return canvasBlob(canvas)
  }

  const exportSpec = async () => {
    const png = await drawSpec()
    if (file && png) await downloadNamed(png, `${baseName(file.name)}-spectrogram.png`)
  }

  /* ---- pitch ---- */
  const pitchKey = JSON.stringify({ f: file?.name, size: file?.size, minFreq, maxFreq })
  const pitchResult = pitch && pitch.key === pitchKey ? pitch.result : null

  const analysePitch = async () => {
    if (!file || !mono) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setBusy({ label: 'Pitch', fraction: 0 })
    try {
      const result = await runAudioJob(
        {
          type: 'pitch',
          channel: mono,
          sampleRate: file.audio.sampleRate,
          minFreq: Math.max(20, Math.min(minFreq, maxFreq / 2)),
          maxFreq: Math.max(maxFreq, minFreq * 2),
          step: Math.max(0.01, duration / 3000),
        },
        (p) => setBusy({ label: p.label, fraction: p.fraction }),
        controller.signal,
      )
      setPitch({ key: pitchKey, result })
    } catch (err) {
      if (!isAbort(err)) setError(err instanceof Error ? err.message : 'Could not analyse the pitch.')
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setBusy(null)
      }
    }
  }

  useEffect(() => {
    const el = pitchWrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setPitchWidth(Math.max(240, Math.floor(el.clientWidth))))
    observer.observe(el)
    return () => observer.disconnect()
  }, [tab, pitchResult])

  useEffect(() => {
    const canvas = pitchCanvas.current
    if (!canvas || !pitchResult || tab !== 'pitch') return
    canvas.style.width = `${pitchWidth}px`
    canvas.style.height = '260px'
    drawPitchChart(canvas, {
      times: pitchResult.times,
      freqs: pitchResult.freqs,
      duration,
      width: pitchWidth,
      height: 260,
      a4,
      colors: { text: colors.muted, grid: colors.line, line: colors.accent, background: colors.surface },
    })
  }, [pitchResult, tab, duration, pitchWidth, a4, colors])

  const pitchSummary = useMemo(() => {
    if (!pitchResult) return null
    const voiced = [...pitchResult.freqs].filter((f) => Number.isFinite(f)).sort((a, b) => a - b)
    const median = voiced.length ? voiced[Math.floor(voiced.length / 2)] : 0
    return {
      median,
      low: voiced.length ? voiced[Math.floor(voiced.length * 0.05)] : 0,
      high: voiced.length ? voiced[Math.ceil(voiced.length * 0.95) - 1] : 0,
      voicedShare: pitchResult.freqs.length ? voiced.length / pitchResult.freqs.length : 0,
    }
  }, [pitchResult])

  return (
    <ToolLayout title="Spectrogram" lede="Waveform and spectrogram images, with the main pitch.">
      <DropZone
        accept={AUDIO_ACCEPT}
        compact={Boolean(file)}
        label={file ? 'Open another file.' : 'Drop an audio or video file.'}
        hint="Long files take a moment."
        onFiles={(files) => {
          const media = files.find(looksLikeMedia) ?? files[0]
          if (media) void take(media)
        }}
      />
      <ErrorText>{error}</ErrorText>
      {busy ? <Busy label={busy.label} fraction={busy.fraction} /> : null}

      {file ? (
        <div className="aud-stack">
          <p className="hint">
            {file.name} · {file.format} · {formatBytes(file.size)} · {formatClock(duration)} ·{' '}
            {showNumber(file.audio.sampleRate)} Hz ·{' '}
            {file.audio.channels.length === 1 ? 'mono' : `${file.audio.channels.length} channels`}
          </p>
          <Segmented
            label="View"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'wave', label: 'Waveform image' },
              { value: 'spectrogram', label: 'Spectrogram' },
              { value: 'pitch', label: 'Pitch' },
            ]}
          />

          {tab === 'wave' ? (
            <section className="panel" aria-labelledby="spec-wave">
              <h2 id="spec-wave">Waveform image</h2>
              <div className="spec-canvas-wrap">
                <canvas ref={waveCanvas} className="spec-canvas" role="img" aria-label={`Waveform of ${file.name}`} />
              </div>
              <div className="grid-2 grid-fields">
                <NumberSlider
                  label="Width"
                  suffix="px"
                  value={waveWidth}
                  min={200}
                  max={4000}
                  step={10}
                  onChange={(v) => setWaveWidth(Math.max(50, Math.round(v)))}
                />
                <NumberSlider
                  label="Height"
                  suffix="px"
                  value={waveHeight}
                  min={40}
                  max={1200}
                  step={10}
                  onChange={(v) => setWaveHeight(Math.max(20, Math.round(v)))}
                />
              </div>
              <Segmented
                label="Style"
                value={waveStyle}
                onChange={setWaveStyle}
                options={[
                  { value: 'mirrored', label: 'Mirrored' },
                  { value: 'bars', label: 'Bars' },
                ]}
              />
              {waveStyle === 'bars' ? (
                <div className="grid-2 grid-fields">
                  <NumberSlider
                    label="Bar width"
                    suffix="px"
                    value={barWidth}
                    min={1}
                    max={20}
                    onChange={(v) => setBarWidth(Math.max(1, Math.round(v)))}
                  />
                  <NumberSlider
                    label="Gap"
                    suffix="px"
                    value={barGap}
                    min={0}
                    max={20}
                    onChange={(v) => setBarGap(Math.max(0, Math.round(v)))}
                  />
                </div>
              ) : null}
              <div className="row spec-colors">
                <label className="field spec-color">
                  <span>Wave colour</span>
                  <input type="color" value={waveColor} onChange={(e) => setWaveColor(e.target.value)} />
                </label>
                <label className="field spec-color">
                  <span>Background</span>
                  <input
                    type="color"
                    value={waveBg}
                    disabled={transparent}
                    onChange={(e) => setWaveBg(e.target.value)}
                  />
                </label>
                <label className="switch">
                  <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
                  Transparent background
                </label>
                <label className="switch">
                  <input type="checkbox" checked={previewExport} onChange={(e) => setPreviewExport(e.target.checked)} />
                  Preview with these colours
                </label>
              </div>
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => void exportWave()}>
                  {' '}
                  Download PNG{' '}
                </button>
                <CopyImageButton image={drawWave} />
                <span className="hint">
                  {waveWidth} × {waveHeight} px
                </span>
              </div>
              <p className="hint">The preview follows the app theme. The PNG uses the colours you pick.</p>
            </section>
          ) : null}

          {tab === 'spectrogram' ? (
            <section className="panel" aria-labelledby="spec-spec">
              <h2 id="spec-spec">Spectrogram</h2>
              <div className="spec-canvas-wrap">
                <canvas
                  ref={specCanvas}
                  className="spec-canvas"
                  role="img"
                  aria-label={`Spectrogram of ${file.name}, time across, frequency up`}
                />
              </div>
              <div className="grid-2 grid-fields">
                <label className="field">
                  <span>Window size</span>
                  <select value={fftSize} onChange={(e) => setFftSize(Number(e.target.value))}>
                    {FFT_SIZES.map((n) => (
                      <option key={n} value={n}>
                        {n} samples ({((n / sampleRate) * 1000).toFixed(0)} ms)
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Hop</span>
                  <select value={hopDiv} onChange={(e) => setHopDiv(Number(e.target.value))}>
                    {HOPS.map((h) => (
                      <option key={h.value} value={h.value}>
                        {h.label} ({Math.round(fftSize / h.value)} samples)
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid-2 grid-fields">
                <Segmented
                  label="Frequency axis"
                  value={scale}
                  onChange={setScale}
                  options={[
                    { value: 'linear', label: 'Linear' },
                    { value: 'log', label: 'Log' },
                  ]}
                />
                <Segmented
                  label="Colours"
                  value={colormap}
                  onChange={setColormap}
                  options={[
                    { value: 'magma', label: 'Magma' },
                    { value: 'viridis', label: 'Viridis' },
                  ]}
                />
              </div>
              <NumberSlider
                label="Range shown"
                suffix="dB"
                value={rangeDb}
                min={30}
                max={140}
                step={5}
                onChange={(v) => setRangeDb(Math.max(10, v))}
              />
              <div className="grid-2 grid-fields">
                <NumberSlider
                  label="Image width"
                  suffix="px"
                  value={specWidth}
                  min={300}
                  max={3000}
                  step={50}
                  onChange={(v) => setSpecWidth(Math.max(100, Math.round(v)))}
                />
                <NumberSlider
                  label="Image height"
                  suffix="px"
                  value={specHeight}
                  min={150}
                  max={1500}
                  step={10}
                  onChange={(v) => setSpecHeight(Math.max(50, Math.round(v)))}
                />
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!specResult}
                  onClick={() => void exportSpec()}
                >
                  {' '}
                  Download PNG{' '}
                </button>
                <CopyImageButton image={specResult ? drawSpec : null} />
                {specResult ? (
                  <span className="hint">
                    {showNumber(specResult.frames)} frames · hop {specResult.hop} samples
                  </span>
                ) : null}
              </div>
              <p className="hint">
                Hann window, 0 dB is full scale. A larger window separates close frequencies; a smaller one shows quick
                changes. On long files the hop grows so there are at most four frames per pixel column. The PNG has a
                black background with light labels.
              </p>
            </section>
          ) : null}

          {tab === 'pitch' ? (
            <section className="panel" aria-labelledby="spec-pitch">
              <h2 id="spec-pitch">Pitch</h2>
              <div className="grid-3">
                <NumberSlider
                  label="A4 tuning"
                  suffix="Hz"
                  value={a4}
                  min={400}
                  max={480}
                  step={0.5}
                  onChange={(v) => setA4(v > 0 ? v : 440)}
                />
                <NumberSlider
                  label="Lowest"
                  suffix="Hz"
                  value={minFreq}
                  min={30}
                  max={500}
                  step={5}
                  onChange={(v) => setMinFreq(Math.max(20, v))}
                />
                <NumberSlider
                  label="Highest"
                  suffix="Hz"
                  value={maxFreq}
                  min={200}
                  max={4000}
                  step={50}
                  onChange={(v) => setMaxFreq(Math.max(40, v))}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={Boolean(busy)}
                onClick={() => void analysePitch()}
              >
                {pitchResult ? 'Analyse again' : 'Find pitch'}
              </button>
              {pitchResult && pitchSummary ? (
                <>
                  <div className="stat-grid spec-stats">
                    <div className="stat" data-tone="accent">
                      <span className="stat-label">Dominant frequency</span>
                      <span className="stat-value">{pitchResult.dominant.toFixed(1)} Hz</span>
                      <span className="hint">{describeNote(pitchResult.dominant, a4)}</span>
                    </div>
                    <div className="stat">
                      <span className="stat-label">Median pitch</span>
                      <span className="stat-value">
                        {pitchSummary.median ? `${pitchSummary.median.toFixed(1)} Hz` : '—'}
                      </span>
                      <span className="hint">{pitchSummary.median ? describeNote(pitchSummary.median, a4) : ''}</span>
                    </div>
                    <div className="stat">
                      <span className="stat-label">Range (5–95%)</span>
                      <span className="stat-value">
                        {pitchSummary.low ? `${frequencyToNote(pitchSummary.low, a4)?.label}–` : '—'}
                        {pitchSummary.high ? frequencyToNote(pitchSummary.high, a4)?.label : ''}
                      </span>
                    </div>
                    <div className="stat">
                      <span className="stat-label">Pitched</span>
                      <span className="stat-value">{Math.round(pitchSummary.voicedShare * 100)}%</span>
                      <span className="hint">of the time</span>
                    </div>
                  </div>
                  <div ref={pitchWrap} className="spec-pitch-wrap">
                    <canvas
                      ref={pitchCanvas}
                      role="img"
                      aria-label={`Pitch over time. Median ${pitchSummary.median.toFixed(0)} Hz.`}
                    />
                  </div>
                </>
              ) : null}
              <p className="hint">
                The dominant frequency is the strongest peak in the average spectrum. The pitch track uses YIN, which
                follows one voice or instrument; chords and noisy passages show as gaps.
              </p>
            </section>
          ) : null}
        </div>
      ) : null}
    </ToolLayout>
  )
}
