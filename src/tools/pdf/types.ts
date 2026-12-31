import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Annotation, Point } from '../../lib/pdfEdit'
import type { Picture } from '../../lib/pdfPicture'

export const TOOL_MODES = [
  'select',
  'edit',
  'text',
  'sign',
  'pen',
  'highlight',
  'underline',
  'strike',
  'line',
  'arrow',
  'box',
  'oval',
  'image',
  'link',
  'note',
  'whiteout',
  'redact',
] as const
export type ToolMode = (typeof TOOL_MODES)[number]

/** Colours and sizes for the next mark. */
export type Look = {
  colour: string
  width: number
  fill: string | null
  textColour: string
  textSize: number
  highlight: string
}

/** What a press on the page puts down in the Sign tool. */
export type Stamp = { kind: 'signature' | 'initials'; picture: Picture } | { kind: 'date'; text: string }

export type Say = (en: string, hi: string) => string

/** A page of an open file, counted from 0. */
export type PageSource = { doc: PDFDocumentProxy; index: number }

export type { Annotation, Point }

const KIND_WORDS: Record<Annotation['kind'], [string, string]> = {
  pen: ['Pen line', 'पेन की लाइन'],
  text: ['Text', 'टेक्स्ट'],
  whiteout: ['White box', 'सफ़ेद बॉक्स'],
  highlight: ['Highlight', 'हाइलाइट'],
  redact: ['Black box', 'काला बॉक्स'],
  image: ['Picture', 'तस्वीर'],
  line: ['Line', 'लाइन'],
  shape: ['Shape', 'आकार'],
  link: ['Link', 'लिंक'],
  note: ['Comment', 'टिप्पणी'],
}

const LINE_WORDS = {
  line: ['Line', 'लाइन'],
  arrow: ['Arrow', 'तीर'],
  underline: ['Underline', 'रेखांकन'],
  strike: ['Strikethrough', 'काटा हुआ'],
} as const

export function markName(ann: Annotation, L: Say): string {
  if (ann.kind === 'text') return `${L('Text', 'टेक्स्ट')}: ${ann.text.replace(/\s+/g, ' ').slice(0, 60)}`
  if (ann.kind === 'note') return `${L('Comment', 'टिप्पणी')}: ${ann.text.replace(/\s+/g, ' ').slice(0, 60)}`
  if (ann.kind === 'link' && ann.page === undefined && ann.url) return `${L('Link', 'लिंक')}: ${ann.url.slice(0, 60)}`
  if (ann.kind === 'shape') return ann.shape === 'box' ? L('Box', 'चौकोर') : L('Oval', 'गोल')
  const [en, hi] = ann.kind === 'line' ? LINE_WORDS[ann.style] : KIND_WORDS[ann.kind]
  return L(en, hi)
}

/** The size a stamp is put down with. It can be changed right after. */
export function stampSize(
  kind: 'signature' | 'initials' | 'image',
  picture: { width: number; height: number },
  page: { w: number; h: number },
) {
  const [wide, tall] =
    kind === 'image'
      ? [page.w * 0.45, page.h * 0.4]
      : kind === 'initials'
        ? [70, 34]
        : [Math.min(150, page.w * 0.5), 64]
  const scale = Math.min(wide / picture.width, tall / picture.height)
  return { w: picture.width * scale, h: picture.height * scale }
}
