import { AudioFileError } from '../../lib/audioStream'

export type Translate = (en: string, hi: string) => string

/** What went wrong with a sound file, and what to do about it. */
export function audioProblem(error: unknown, L: Translate): string {
  if (error instanceof AudioFileError) {
    if (error.code === 'no-sound') return L('This file has no sound in it.', 'इस फ़ाइल में कोई आवाज़ नहीं है।')
    if (error.code === 'codec') {
      return L(
        'This browser cannot save that format. Choose MP3 or WAV instead.',
        'यह ब्राउज़र इस फ़ॉर्मेट में सेव नहीं कर सकता। MP3 या WAV चुनें।',
      )
    }
    return L(
      'This browser cannot read this file. MP3, M4A, AAC, OGG, FLAC, WAV, AIFF, MP4, MOV, MKV and WebM usually work.',
      'यह ब्राउज़र यह फ़ाइल नहीं पढ़ सकता। MP3, M4A, AAC, OGG, FLAC, WAV, AIFF, MP4, MOV, MKV और WebM आम तौर पर चलते हैं।',
    )
  }
  const text = error instanceof Error ? error.message : String(error)
  if (error instanceof RangeError || /memory|allocat|array buffer|array length/i.test(text)) {
    return L(
      'This device ran out of memory. Try mono, a lower sample rate, or a shorter part.',
      'डिवाइस की मेमोरी कम पड़ गई। मोनो, कम सैंपल रेट या छोटा हिस्सा आज़माएँ।',
    )
  }
  return L('That did not work. Please try again.', 'यह नहीं हो पाया। फिर से कोशिश करें।') + (text ? ` (${text})` : '')
}

/** 44100 as "44.1 kHz". */
export const showRate = (hz: number) => `${Number((hz / 1000).toFixed(3))} kHz`

export function showChannels(count: number, L: Translate): string {
  if (count === 1) return L('mono', 'मोनो')
  if (count === 2) return L('stereo', 'स्टीरियो')
  return L(`${count} channels`, `${count} चैनल`)
}
