import type { HandoffKind } from './handoff'

/**
 * Which of the forty-odd tools that could take a result are worth showing
 * first. Before this, a sentence such as "26 years, 11 months" was offered to
 * every text tool in catalogue order, code tools included.
 */

export type TextShape = 'json' | 'table' | 'svg' | 'link' | 'colour' | 'markdown' | 'code' | 'short' | 'prose'

/** A guess good enough to order buttons by. It looks at the start of a long text only. */
export function textShape(text: string): TextShape {
  const sample = text.trim().slice(0, 4000)
  if (/^<(\?xml|svg)[\s\S]*<svg|^<svg/i.test(sample)) return 'svg'
  if (/^[[{]/.test(sample) && /["\]}]/.test(sample.slice(1))) return 'json'
  if (/^https?:\/\/\S+$/i.test(sample)) return 'link'
  if (/^(#[0-9a-f]{3,8}|(rgb|hsl|oklch|oklab)a?\([^)]*\))([\s,·]|$)/i.test(sample)) return 'colour'
  const lines = sample.split(/\r?\n/)
  if (lines.length > 1) {
    for (const mark of ['\t', ',', ';']) {
      const width = lines[0].split(mark).length
      if (width > 1 && lines.slice(1, 5).every((line) => !line || line.split(mark).length >= width)) return 'table'
    }
    if (/^#{1,6} |^\s*[-*] |^\|.*\|$|\*\*[^*]+\*\*|^```/m.test(sample)) return 'markdown'
    if (/[;{}]\s*$/m.test(sample)) return 'code'
  }
  return sample.length < 160 && lines.length < 3 ? 'short' : 'prose'
}

const TEXT_ORDER: Record<TextShape, string[]> = {
  json: ['json', 'jsonquery', 'table', 'config', 'jsonkit', 'diff'],
  table: ['table', 'chart', 'mdtable', 'csvkit', 'profile', 'sheetsplit'],
  svg: ['svgtools', 'encode', 'notes', 'diff'],
  link: ['qr', 'links', 'notes', 'encode'],
  colour: ['contrast', 'notes', 'qr', 'codeimage'],
  markdown: ['markdown', 'textpdf', 'notes', 'mdkit', 'readability'],
  code: ['codeformat', 'codeimage', 'diff', 'notes'],
  short: ['notes', 'qr', 'counter', 'speech', 'styler'],
  prose: ['notes', 'counter', 'readability', 'textpdf', 'text', 'speech', 'diff'],
}

const FILE_ORDER: Record<'image' | 'images' | 'pdf' | 'pdfs', string[]> = {
  image: ['compress', 'image-convert', 'image-pdf', 'markup', 'finish', 'strip', 'rotate-flip'],
  images: ['image-pdf', 'compress', 'image-convert', 'collage', 'strip', 'rotate-flip'],
  pdf: ['shrink', 'pages', 'stamp', 'pdflock', 'pdf', 'pdf-images', 'speech'],
  pdfs: ['pages', 'shrink', 'compare', 'stamp'],
}

const MEDIA_ORDER: Partial<Record<HandoffKind, string[]>> = {
  audio: ['audio', 'audioconvert', 'transcribe', 'audiojoin', 'vocals', 'media', 'spectrum'],
  video: ['media', 'videotransform', 'transcribe', 'videoframes', 'audioconvert'],
  sheet: ['table', 'chart', 'office', 'sheetsplit', 'profile'],
  document: ['office', 'doc-image', 'speech'],
  slides: ['office', 'doc-image'],
  zip: ['archive'],
}

type Payload = { kinds: HandoffKind[]; files: number; text?: string }

/** Best first. Tools with no place in the lists keep the order they came in. */
export function orderTargets<T extends { id: string }>(targets: readonly T[], { kinds, files, text }: Payload): T[] {
  const order: string[] = []
  if (kinds.includes('image')) order.push(...FILE_ORDER[files > 1 ? 'images' : 'image'])
  if (kinds.includes('pdf')) order.push(...FILE_ORDER[files > 1 ? 'pdfs' : 'pdf'])
  for (const kind of kinds) order.push(...(MEDIA_ORDER[kind] ?? []))
  if (text?.trim()) order.push(...TEXT_ORDER[textShape(text)])
  const place = (tool: T) => {
    const index = order.indexOf(tool.id)
    return index < 0 ? order.length : index
  }
  return targets
    .map((tool, index) => ({ tool, index }))
    .sort((a, b) => place(a.tool) - place(b.tool) || a.index - b.index)
    .map((row) => row.tool)
}
