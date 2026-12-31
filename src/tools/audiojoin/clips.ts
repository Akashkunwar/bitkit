import type { AudioData } from '../../lib/audioDsp'

export type Clip = {
  id: number
  name: string
  audio: AudioData
  /** The part that is kept, in seconds. */
  start: number
  end: number
  /** In percent; 100 is as it was recorded. */
  volume: number
}

/** The shortest part that can be kept, in seconds. */
export const SHORTEST = 0.05

export const MAX_VOLUME = 400
