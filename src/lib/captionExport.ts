import {
  formatLrc,
  formatSbv,
  formatSrt,
  formatTranscript,
  formatVtt,
  paragraphs,
  plainText,
  showClock,
  sortCues,
  type Cue,
} from './captions'
import type { DocBlock } from './docBlocks'

export type CaptionExport = 'srt' | 'vtt' | 'sbv' | 'lrc' | 'txt' | 'txt-times' | 'pdf' | 'pdf-times'

export const isPdf = (kind: CaptionExport) => kind.startsWith('pdf')

/** The file as text. For the PDF kinds, the words that go into it. */
export function captionText(kind: CaptionExport, cues: Cue[]): string {
  if (kind === 'srt') return formatSrt(sortCues(cues))
  if (kind === 'vtt') return formatVtt(sortCues(cues))
  if (kind === 'sbv') return formatSbv(sortCues(cues))
  if (kind === 'lrc') return formatLrc(cues)
  return formatTranscript(cues, kind.endsWith('times'))
}

export function transcriptBlocks(cues: Cue[], title: string, times: boolean): DocBlock[] {
  const body: DocBlock[] = times
    ? sortCues(cues).map((cue) => ({
        kind: 'p',
        runs: [
          { text: `${showClock(cue.start, 0)}  `, bold: true },
          { text: plainText(cue.text).replaceAll('\n', ' ') },
        ],
      }))
    : paragraphs(cues).map((part) => ({ kind: 'p', runs: [{ text: part.text }] }))
  return [{ kind: 'h', level: 1, runs: [{ text: title }] }, ...body]
}

const MIME: Record<string, string> = {
  srt: 'application/x-subrip',
  vtt: 'text/vtt',
  sbv: 'text/plain',
  lrc: 'text/plain',
  txt: 'text/plain',
}

export async function captionFile(
  kind: CaptionExport,
  cues: Cue[],
  title: string,
  onProgress?: (page: number, total: number) => void,
): Promise<File> {
  if (isPdf(kind)) {
    const { documentToPdf } = await import('./docPdf')
    const blob = await documentToPdf(
      transcriptBlocks(cues, title, kind === 'pdf-times'),
      { pageSize: 'a4', marginMm: 20 },
      onProgress,
    )
    return new File([blob], `${title}.pdf`, { type: 'application/pdf' })
  }
  const ext = kind.split('-')[0]
  return new File([captionText(kind, cues)], `${title}.${ext}`, { type: `${MIME[ext]};charset=utf-8` })
}
