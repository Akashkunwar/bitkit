import { describe, expect, it } from 'vitest'
import {
  applyChain,
  applyFades,
  applyGain,
  audioStats,
  changeSpeed,
  changeTempo,
  cutAudio,
  dbToGain,
  dominantFrequency,
  fadeGain,
  fft,
  frameSpectrum,
  freqToFraction,
  frequencyToNote,
  gainToDb,
  hannWindow,
  integratedLoudness,
  joinClips,
  joinedFrames,
  logTicks,
  niceTicks,
  normalizePeak,
  paintSpectrogram,
  peakLevel,
  pitchShift,
  remapChannels,
  removeSilence,
  resampleAudio,
  resampleChannel,
  reverseAudio,
  rmsLevel,
  trimAudio,
  waveformPeaks,
  yinPitch,
  type AudioData,
} from '../lib/audioDsp'
import { colormapAt, colormapLut } from '../lib/audioColormap'
import { decodeWav, encodeWav } from '../lib/wav'
import { wavBytes } from '../lib/naturalSpeech/wav'
import { sniffFormat, sniffSampleRate } from '../lib/audioDecode'
import { handleAudioJob } from '../lib/audioJobs'
import {
  binauralFrequencies,
  dtmfFrequencies,
  dtmfTokens,
  renderDtmf,
  renderSweep,
  sweepFrequencyAt,
  sweepPhaseAt,
  waveSample,
  BINAURAL_PRESETS,
} from '../lib/beatTones'

function sine(freq: number, seconds: number, rate: number, amp = 1): Float32Array {
  const n = Math.round(seconds * rate)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i += 1) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / rate)
  return out
}

function mono(channel: Float32Array, rate: number): AudioData {
  return { sampleRate: rate, channels: [channel] }
}

/** Frequency of the strongest bin, via the library FFT, on a centred slice. */
function peakFreq(channel: Float32Array, rate: number, size = 8192): number {
  const start = Math.max(0, Math.floor(channel.length / 2 - size / 2))
  const mags = frameSpectrum(channel, start, hannWindow(size))
  return dominantFrequency(mags, rate, size)
}

describe('wav', () => {
  it('writes a 16-bit PCM header with exact fields and samples', () => {
    const bytes = encodeWav([Float32Array.of(0, 0.5, -1), Float32Array.of(1, -0.5, 0)], 8000, 'pcm16')
    const view = new DataView(bytes.buffer)
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF')
    expect(view.getUint32(4, true)).toBe(bytes.length - 8)
    expect(view.getUint16(20, true)).toBe(1)
    expect(view.getUint16(22, true)).toBe(2)
    expect(view.getUint32(24, true)).toBe(8000)
    expect(view.getUint32(28, true)).toBe(32000)
    expect(view.getUint16(32, true)).toBe(4)
    expect(view.getUint16(34, true)).toBe(16)
    expect(view.getUint32(40, true)).toBe(12)
    expect(bytes.length).toBe(44 + 12)
    // Interleaved L R L R: 0, 32767, 16383, -16384, -32768, 0
    expect([0, 1, 2, 3, 4, 5].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, 16383, -16384, -32768, 0])
  })

  it('writes 32-bit float with a fact chunk and reads it back exactly', () => {
    const left = Float32Array.of(0.25, -0.75, 1.5)
    const bytes = encodeWav([left], 44100, 'float32')
    const view = new DataView(bytes.buffer)
    expect(view.getUint16(20, true)).toBe(3)
    expect(view.getUint16(34, true)).toBe(32)
    expect(String.fromCharCode(...bytes.slice(38, 42))).toBe('fact')
    expect(view.getUint32(46, true)).toBe(3)
    expect(bytes.length).toBe(58 + 12)
    const back = decodeWav(bytes)
    expect(back.sampleRate).toBe(44100)
    expect([...back.channels[0]]).toEqual([0.25, -0.75, 1.5])
  })

  it('round-trips 16-bit stereo within one quantisation step', () => {
    const left = sine(440, 0.01, 8000, 0.8)
    const right = sine(220, 0.01, 8000, -0.3)
    const back = decodeWav(encodeWav([left, right], 8000))
    expect(back.channels.length).toBe(2)
    for (let i = 0; i < left.length; i += 1) {
      expect(Math.abs(back.channels[0][i] - left[i])).toBeLessThan(1 / 16384)
      expect(Math.abs(back.channels[1][i] - right[i])).toBeLessThan(1 / 16384)
    }
  })

  it('decodes 24-bit and 8-bit PCM', () => {
    const make = (bits: number, payload: number[]) => {
      const data = Uint8Array.from(payload)
      const buf = new Uint8Array(44 + data.length)
      const v = new DataView(buf.buffer)
      buf.set(
        [...'RIFF'].map((c) => c.charCodeAt(0)),
        0,
      )
      v.setUint32(4, 36 + data.length, true)
      buf.set(
        [...'WAVEfmt '].map((c) => c.charCodeAt(0)),
        8,
      )
      v.setUint32(16, 16, true)
      v.setUint16(20, 1, true)
      v.setUint16(22, 1, true)
      v.setUint32(24, 22050, true)
      v.setUint16(34, bits, true)
      buf.set(
        [...'data'].map((c) => c.charCodeAt(0)),
        36,
      )
      v.setUint32(40, data.length, true)
      buf.set(data, 44)
      return buf
    }
    // 24-bit: 0x400000 = 0.5, 0xC00000 = -0.5
    const d24 = decodeWav(make(24, [0x00, 0x00, 0x40, 0x00, 0x00, 0xc0]))
    expect([...d24.channels[0]]).toEqual([0.5, -0.5])
    expect(d24.sampleRate).toBe(22050)
    const d8 = decodeWav(make(8, [128, 192, 0]))
    expect([...d8.channels[0]]).toEqual([0, 0.5, -1])
  })

  it('keeps the speech encoder byte-identical through the shared encoder', () => {
    const bytes = wavBytes(Float32Array.of(0, 0.5, -1))
    expect(bytes.length).toBe(50)
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(24, true)).toBe(24000)
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)]).toEqual([0, 16383, -32768])
  })
})

describe('format sniffing', () => {
  it('reads sample rates from FLAC, MP3, Ogg and MP4 headers', () => {
    const flac = new Uint8Array(42)
    flac.set([0x66, 0x4c, 0x61, 0x43])
    // 44100 = 0xAC44 -> 20 bits 0x0AC44
    flac[18] = 0x0a
    flac[19] = 0xc4
    flac[20] = 0x40
    expect(sniffSampleRate(flac)).toBe(44100)
    expect(sniffFormat(flac)).toBe('FLAC')

    // MPEG-1 Layer III, 128 kbps, 48 kHz: FF FB 94
    expect(sniffSampleRate(Uint8Array.of(0xff, 0xfb, 0x94, 0x00, 0, 0))).toBe(48000)
    // MPEG-2: FF F3, rate index 0 -> 22050
    expect(sniffSampleRate(Uint8Array.of(0xff, 0xf3, 0x90, 0x00, 0, 0))).toBe(22050)
    expect(sniffFormat(Uint8Array.of(0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0))).toBe('MP3')

    const opus = new TextEncoder().encode('OggS\u0000\u0002________________________OpusHead')
    expect(sniffSampleRate(opus)).toBe(48000)
    expect(sniffFormat(opus)).toBe('Ogg Opus')

    const vorbis = new Uint8Array(64)
    vorbis.set(new TextEncoder().encode('OggS'))
    vorbis.set(new TextEncoder().encode('\u0001vorbis'), 28)
    new DataView(vorbis.buffer).setUint32(28 + 12, 32000, true)
    expect(sniffSampleRate(vorbis)).toBe(32000)

    const mp4 = new Uint8Array(80)
    mp4.set(new TextEncoder().encode('\u0000\u0000\u0000\u0018ftypM4A '))
    mp4.set(new TextEncoder().encode('mp4a'), 40)
    mp4[40 + 28] = 0xac
    mp4[40 + 29] = 0x44
    expect(sniffSampleRate(mp4)).toBe(44100)
    expect(sniffFormat(mp4)).toBe('M4A (AAC)')
    expect(sniffFormat(encodeWav([Float32Array.of(0)], 8000))).toBe('WAV')
  })
})

describe('levels and loudness', () => {
  it('converts between dB and gain', () => {
    expect(dbToGain(-6)).toBeCloseTo(0.501187, 5)
    expect(gainToDb(0.5)).toBeCloseTo(-6.0206, 3)
    expect(gainToDb(0)).toBe(-Infinity)
  })

  it('measures peak and RMS of a sine', () => {
    const audio = mono(sine(1000, 1, 48000, 0.5), 48000)
    expect(peakLevel(audio)).toBeCloseTo(0.5, 3)
    expect(rmsLevel(audio)).toBeCloseTo(0.5 / Math.SQRT2, 3)
    const stats = audioStats(audio)
    expect(stats.peakDb).toBeCloseTo(-6.02, 1)
    expect(stats.rmsDb).toBeCloseTo(-9.03, 1)
  })

  it('reads a full-scale 1 kHz sine in one channel as about -3 LUFS', () => {
    // BS.1770: a 0 dBFS 997 Hz sine in one channel reads -3.01 LUFS.
    expect(integratedLoudness(mono(sine(997, 2, 48000), 48000))).toBeCloseTo(-3.01, 1)
    expect(integratedLoudness(mono(sine(997, 2, 44100, 0.1), 44100))).toBeCloseTo(-23.01, 1)
    // Stereo with the same tone in both channels is 3 dB louder.
    const s = sine(997, 2, 48000, 0.1)
    expect(integratedLoudness({ sampleRate: 48000, channels: [s, s] })).toBeCloseTo(-20.0, 1)
    expect(integratedLoudness(mono(new Float32Array(48000), 48000))).toBe(-Infinity)
  })
})

describe('edit operations', () => {
  const ramp = mono(
    Float32Array.from({ length: 10 }, (_, i) => i / 10),
    10,
  )

  it('trims and cuts by seconds', () => {
    expect([...trimAudio(ramp, 0.2, 0.5).channels[0]].map((v) => Math.round(v * 10))).toEqual([2, 3, 4])
    expect([...cutAudio(ramp, 0.2, 0.5).channels[0]].map((v) => Math.round(v * 10))).toEqual([0, 1, 5, 6, 7, 8, 9])
    // Reversed range and out-of-bounds clamp.
    expect(trimAudio(ramp, 0.5, 0.2).channels[0].length).toBe(3)
    expect(trimAudio(ramp, -1, 99).channels[0].length).toBe(10)
  })

  it('applies gain, reverse and peak normalisation', () => {
    expect(applyGain(mono(Float32Array.of(0.5), 1), -6.0206).channels[0][0]).toBeCloseTo(0.25, 4)
    expect([...reverseAudio(mono(Float32Array.of(1, 2, 3), 1)).channels[0]]).toEqual([3, 2, 1])
    const norm = normalizePeak(mono(Float32Array.of(0.1, -0.25), 1), -6.0206)
    expect(norm.channels[0][1]).toBeCloseTo(-0.5, 4)
    expect(norm.channels[0][0]).toBeCloseTo(0.2, 4)
    expect([...normalizePeak(mono(new Float32Array(3), 1), 0).channels[0]]).toEqual([0, 0, 0])
  })

  it('shapes fades with the three curves', () => {
    expect(fadeGain(0.5, 'linear')).toBe(0.5)
    expect(fadeGain(0.5, 'equal-power')).toBeCloseTo(Math.SQRT1_2, 6)
    expect(fadeGain(0.5, 'exponential')).toBeCloseTo(0.031623, 5)
    expect(fadeGain(0, 'exponential')).toBe(0)
    expect(fadeGain(1, 'exponential')).toBe(1)
    const ones = mono(new Float32Array(10).fill(1), 10)
    const faded = applyFades(ones, 0.4, 0.2, 'linear').channels[0]
    expect([...faded].map((v) => Number(v.toFixed(2)))).toEqual([0, 0.25, 0.5, 0.75, 1, 1, 1, 1, 0.5, 0])
  })

  it('removes long silences and keeps padding', () => {
    const rate = 1000
    const tone = new Float32Array(1000).fill(0.5)
    const quiet = new Float32Array(1000)
    const signal = new Float32Array(3000)
    signal.set(tone, 0)
    signal.set(quiet, 1000)
    signal.set(tone, 2000)
    const out = removeSilence(mono(signal, rate), { thresholdDb: -40, minSilence: 0.5, padding: 0.1 })
    expect(out.channels[0].length).toBe(2200)
    expect(out.channels[0][1099]).toBe(0)
    expect(out.channels[0][1200]).toBe(0.5)
    // A gap shorter than the minimum stays.
    const kept = removeSilence(mono(signal, rate), { thresholdDb: -40, minSilence: 1.5, padding: 0.1 })
    expect(kept.channels[0].length).toBe(3000)
  })

  it('remaps channels', () => {
    const stereo: AudioData = { sampleRate: 1, channels: [Float32Array.of(1, 0), Float32Array.of(0, -1)] }
    expect([...remapChannels(stereo, 'mono').channels[0]]).toEqual([0.5, -0.5])
    expect(remapChannels(stereo, 'swap').channels.map((c) => [...c])).toEqual([
      [0, -1],
      [1, 0],
    ])
    expect(remapChannels(stereo, 'left').channels.map((c) => [...c])).toEqual([[1, 0]])
    expect(remapChannels(stereo, 'right').channels.map((c) => [...c])).toEqual([[0, -1]])
    expect(remapChannels(mono(Float32Array.of(0.3), 1), 'stereo').channels.length).toBe(2)
  })

  it('runs an ordered chain', () => {
    const out = applyChain(ramp, [
      { kind: 'trim', start: 0.1, end: 0.4 },
      { kind: 'reverse' },
      { kind: 'gain', db: 20 * Math.log10(2) },
    ])
    expect([...out.channels[0]].map((v) => Number(v.toFixed(3)))).toEqual([0.6, 0.4, 0.2])
  })
})

describe('resampling, speed, tempo and pitch', () => {
  it('passes samples through at ratio 1 and keeps a sine through 48k -> 44.1k', () => {
    const input = sine(1000, 0.5, 48000, 0.8)
    expect(resampleChannel(input, 1)).toEqual(input)
    const out = resampleAudio(mono(input, 48000), 44100)
    expect(out.sampleRate).toBe(44100)
    expect(out.channels[0].length).toBe(22050)
    expect(peakFreq(out.channels[0], 44100)).toBeCloseTo(1000, 0)
    // Amplitude in the middle stays within 1%.
    const mid = out.channels[0].subarray(5000, 15000)
    expect(Math.max(...mid)).toBeGreaterThan(0.79)
    expect(Math.max(...mid)).toBeLessThan(0.81)
  })

  it('filters before downsampling so a tone above the new Nyquist disappears', () => {
    const out = resampleChannel(sine(6000, 0.5, 44100), 8000 / 44100)
    const middle = out.subarray(500, 3500)
    expect(Math.max(...middle.map(Math.abs))).toBeLessThan(0.02)
  })

  it('changes speed like a tape: half the length, double the pitch', () => {
    const out = changeSpeed(mono(sine(440, 1, 44100), 44100), 2)
    expect(out.channels[0].length).toBe(22050)
    expect(peakFreq(out.channels[0], 44100)).toBeCloseTo(880, -1)
  })

  it('changes tempo with WSOLA and keeps the pitch', () => {
    const src = mono(sine(440, 1, 44100, 0.5), 44100)
    const fast = changeTempo(src, 2)
    expect(fast.channels[0].length).toBe(22050)
    expect(Math.abs(peakFreq(fast.channels[0], 44100) - 440)).toBeLessThan(3)
    const slow = changeTempo(src, 0.5)
    expect(slow.channels[0].length).toBe(88200)
    expect(Math.abs(peakFreq(slow.channels[0], 44100) - 440)).toBeLessThan(3)
    // Overlap-add keeps the level steady.
    const body = slow.channels[0].subarray(10000, 80000)
    expect(Math.max(...body)).toBeGreaterThan(0.45)
    expect(Math.max(...body)).toBeLessThan(0.55)
  })

  it('shifts pitch by semitones and keeps the length', () => {
    const src = mono(sine(440, 1, 44100, 0.5), 44100)
    const up = pitchShift(src, 12)
    expect(up.channels[0].length).toBe(44100)
    expect(Math.abs(peakFreq(up.channels[0], 44100) - 880)).toBeLessThan(6)
    const down = pitchShift(src, -5)
    expect(down.channels[0].length).toBe(44100)
    expect(Math.abs(peakFreq(down.channels[0], 44100) - 440 * 2 ** (-5 / 12))).toBeLessThan(3)
  })
})

describe('joining', () => {
  it('counts frames for gaps and crossfades', () => {
    expect(joinedFrames([100, 200, 50], 'gap', 10)).toBe(370)
    expect(joinedFrames([100, 200, 50], 'crossfade', 80)).toBe(100 + 200 - 80 + 50 - 50)
    expect(joinedFrames([], 'gap', 10)).toBe(0)
  })

  it('joins with a silent gap and an equal-power crossfade', () => {
    const a = mono(new Float32Array(4).fill(1), 4)
    const b = mono(new Float32Array(4).fill(1), 4)
    const options = {
      mode: 'gap' as const,
      seconds: 0.5,
      sampleRate: 4,
      channelCount: 1 as const,
      normalizeDb: null,
      fadeIn: 0,
      fadeOut: 0,
    }
    expect([...joinClips([a, b], options).channels[0]]).toEqual([1, 1, 1, 1, 0, 0, 1, 1, 1, 1])
    const x = joinClips([a, b], { ...options, mode: 'crossfade', seconds: 0.5 }).channels[0]
    expect(x.length).toBe(6)
    // Equal power: cos and sin of the same angle; both 1 so the sum is cos + sin.
    expect(x[2]).toBeCloseTo(Math.cos(Math.PI / 8) + Math.sin(Math.PI / 8), 5)
    expect(x[3]).toBeCloseTo(Math.cos((3 * Math.PI) / 8) + Math.sin((3 * Math.PI) / 8), 5)
  })

  it('conforms rate and channels before joining', () => {
    const a: AudioData = { sampleRate: 8000, channels: [new Float32Array(800), new Float32Array(800)] }
    const b = mono(new Float32Array(1600), 16000)
    const out = joinClips([a, b], {
      mode: 'gap',
      seconds: 0,
      sampleRate: 16000,
      channelCount: 2,
      normalizeDb: -1,
      fadeIn: 0,
      fadeOut: 0,
    })
    expect(out.sampleRate).toBe(16000)
    expect(out.channels.length).toBe(2)
    expect(out.channels[0].length).toBe(3200)
  })

  it('runs the join job off a worker the same way', async () => {
    const clip = mono(new Float32Array(10).fill(0.5), 10)
    const result = await handleAudioJob({
      type: 'join',
      clips: [clip, clip],
      options: { mode: 'gap', seconds: 0.2, sampleRate: 10, channelCount: 1, normalizeDb: 0, fadeIn: 0, fadeOut: 0 },
    })
    expect(result.channels[0].length).toBe(22)
    expect(result.channels[0][0]).toBeCloseTo(1, 5)
  })
})

describe('FFT and spectrum', () => {
  it('puts a bin-centred sine exactly in its bin', () => {
    const n = 1024
    const re = new Float64Array(n)
    const im = new Float64Array(n)
    for (let i = 0; i < n; i += 1) re[i] = Math.sin((2 * Math.PI * 32 * i) / n)
    fft(re, im)
    expect(Math.hypot(re[32], im[32])).toBeCloseTo(n / 2, 6)
    expect(im[32]).toBeCloseTo(-n / 2, 6)
    expect(Math.hypot(re[992], im[992])).toBeCloseTo(n / 2, 6)
    expect(Math.hypot(re[31], im[31])).toBeLessThan(1e-9)
    expect(Math.hypot(re[0], im[0])).toBeLessThan(1e-9)
  })

  it('matches a naive DFT', () => {
    const n = 16
    const x = Array.from({ length: n }, (_, i) => Math.sin(i * 1.7) + 0.3 * Math.cos(i * 0.4))
    const re = Float64Array.from(x)
    const im = new Float64Array(n)
    fft(re, im)
    for (let k = 0; k < n; k += 1) {
      let sr = 0
      let si = 0
      for (let t = 0; t < n; t += 1) {
        sr += x[t] * Math.cos((2 * Math.PI * k * t) / n)
        si -= x[t] * Math.sin((2 * Math.PI * k * t) / n)
      }
      expect(re[k]).toBeCloseTo(sr, 9)
      expect(im[k]).toBeCloseTo(si, 9)
    }
  })

  it('rejects sizes that are not powers of two', () => {
    expect(() => fft(new Float64Array(12), new Float64Array(12))).toThrow()
  })

  it('scales a windowed full-scale sine to about 1 and finds the dominant frequency', () => {
    const rate = 8000
    const size = 1024
    const binFreq = (100 * rate) / size
    const mags = frameSpectrum(sine(binFreq, 1, rate), 0, hannWindow(size))
    expect(mags.length).toBe(513)
    expect(mags[100]).toBeCloseTo(1, 3)
    expect(mags[99]).toBeCloseTo(0.5, 3)
    expect(dominantFrequency(mags, rate, size)).toBeCloseTo(binFreq, 3)
    // Between bins, parabolic interpolation lands within a few Hz.
    const offBin = frameSpectrum(sine(1000, 1, 44100), 0, hannWindow(8192))
    expect(Math.abs(dominantFrequency(offBin, 44100, 8192) - 1000)).toBeLessThan(0.5)
  })

  it('runs the spectrogram job and paints with the colormap', async () => {
    const rate = 8000
    const result = await handleAudioJob({
      type: 'spectrogram',
      channel: sine(1000, 1, rate),
      sampleRate: rate,
      fftSize: 512,
      hop: 256,
      columns: 20,
    })
    expect(result.bins).toBe(257)
    expect(result.columns).toBe(20)
    const col = result.data.subarray(5 * 257, 6 * 257)
    let best = 0
    for (let k = 0; k < col.length; k += 1) if (col[k] > col[best]) best = k
    expect(best).toBe(64)
    expect(col[64]).toBeGreaterThan(-1)
    const pixels = paintSpectrogram(result.data, 20, 257, rate, 512, {
      height: 4,
      scale: 'linear',
      floorDb: -80,
      ceilingDb: 0,
      lut: colormapLut('viridis'),
    })
    expect(pixels.length).toBe(20 * 4 * 4)
    // 1 kHz sits in the bottom quarter (0–1 kHz of 0–4 kHz): bright there, dark at the top.
    const top = [...pixels.slice(5 * 4, 5 * 4 + 3)]
    const bottom = [...pixels.slice((3 * 20 + 5) * 4, (3 * 20 + 5) * 4 + 3)]
    expect(bottom).toEqual(colormapAt('viridis', 1))
    expect(top[1]).toBeLessThan(bottom[1])
  })

  it('places frequencies on linear and log axes', () => {
    expect(freqToFraction(2000, 'linear', 20, 4000)).toBe(0.5)
    expect(freqToFraction(200, 'log', 20, 2000)).toBeCloseTo(0.5, 9)
    expect(niceTicks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10])
    expect(niceTicks(0, 22050, 5)).toEqual([0, 5000, 10000, 15000, 20000])
    expect(logTicks(20, 22050)).toEqual([20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000])
  })
})

describe('colormaps', () => {
  const near = (a: number[], b: number[], tolerance = 6) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance)

  it('matches the matplotlib viridis and magma anchors', () => {
    expect(colormapLut('viridis').length).toBe(768)
    expect(near(colormapAt('viridis', 0), [68, 1, 84])).toBe(true)
    expect(near(colormapAt('viridis', 0.5), [33, 145, 140])).toBe(true)
    expect(near(colormapAt('viridis', 1), [253, 231, 37])).toBe(true)
    expect(near(colormapAt('magma', 0), [0, 0, 4])).toBe(true)
    expect(near(colormapAt('magma', 0.5), [183, 55, 121])).toBe(true)
    expect(near(colormapAt('magma', 1), [252, 253, 191])).toBe(true)
  })

  it('rises steadily in lightness', () => {
    const luma = (rgb: number[]) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    for (const id of ['viridis', 'magma'] as const) {
      let last = -1
      for (let i = 0; i <= 10; i += 1) {
        const y = luma(colormapAt(id, i / 10))
        expect(y).toBeGreaterThan(last)
        last = y
      }
    }
  })
})

describe('pitch', () => {
  it('finds a sine with YIN', () => {
    const rate = 11025
    const frame = sine(220, 0.1, rate)
    expect(yinPitch(frame, rate)!.freq).toBeCloseTo(220, 0)
    expect(yinPitch(sine(87.31, 0.1, rate), rate)!.freq).toBeCloseTo(87.31, 0)
    expect(yinPitch(new Float32Array(1102), rate)).toBeNull()
  })

  it('names notes with cents', () => {
    expect(frequencyToNote(440)).toMatchObject({ label: 'A4', midi: 69, cents: 0 })
    expect(frequencyToNote(261.63)).toMatchObject({ label: 'C4', cents: 0 })
    expect(frequencyToNote(445)).toMatchObject({ label: 'A4', cents: 20 })
    expect(frequencyToNote(27.5)).toMatchObject({ label: 'A0' })
    // A4 = 432 makes 432 Hz an in-tune A.
    expect(frequencyToNote(432, 432)).toMatchObject({ label: 'A4', cents: 0 })
    expect(frequencyToNote(440, 432)).toMatchObject({ label: 'A4', cents: 32 })
    expect(frequencyToNote(0)).toBeNull()
  })

  it('tracks pitch over time and finds the dominant frequency', async () => {
    const rate = 44100
    const a = sine(220, 0.5, rate, 0.5)
    const b = sine(330, 0.5, rate, 0.5)
    const both = new Float32Array(a.length + b.length)
    both.set(a)
    both.set(b, a.length)
    const result = await handleAudioJob({
      type: 'pitch',
      channel: both,
      sampleRate: rate,
      minFreq: 60,
      maxFreq: 1500,
      step: 0.05,
    })
    expect(result.times.length).toBeGreaterThan(15)
    const early = result.freqs[2]
    const late = result.freqs[result.freqs.length - 2]
    expect(early).toBeCloseTo(220, 0)
    expect(late).toBeCloseTo(330, 0)
    expect([220, 330].some((f) => Math.abs(result.dominant - f) < 2)).toBe(true)
  })
})

describe('waveform peaks', () => {
  it('summarises min, max and RMS per column', () => {
    const peaks = waveformPeaks([Float32Array.of(0.5, -0.25, 1, -1)], 2)
    expect([...peaks.max]).toEqual([0.5, 1])
    expect([...peaks.min]).toEqual([-0.25, -1])
    expect(peaks.rms[1]).toBe(1)
  })
})

describe('beat tones', () => {
  it('uses the standard DTMF grid', () => {
    expect(dtmfFrequencies('1')).toEqual([697, 1209])
    expect(dtmfFrequencies('5')).toEqual([770, 1336])
    expect(dtmfFrequencies('9')).toEqual([852, 1477])
    expect(dtmfFrequencies('*')).toEqual([941, 1209])
    expect(dtmfFrequencies('0')).toEqual([941, 1336])
    expect(dtmfFrequencies('#')).toEqual([941, 1477])
    expect(dtmfFrequencies('a')).toEqual([697, 1633])
    expect(dtmfFrequencies('D')).toEqual([941, 1633])
    expect(dtmfFrequencies('E')).toBeNull()
    expect(dtmfTokens('+1 (555) 0-12,#x')).toEqual(['1', '5', '5', '5', '0', '1', '2', ',', '#'])
  })

  it('renders a DTMF sequence with tone and gap lengths, holding both tones', () => {
    const rate = 8000
    const out = renderDtmf('5,1', { toneMs: 100, gapMs: 50, volume: 1 }, rate)
    expect(out.length).toBe(3 * (800 + 400))
    // The comma is silent; the gap after the first tone is silent.
    expect(Math.max(...out.subarray(800, 2400).map(Math.abs))).toBe(0)
    const tone = new Float32Array(1024)
    tone.set(out.subarray(0, 800))
    const mags = frameSpectrum(tone, 0, hannWindow(1024))
    const binOf = (hz: number) => Math.round((hz * 1024) / rate)
    expect(mags[binOf(770)]).toBeGreaterThan(0.2)
    expect(mags[binOf(1336)]).toBeGreaterThan(0.2)
    expect(mags[binOf(1000)]).toBeLessThan(0.01)
  })

  it('sweeps linear and log frequencies with a matching phase', () => {
    const lin = { startHz: 100, endHz: 1100, duration: 10, curve: 'linear' as const }
    expect(sweepFrequencyAt(0, lin)).toBe(100)
    expect(sweepFrequencyAt(5, lin)).toBe(600)
    expect(sweepFrequencyAt(10, lin)).toBe(1100)
    expect(sweepPhaseAt(10, lin)).toBeCloseTo(6000, 9)
    const log = { startHz: 100, endHz: 10000, duration: 4, curve: 'log' as const }
    expect(sweepFrequencyAt(2, log)).toBeCloseTo(1000, 9)
    expect(sweepFrequencyAt(1, log)).toBeCloseTo(316.2278, 3)
    // d(phase)/dt equals the instantaneous frequency.
    for (const o of [lin, log]) {
      for (const t of [0.5, 1.7, 3.2]) {
        const h = 1e-5
        const slope = (sweepPhaseAt(t + h, o) - sweepPhaseAt(t - h, o)) / (2 * h)
        expect(slope).toBeCloseTo(sweepFrequencyAt(t, o), 2)
      }
    }
    const samples = renderSweep({ ...lin, duration: 0.1, wave: 'square', volume: 0.5 }, 8000)
    expect(samples.length).toBe(800)
    expect(Math.max(...samples)).toBeCloseTo(0.5, 6)
  })

  it('draws the four waveforms', () => {
    expect(waveSample(0.25, 'sine')).toBeCloseTo(1, 9)
    expect(waveSample(0.75, 'square')).toBe(-1)
    expect(waveSample(0.75, 'sawtooth')).toBe(0.5)
    expect(waveSample(0.25, 'triangle')).toBe(0)
    expect(waveSample(0.5, 'triangle')).toBe(1)
  })

  it('splits binaural beats between the ears', () => {
    expect(binauralFrequencies(200, 10)).toEqual({ left: 200, right: 210 })
    expect(BINAURAL_PRESETS.map((p) => p.beat)).toEqual([2, 6, 10, 20])
    const theta = BINAURAL_PRESETS.find((p) => p.id === 'theta')!
    const pair = binauralFrequencies(150, theta.beat)
    expect(pair.right - pair.left).toBe(6)
  })
})
