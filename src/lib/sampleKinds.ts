/** Which example file suits a drop box. The files themselves are made in samples.ts, loaded only when asked for. */

export type SampleKind =
  | 'photo'
  | 'portrait'
  | 'green-screen'
  | 'receipt'
  | 'photo-pair'
  | 'qr'
  | 'barcode'
  | 'svg'
  | 'gif'
  | 'pdf'
  | 'pdf-pair'
  | 'form'
  | 'word'
  | 'sheet'
  | 'csv'
  | 'json'
  | 'text'
  | 'markdown'
  | 'subtitles'
  | 'diagram'
  | 'har'
  | 'zip'
  | 'comic'
  | 'web-page'
  | 'font'
  | 'audio'
  | 'video'

/** Checked in order, so the commonest kind a box takes comes first. */
const BY_ACCEPT: [RegExp, SampleKind][] = [
  [/image\/gif/, 'gif'],
  [/image\/(\*|png|jpeg)/, 'photo'],
  [/svg/, 'svg'],
  [/pdf/, 'pdf'],
  [/audio\/|\.mp3/, 'audio'],
  [/video\//, 'video'],
  [/\.har/, 'har'],
  [/\.cbz/, 'comic'],
  [/\.mht/, 'web-page'],
  [/\.zip/, 'zip'],
  [/\.docx/, 'word'],
  [/\.srt/, 'subtitles'],
  [/\.mmd/, 'diagram'],
  [/\.woff|font\//, 'font'],
  [/\.csv/, 'csv'],
  [/\.xlsx/, 'sheet'],
  [/\.json/, 'json'],
  [/\.md/, 'markdown'],
  [/text\/|\.txt/, 'text'],
]

export function sampleKindFor(accept: string): SampleKind | null {
  const list = accept.toLowerCase()
  if (!list.trim() || list.includes('*/*')) return 'photo'
  return BY_ACCEPT.find(([pattern]) => pattern.test(list))?.[1] ?? null
}
