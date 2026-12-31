/** Writes a whole text as one sound file, piece by piece, so that a book does not have to fit in memory. */

import { openAudioWriter, rateFor, type ExportSettings } from './audioExport'
import { abortError, AudioFileError } from './audioStream'
import { StreamResampler } from './resampleStream'
import type { SpeechPiece } from './speech'

/** A breath between paragraphs, in seconds. */
const BREATH = 0.35

const toFloat = (sound: Int16Array) => Float32Array.from(sound, (value) => value / 32768)

export type SpokenFile = { blob: Blob; seconds: number }

export async function speechToFile(
  pieces: SpeechPiece[],
  speak: (piece: SpeechPiece) => Promise<Int16Array>,
  voiceRate: number,
  settings: ExportSettings,
  onProgress: (done: number) => void,
  signal: AbortSignal,
): Promise<SpokenFile> {
  const rate = rateFor(settings.format, voiceRate)
  const resampler = new StreamResampler(voiceRate, rate, 1)
  const writer = await openAudioWriter(settings, rate, 1)
  let frames = 0
  try {
    for (const [index, piece] of pieces.entries()) {
      const sound = await speak(piece)
      if (signal.aborted) throw abortError()
      if (sound.length) {
        const breath = piece.pause && index < pieces.length - 1 ? Math.round(voiceRate * BREATH) : 0
        const samples = new Float32Array(sound.length + breath)
        samples.set(toFloat(sound))
        await writer.add(resampler.push([samples]))
        frames += samples.length
      }
      onProgress(index + 1)
    }
    if (!frames) throw new AudioFileError('no-sound', 'The voice found nothing to say.')
    await writer.add(resampler.finish())
    return { blob: await writer.finish(), seconds: frames / voiceRate }
  } catch (error) {
    await writer.cancel()
    throw error
  }
}
