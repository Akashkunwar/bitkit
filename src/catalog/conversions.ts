import type { Copy } from '../lib/outsideConnections'

/**
 * What can be turned into what, and by which tool. Search reads "pdf to excel"
 * from this list, so it knows the direction, and says so when BitKit has no tool
 * for it. **When a tool learns a new conversion, add it here in the same edit.**
 */

export type Kind = {
  /** How people write it, best known first. */
  words: string
  name: Copy
  /** A kind this one belongs to: whatever reads any picture reads a JPG. */
  of?: string
  /** What to offer first when nothing makes this kind: text is halfway to a Word file. */
  near?: string
  /** For a kind no tool here opens: the kind it is a relative of, to know what comes closest. */
  like?: string
  /** What a visitor has to do before any tool can open it. */
  first?: Copy
  /** Nothing is ever turned into this: "image to url" asks for a host. */
  sourceOnly?: boolean
}

const same = (name: string): Copy => ({ en: name, hi: name })

export const KINDS: Record<string, Kind> = {
  image: {
    words: 'image images photo photos picture pictures pic pics img foto screenshot',
    name: { en: 'a picture', hi: 'तस्वीर' },
  },
  jpg: { words: 'jpg jpeg jfif', name: same('JPG'), of: 'image' },
  png: { words: 'png', name: same('PNG'), of: 'image' },
  webp: { words: 'webp', name: same('WebP'), of: 'image' },
  avif: { words: 'avif', name: same('AVIF'), of: 'image' },
  bmp: { words: 'bmp', name: same('BMP'), of: 'image' },
  heic: { words: 'heic heif', name: same('HEIC'), of: 'image' },
  // Most browsers cannot open these two, so no picture tool here can count on reading them.
  tiff: { words: 'tiff tif', name: same('TIFF'), near: 'jpg', like: 'image' },
  psd: { words: 'psd', name: same('PSD'), near: 'png', like: 'image' },
  svg: { words: 'svg vector', name: same('SVG'), of: 'image' },
  gif: { words: 'gif gifs', name: same('GIF'), of: 'image' },
  ico: { words: 'ico favicon', name: { en: 'an icon', hi: 'आइकन' }, of: 'image' },
  ascii: { words: 'ascii', name: { en: 'text art', hi: 'अक्षरों का चित्र' } },
  pdf: { words: 'pdf pdfs', name: same('PDF') },
  pdfa: { words: 'pdfa', name: same('PDF/A') },
  word: { words: 'word docx doc docs msword', name: same('Word'), near: 'text' },
  excel: { words: 'excel xlsx xls spreadsheet sheet sheets', name: same('Excel'), near: 'csv json text' },
  powerpoint: { words: 'powerpoint ppt pptx slides presentation', name: same('PowerPoint'), near: 'jpg pdf' },
  text: { words: 'text txt', name: { en: 'text', hi: 'टेक्स्ट' } },
  markdown: { words: 'markdown md', name: same('Markdown') },
  html: { words: 'html', name: same('HTML') },
  web: {
    words: 'webpage website url',
    name: { en: 'a web page', hi: 'वेब पेज' },
    first: {
      en: 'BitKit does not open web addresses. Save the page from your browser first, then open that file here.',
      hi: 'BitKit वेब पते नहीं खोलता। पहले ब्राउज़र से पेज सेव करें, फिर वह फ़ाइल यहाँ खोलें।',
    },
    sourceOnly: true,
  },
  rtf: { words: 'rtf', name: same('RTF'), near: 'word text' },
  odt: { words: 'odt opendocument libreoffice', name: same('ODT'), near: 'word text' },
  ods: { words: 'ods', name: same('ODS'), near: 'excel csv' },
  odp: { words: 'odp', name: same('ODP'), near: 'pdf' },
  email: { words: 'eml email', name: { en: 'an e-mail', hi: 'ई-मेल' }, near: 'text pdf' },
  epub: { words: 'epub ebook', name: { en: 'an e-book', hi: 'ई-बुक' }, near: 'html text pdf', like: 'text' },
  mobi: { words: 'mobi azw azw3', name: same('MOBI'), near: 'html text pdf', like: 'text' },
  comic: { words: 'cbz cbr', name: { en: 'a comic archive', hi: 'कॉमिक फ़ाइल' } },
  mhtml: { words: 'mhtml mht', name: same('MHTML') },
  csv: { words: 'csv', name: same('CSV'), near: 'json' },
  tsv: { words: 'tsv', name: same('TSV') },
  json: { words: 'json', name: same('JSON') },
  xml: { words: 'xml', name: same('XML'), near: 'json' },
  yaml: { words: 'yaml yml', name: same('YAML') },
  toml: { words: 'toml', name: same('TOML') },
  sql: { words: 'sql', name: same('SQL') },
  typescript: { words: 'typescript zod', name: same('TypeScript') },
  audio: { words: 'audio sound song music voice speech recording', name: { en: 'sound', hi: 'ऑडियो' }, near: 'wav' },
  mp3: { words: 'mp3', name: same('MP3'), of: 'audio' },
  wav: { words: 'wav', name: same('WAV'), of: 'audio' },
  m4a: { words: 'm4a aac', name: same('M4A'), of: 'audio' },
  ogg: { words: 'ogg opus', name: same('OGG'), of: 'audio' },
  flac: { words: 'flac', name: same('FLAC'), of: 'audio' },
  aiff: { words: 'aiff aif', name: same('AIFF'), of: 'audio' },
  video: { words: 'video videos movie', name: { en: 'a video', hi: 'वीडियो' }, near: 'gif' },
  mp4: { words: 'mp4', name: same('MP4'), of: 'video' },
  webm: { words: 'webm', name: same('WebM'), of: 'video' },
  mov: { words: 'mov', name: same('MOV'), of: 'video', near: 'mp4' },
  mkv: { words: 'mkv', name: same('MKV'), of: 'video', near: 'mp4' },
  // Browsers cannot play these, so no video tool here can read them.
  avi: { words: 'avi', name: same('AVI'), near: 'mp4', like: 'video' },
  wmv: { words: 'wmv', name: same('WMV'), near: 'mp4', like: 'video' },
  flv: { words: 'flv', name: same('FLV'), near: 'mp4', like: 'video' },
  subtitles: {
    words: 'srt vtt subtitle subtitles captions sbv ass lrc',
    name: { en: 'subtitles', hi: 'सबटाइटल' },
  },
}

/** Tool id, what it reads, what it makes. For one pair, the best tool comes first. */
export const CONVERSIONS: [tool: string, from: string, to: string][] = [
  // Documents
  ['pdf-text', 'pdf', 'word text markdown html'],
  ['pdf-images', 'pdf', 'jpg png webp tiff svg'],
  ['pdfa', 'pdf', 'pdfa'],
  ['office', 'word excel powerpoint rtf csv tsv odt ods odp epub email', 'pdf word text markdown'],
  ['doc-image', 'word', 'jpg png pdf'],
  ['markdown', 'markdown', 'pdf html'],
  ['markdown', 'html', 'markdown'],
  ['textpdf', 'text html web json', 'pdf'],
  ['office', 'markdown html web text', 'pdf word text markdown'],
  ['doc-image', 'markdown html web excel powerpoint', 'jpg png'],
  ['svg', 'svg', 'png jpg webp pdf'],
  ['image-pdf', 'image', 'pdf'],
  ['docgap', 'comic mhtml web', 'pdf'],
  ['captions', 'subtitles', 'subtitles text pdf'],
  // Pictures
  ['ocr', 'image pdf', 'text'],
  ['appicons', 'image', 'ico'],
  ['image-convert', 'image', 'jpg png webp avif bmp'],
  ['svg', 'image', 'svg'],
  ['imagefx', 'image', 'svg'],
  ['gif', 'image', 'gif'],
  ['gif', 'gif', 'png webp'],
  ['ascii', 'image', 'ascii'],
  ['picture', 'text', 'png'],
  ['codeimage', 'json yaml toml sql xml typescript', 'png svg'],
  // Data
  ['table', 'csv tsv json', 'csv excel json markdown'],
  ['table', 'excel', 'csv json markdown'],
  ['csvkit', 'csv tsv', 'csv tsv'],
  ['mdtable', 'markdown', 'csv'],
  ['mdtable', 'csv', 'markdown'],
  ['json', 'json', 'xml typescript'],
  ['json', 'xml', 'json'],
  ['json', 'csv', 'xml'],
  ['config', 'json yaml toml', 'json yaml toml'],
  ['sqlgen', 'csv json', 'sql'],
  // Sound and video
  ['audioconvert', 'audio video', 'mp3 wav m4a ogg flac'],
  ['media', 'video', 'gif'],
  ['media', 'video', 'audio'],
  ['videotransform', 'video', 'mp4 webm'],
  ['videoframes', 'video', 'jpg png'],
  ['transcribe', 'audio video', 'text subtitles'],
  ['speech', 'text pdf word epub', 'audio mp3 wav m4a ogg flac'],
]
