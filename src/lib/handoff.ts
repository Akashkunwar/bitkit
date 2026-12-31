import { tools } from '../registry'
import type { ToolMeta } from '../catalog/types'
import { kindOf } from './fileRoutes'
import { recognise } from './pasteKind'
import { heldInMemory } from './unsaved'

/**
 * What a tool can be sent. CSV, JSON, HTML and code count as text; `sheet` is
 * an Excel file, `document` is Word or RTF.
 */
export type HandoffKind = 'image' | 'pdf' | 'text' | 'audio' | 'video' | 'sheet' | 'document' | 'slides' | 'zip'

export type HandoffPayload = {
  files?: File[]
  text?: string
  from?: string
}

let memory: HandoffPayload | null = null
let screens = 0

heldInMemory(() => memory !== null)

export function fileKind(file: File): HandoffKind | null {
  switch (kindOf(file)) {
    case 'image':
    case 'svg':
      return 'image'
    case 'pdf':
      return 'pdf'
    case 'word':
      return 'document'
    case 'office':
      return /\.(pptx|odp)$/i.test(file.name) ? 'slides' : 'document'
    case 'sheet':
      return /\.xlsx$/i.test(file.name) || file.type.includes('spreadsheetml') ? 'sheet' : 'text'
    case 'markdown':
    case 'json':
    case 'config':
    case 'text':
    case 'html':
      return 'text'
    case 'zip':
      return 'zip'
    case 'video':
      return 'video'
    case 'audio':
      return 'audio'
    default:
      return null
  }
}

export function setHandoff(payload: HandoffPayload): void {
  memory = payload
  screens = 0
}

export function takeHandoff(): HandoffPayload | null {
  const payload = memory
  memory = null
  return payload
}

/**
 * Called on every change of address. A payload is meant for the screen opened
 * right after it was set. When that screen has no use for it, it is dropped
 * here, or the next tool the visitor opens would load it.
 */
export function passScreen(replaced: boolean): void {
  if (!memory) return
  if (screens > 0 && !replaced) memory = null
  screens += 1
}

/** The text of a payload, whether it came as text or as a text file. */
export async function handoffText(payload: HandoffPayload): Promise<string | null> {
  if (payload.text) return payload.text
  const file = payload.files?.find((item) => fileKind(item) === 'text')
  return file ? file.text() : null
}

/** The files of a payload. Text comes as a text file, for a tool that opens files only. */
export function handoffFiles(payload: HandoffPayload): File[] {
  if (payload.files?.length) return payload.files
  return payload.text?.trim() ? [new File([payload.text], 'text.txt', { type: 'text/plain' })] : []
}

export function filesFromBlobs(items: { blob: Blob; name: string }[]): File[] {
  return items.map((item) => new File([item.blob], item.name, { type: item.blob.type || 'application/octet-stream' }))
}

const OFFICE = new Set<HandoffKind | null>(['document', 'slides', 'sheet'])

/**
 * The one place to open something that arrived without a choice of tool.
 * '/share' means there is no single best answer, as with photos, sound and video, and
 * that page lists what can be done.
 */
export function suggestPath(files: File[], text?: string): string {
  if (!files.length && text) {
    const trimmed = text.trim()
    // A shared link has no single best tool either: a QR code, a clean link, a card.
    if (/^https?:\/\/\S+$/i.test(trimmed)) return '/share'
    if (trimmed.split('.').length === 3 && trimmed.length > 40 && !trimmed.includes(' ')) return '/encode'
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return '/json'
    if (recognise(trimmed)?.kind === 'table') return '/table'
    return '/markdown'
  }
  const kinds = files.map(fileKind)
  if (kinds.length && kinds.every((kind) => OFFICE.has(kind))) return '/office'
  if (kinds.length && kinds.every((kind) => kind === 'zip')) return '/archive'
  const images = kinds.length > 0 && kinds.every((k) => k === 'image')
  const pdfs = kinds.length > 0 && kinds.every((k) => k === 'pdf')
  const texts = kinds.length > 0 && kinds.every((k) => k === 'text')
  if (images) {
    if (files.every((f) => f.type === 'image/svg+xml' || f.name.toLowerCase().endsWith('.svg'))) return '/svg'
    return '/share'
  }
  if (pdfs) return files.length > 1 ? '/pages' : '/pdf'
  if (texts) {
    const first = files[0]
    if (first && (first.type.includes('json') || first.name.endsWith('.json'))) return '/json'
    if (first && kindOf(first) === 'sheet') return '/table'
    return '/markdown'
  }
  if (kinds.some((k) => k === 'image') && kinds.some((k) => k === 'pdf')) return '/image-pdf'
  return '/share'
}

export type SendTarget = Pick<ToolMeta, 'id' | 'path' | 'title' | 'endings' | 'hi'> & { accepts: HandoffKind[] }

/**
 * Every tool that can receive a handoff, derived from the registry's
 * `accepts` so a new tool shows up in Send-to without a second list to edit.
 */
export const SEND_TARGETS: SendTarget[] = tools
  .filter((tool) => tool.accepts?.length)
  .map(({ id, path, title, accepts, endings, hi }) => ({ id, path, title, accepts: accepts!, endings, hi }))
