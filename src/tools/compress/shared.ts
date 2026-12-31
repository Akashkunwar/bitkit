import type { CompressResult, EncodeMime } from '../../lib/image/compress'
import { applyFilenamePattern, mimeToExt } from '../../lib/format'

export type { Extra } from './settings'

export const FORMAT_LABELS: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'image/png': 'PNG',
  'image/avif': 'AVIF',
}

export type Made = CompressResult & {
  url: string
  /** The format chosen for that run. */
  asked: EncodeMime
  /** The settings it was made with. */
  signature: string
}

export type Item = {
  id: string
  file: File
  moves: boolean
  result?: Made
  error?: string
  busy?: boolean
}

/** Named after what was really made, which is not always the format asked for. */
export const outputName = (file: File, blob: Blob): string =>
  applyFilenamePattern('{original}', { original: file.name, ext: mimeToExt(blob.type) })
