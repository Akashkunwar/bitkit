/** Loudness across the clips of the audio joiner. The joining itself is in audioDsp.ts. */

import {
  dbToGain,
  gainToDb,
  integratedLoudness,
  joinConformed,
  peakLevel,
  type AudioData,
  type JoinOptions,
} from './audioDsp'
import { limitPeaks } from './audioFx'

/** Loudness in LUFS that podcasts and most players aim for. */
const LOUD = -16
/** Clips are not made quieter than this for the sake of one with sharp peaks. Its peaks are held down instead. */
const QUIET = -23
const CEILING = -1
/** Hiss, turned up further than this, is all that would be heard. */
const MOST = 30

/** How much to turn each clip up or down, in dB, so that all of them sound equally loud. Silence stays as it is. */
export function levelGains(clips: AudioData[]): number[] {
  const heard = clips.map((clip) => ({ loudness: integratedLoudness(clip), peak: gainToDb(peakLevel(clip)) }))
  let target = LOUD
  for (const { loudness, peak } of heard) {
    if (Number.isFinite(loudness)) target = Math.min(target, loudness + CEILING - peak)
  }
  target = Math.max(QUIET, target)
  return heard.map(({ loudness }) => (Number.isFinite(loudness) ? Math.min(MOST, target - loudness) : 0))
}

const scaled = (clip: AudioData, gain: number): AudioData =>
  gain === 1
    ? clip
    : { sampleRate: clip.sampleRate, channels: clip.channels.map((channel) => channel.map((value) => value * gain)) }

/** Joins clips that already share a rate and channel count, with each one's loudness put right. */
export function joinLevelled(clips: AudioData[], options: JoinOptions): AudioData {
  const level = options.level ? levelGains(clips) : clips.map(() => 0)
  const loud = clips.map((clip, i) => scaled(clip, dbToGain(level[i]) * (options.volumes?.[i] ?? 1)))
  const joined = joinConformed(loud, options)
  // A clip turned up, or two of them in a crossfade, can go past full level and would crackle.
  return peakLevel(joined) > 1 ? limitPeaks(joined, CEILING) : joined
}
