import type { EditKind, EditStep, Range } from '../../lib/audioSteps'
import { canTakePart } from '../../lib/audioSteps'
import type { Translate } from './messages'

/** One row of the list. A step that is off stays in the list and does nothing. */
export type Step = { id: number; step: EditStep; off?: boolean }

let nextId = 1
export const newStepId = () => nextId++

export function stepName(kind: EditKind, L: Translate): string {
  const names: Record<EditKind, string> = {
    denoise: L('Remove background noise', 'पीछे का शोर हटाएँ'),
    silence: L('Shorten silences', 'खामोशी छोटी करें'),
    loudness: L('Match loudness', 'आवाज़ का स्तर मिलाएँ'),
    gain: L('Volume', 'वॉल्यूम'),
    normalize: L('Set the highest peak', 'सबसे ऊँचा शिखर तय करें'),
    compress: L('Even out loud and quiet', 'तेज़ और धीमी आवाज़ बराबर करें'),
    limit: L('Hold back peaks', 'ऊँचे शिखर रोकें'),
    tone: L('Bass, middle, treble', 'बेस, मध्य, ट्रेबल'),
    mute: L('Mute', 'आवाज़ बंद'),
    bleep: L('Bleep', 'बीप'),
    trim: L('Keep only a part', 'सिर्फ़ एक हिस्सा रखें'),
    cut: L('Cut a part out', 'एक हिस्सा काटें'),
    fade: L('Fade in and out', 'धीरे शुरू और खत्म'),
    tempo: L('Tempo (same pitch)', 'रफ़्तार (सुर वही)'),
    speed: L('Speed (pitch follows)', 'स्पीड (सुर भी बदले)'),
    pitch: L('Pitch (same length)', 'सुर (लंबाई वही)'),
    reverse: L('Reverse', 'उल्टा चलाएँ'),
    channels: L('Mono, stereo, sides', 'मोनो, स्टीरियो, बाएँ-दाएँ'),
    resample: L('Sample rate', 'सैंपल रेट'),
  }
  return names[kind]
}

export function stepGroups(L: Translate): { label: string; kinds: EditKind[] }[] {
  return [
    { label: L('Clean up', 'सफ़ाई'), kinds: ['denoise', 'silence', 'mute', 'bleep'] },
    { label: L('Loudness', 'आवाज़ का स्तर'), kinds: ['loudness', 'compress', 'gain', 'normalize', 'limit'] },
    { label: L('Sound', 'ध्वनि'), kinds: ['tone', 'fade', 'pitch', 'reverse'] },
    { label: L('Length', 'लंबाई'), kinds: ['trim', 'cut', 'tempo', 'speed'] },
    { label: L('Format', 'फ़ॉर्मेट'), kinds: ['channels', 'resample'] },
  ]
}

const round = (seconds: number) => Number(seconds.toFixed(3))

/** A step ready to use. It takes the selected part when there is one and the step can work on a part. */
export function newStep(kind: EditKind, selection: Range | null, duration: number): EditStep {
  const chosen = selection ? { start: round(selection.start), end: round(selection.end) } : null
  const range = chosen && canTakePart(kind) ? { range: chosen } : {}
  switch (kind) {
    case 'trim':
      return { kind, ...(chosen ?? { start: 0, end: round(duration) }) }
    case 'cut':
      // Nothing is removed until a part is chosen.
      return { kind, ...(chosen ?? { start: 0, end: 0 }) }
    case 'gain':
      return { kind, db: chosen ? -12 : 3, ...range }
    case 'fade':
      return { kind, fadeIn: 1, fadeOut: 2, curve: 'equal-power' }
    case 'normalize':
      return { kind, peakDb: -1, ...range }
    case 'silence':
      return { kind, thresholdDb: -45, minSilence: 0.6, padding: 0.15, ...range }
    case 'channels':
      return { kind, mode: 'mono' }
    case 'speed':
    case 'tempo':
      return { kind, factor: 1.25, ...range }
    case 'pitch':
      return { kind, semitones: 2, ...range }
    case 'resample':
      return { kind, rate: 44100 }
    case 'bleep':
      return { kind, hz: 1000, db: -18, ...range }
    case 'tone':
      return { kind, bass: -3, mid: 2, treble: 3, ...range }
    case 'compress':
      return { kind, thresholdDb: -24, ratio: 3, attack: 10, release: 200, makeup: true, ...range }
    case 'limit':
      return { kind, ceilingDb: -1, ...range }
    case 'loudness':
      return { kind, target: -16, ceilingDb: -1 }
    case 'denoise':
      return { kind, strength: 0.85, ...range }
    case 'mute':
    case 'reverse':
      return { kind, ...range }
  }
}
