import type { MarkFace, MarkPlace, NumberSpec, WatermarkSpec } from '../../lib/stamp'

/** These two groups are saved apart, so that settings saved before the second one existed still work. */
export type MarkBase = Pick<WatermarkSpec, 'text' | 'size' | 'angle' | 'opacity' | 'color' | 'tile'>
export type MarkLook = {
  kind: 'text' | 'picture'
  place: MarkPlace
  face: MarkFace
  bold: boolean
  behind: boolean
  /** Percent of the page width, for a picture. */
  width: number
  clearWhite: boolean
}

export const DEFAULT_LOOK: MarkLook = {
  kind: 'text',
  place: 'middle-center',
  face: 'sans',
  bold: true,
  behind: false,
  width: 40,
  clearWhite: false,
}

export type NumberBase = Omit<NumberSpec, 'suffix' | 'words'>
export type NumberWords = { suffix: string; words: string }

/** English and Hindi. */
export const PLACE_WORDS: Record<MarkPlace, [string, string]> = {
  'top-left': ['Top left', 'ऊपर बाएँ'],
  'top-center': ['Top centre', 'ऊपर बीच में'],
  'top-right': ['Top right', 'ऊपर दाएँ'],
  'middle-left': ['Middle left', 'बीच में बाएँ'],
  'middle-center': ['Middle', 'बीचों-बीच'],
  'middle-right': ['Middle right', 'बीच में दाएँ'],
  'bottom-left': ['Bottom left', 'नीचे बाएँ'],
  'bottom-center': ['Bottom centre', 'नीचे बीच में'],
  'bottom-right': ['Bottom right', 'नीचे दाएँ'],
}
