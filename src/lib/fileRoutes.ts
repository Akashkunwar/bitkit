import { MOVED_IDS } from '../catalog/moved'
import { getTool, type ToolMeta } from '../registry'
import type { HandoffPayload } from './handoff'
import { MANY_PHOTO_JOBS, PHOTO_JOBS, type PhotoJob } from './photoJobs'
import { withType } from './fileType'
import { readText } from './textEncoding'

/**
 * Which tools can do something useful with a set of dropped files, best first.
 *
 * `suggestPath` in handoff.ts picks the single default destination for OS
 * "open with" and share-target launches; this is the wider menu shown when a
 * person drops files on Home and chooses for themselves.
 */

type Kind =
  | 'image'
  | 'svg'
  | 'pdf'
  | 'word'
  | 'office'
  | 'sheet'
  | 'markdown'
  | 'json'
  | 'config'
  | 'text'
  | 'html'
  | 'zip'
  | 'video'
  | 'audio'
  | 'font'
  | 'other'

export function kindOf(file: File): Kind {
  const name = file.name.toLowerCase()
  const ext = name.includes('.') ? name.split('.').pop()! : ''
  const type = file.type
  if (type === 'image/svg+xml' || ext === 'svg') return 'svg'
  if (type.startsWith('image/') || /^(png|jpe?g|webp|gif|bmp|avif|heic|heif|tiff?|ico)$/.test(ext)) return 'image'
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (ext === 'docx' || type.endsWith('wordprocessingml.document')) return 'word'
  if (/^(pptx|rtf|odt|ods|odp|epub|eml)$/.test(ext) || type.endsWith('presentationml.presentation')) return 'office'
  if (/^(xlsx|csv|tsv)$/.test(ext) || type === 'text/csv' || type.endsWith('spreadsheetml.sheet')) return 'sheet'
  if (/^(md|markdown)$/.test(ext) || type === 'text/markdown') return 'markdown'
  if (ext === 'json' || type === 'application/json') return 'json'
  if (/^(ya?ml|toml)$/.test(ext)) return 'config'
  if (/^html?$/.test(ext) || type === 'text/html') return 'html'
  if (ext === 'zip' || type === 'application/zip' || type === 'application/x-zip-compressed') return 'zip'
  if (/^(rar|7z|tar|t?gz|tbz2?|bz2|t?xz|iso|cab)$/.test(ext)) return 'zip'
  // The type comes first: a sound recording can also be called .webm or .mp4.
  if (type.startsWith('audio/')) return 'audio'
  if (type.startsWith('video/')) return 'video'
  if (/^(mp3|wav|ogg|oga|opus|m4a|aac|flac|aiff?|weba|amr)$/.test(ext)) return 'audio'
  if (/^(mp4|webm|mov|mkv|m4v|avi|3gp|ogv)$/.test(ext)) return 'video'
  if (type.startsWith('font/') || /^(ttf|otf|woff2?)$/.test(ext)) return 'font'
  if (type.startsWith('text/') || /^(txt|log|srt|vtt|xml|sql|css|js|mjs|mmd)$/.test(ext)) return 'text'
  return 'other'
}

const SINGLE: Record<Kind, string[]> = {
  image: [
    ...PHOTO_JOBS.map((job) => job.tool),
    'rotate-flip',
    'image-pdf',
    'exif',
    'imagediff',
    'ocr',
    'picker',
    'meme',
    'passport',
    'carousel',
    'devicemock',
    ...['filters', 'colorkey', 'palette', 'socialfit', 'appicons', 'qr'],
  ],
  svg: ['svg', 'image-convert', 'appicons', 'compress'],
  pdf: [
    ...['pdf-images', 'pdf', 'pages', 'shrink', 'pdfview', 'pdf-text', 'ocr', 'pdflock', 'pdfpages'],
    ...['signrequest', 'stamp', 'forms', 'compare', 'pdfinspect', 'pdfsign', 'pdfa', 'pdfrepair'],
    ...['pdfbookmarks', 'pdfclean', 'pdfflatten', 'pdfcolours', 'speech'],
  ],
  word: ['doc-image', 'office', 'speech'],
  office: ['office', 'doc-image'],
  sheet: ['table', 'chart', 'profile', 'sheetsplit', 'office', 'doc-image'],
  markdown: ['markdown', 'doc-image', 'office', 'mdkit', 'textpdf', 'readability', 'counter'],
  json: ['json', 'jsonquery', 'config', 'table', 'jsonkit', 'sqlgen', 'diff'],
  config: ['config', 'diff', 'codeimage'],
  text: ['counter', 'readability', 'speech', 'text', 'textpdf', 'office', 'doc-image', 'diff', 'notes'],
  html: ['markdown', 'office', 'doc-image', 'playground', 'text', 'codeimage'],
  zip: ['archive', 'filecheck'],
  video: ['media', 'videotransform', 'videoframes', 'transcribe', 'audioconvert', 'captions', 'audio', 'spectrum'],
  audio: ['audio', 'audioconvert', 'transcribe', 'audiojoin', 'vocals', 'media', 'spectrum'],
  font: ['fontview'],
  other: [],
}

/** CSV is plain text, so more tools can read it than an Excel file. */
const CSV = ['table', 'chart', 'csvkit', 'profile', 'sheetsplit', 'sqlgen', 'mdtable', 'office', 'doc-image']

/** Text files whose name says more than "text" does. */
const BY_NAME: [RegExp, string[]][] = [
  [/\.gif$/, ['gifedit', 'gif', ...SINGLE.image]],
  [/\.(srt|vtt|ass|ssa|sbv|lrc)$/, ['captions', ...SINGLE.text]],
  [/\.(csv|tsv)$/, CSV],
  [/\.(sql|css|js|mjs)$/, ['text', 'codeimage', 'diff']],
  [/\.epub$/, ['speech', 'office', 'doc-image']],
  [/\.mmd$/, ['diagram', 'markdown']],
  [/\.har$/, ['har', 'json']],
]

const MANY: Partial<Record<Kind, string[]>> = {
  image: [...MANY_PHOTO_JOBS.map((job) => job.tool), 'rotate-flip'],
  svg: ['image-convert', 'image-pdf', 'collage'],
  pdf: ['pages', 'compare', 'shrink'],
  audio: ['audiojoin', 'audioconvert'],
  video: ['media', 'videotransform', 'videoframes'],
  text: ['diff', ...SINGLE.text],
  json: ['diff', ...SINGLE.json],
}

/** Tools that accept anything at all, offered after the specific ones. */
const ANY = ['archive', 'checksum', 'hex']

export function toolsForFiles(files: File[]): ToolMeta[] {
  if (!files.length) return []
  const kinds = [...new Set(files.map(kindOf))]
  let ids: string[]
  if (kinds.length === 1) {
    const kind = kinds[0]
    ids = files.length > 1 ? (MANY[kind] ?? SINGLE[kind]) : SINGLE[kind]
  } else if (kinds.every((k) => k === 'image' || k === 'svg')) {
    ids = MANY.image!
  } else if (kinds.every((k) => k === 'image' || k === 'pdf')) {
    ids = ['image-pdf', 'pages']
  } else {
    ids = []
  }
  if (files.length > 1) ids = [...ids, 'rename']
  else if (files[0].type === 'text/csv') ids = CSV
  else ids = BY_NAME.find(([name]) => name.test(files[0].name.toLowerCase()))?.[1] ?? ids
  return [...new Set([...ids, ...ANY].map((id) => MOVED_IDS[id] ?? id))]
    .map((id) => getTool(id))
    .filter((tool): tool is ToolMeta => !!tool)
}

/** The jobs to offer first for photos, by name. Empty for anything else. */
export function photoJobs(files: File[]): PhotoJob[] {
  if (!files.length || files.some((file) => kindOf(file) !== 'image')) return []
  return files.length > 1 ? MANY_PHOTO_JOBS : PHOTO_JOBS
}

/** Tools that take text and have no use for a file. */
export const TEXT_ONLY = new Set(
  'base boxdraw codeimage codes convert cron extract jsonkit links lists mdkit network notes numwords playground postfmt request styler'.split(
    ' ',
  ),
)

/** What to hand a tool chosen for these files, in a form that tool reads. `text` is what was pasted, if it was text. */
export async function payloadFor(tool: ToolMeta, files: File[], text?: string): Promise<HandoffPayload> {
  if (text !== undefined) return files.length ? { files, text } : { text }
  // QR code scans pictures, but words only reach it as text.
  const asText = TEXT_ONLY.has(tool.id) || (tool.id === 'qr' && !!files[0] && !/^(image|svg)$/.test(kindOf(files[0])))
  if (asText && files[0]) return { files, text: (await readText(files[0])).text }
  return { files: files.map(withType) }
}
