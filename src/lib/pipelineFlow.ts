import { MOVED_IDS } from '../catalog/moved'
import { getTool, tools, type ToolMeta } from '../registry'
import type { HandoffKind } from './handoff'

/**
 * Which tool can follow which in a pipeline. What a tool opens is `accepts` in
 * the catalogue; what it passes on is listed here. A tool passes on what it
 * gives to Send to, or what it downloads. A test compares this list with the
 * tools themselves.
 */

const IMAGE_MAKERS =
  'clipboard compress finish image-convert rotate-flip collage markup exif strip passport cutout carousel meme imagelab picture filters colorkey gif gifedit devicemock mockup imagediff barcode pdf-images paper palette spectrum socialimg videoframes gradient shapes craft tier mix'
const PDF_MAKERS =
  'pdf pages image-pdf forms stamp shrink pdflock signrequest pdfpages pdfflatten pdfcolours pdfclean pdfbookmarks pdfrepair pdfa pdfsign textpdf pdfview letters bizdocs'
const TEXT_MAKERS =
  'ascii picker contrast sitepreview tailwind vision pdf-text json config encode codeformat diff regex cron base boxdraw text lorem styler readability counter mdtable table links convert csvkit profile sqlgen extract mdkit har jsonkit playground transcribe dictation captions notes todo random numwords exchange invoice deadline age meet trip emoji layout'

const all = (ids: string, ...kinds: HandoffKind[]) => ids.split(' ').map((id): [string, HandoffKind[]] => [id, kinds])

export const MAKES: ReadonlyMap<string, readonly HandoffKind[]> = new Map<string, HandoffKind[]>([
  ...all(IMAGE_MAKERS, 'image'),
  ...all(PDF_MAKERS, 'pdf'),
  ...all(TEXT_MAKERS, 'text'),
  ['svg', ['image', 'text']],
  ['svgtools', ['image', 'text']],
  ['imagefx', ['image', 'text']],
  ['diagram', ['text', 'image']],
  ['chart', ['text', 'image']],
  ['graph', ['image']],
  ['codeimage', ['image']],
  ['qr', ['text', 'image']],
  ['appicons', ['zip', 'image']],
  ['sheets', ['image', 'zip', 'text']],
  ['socialfit', ['image', 'zip']],
  ['ocr', ['text', 'pdf']],
  ['markdown', ['pdf', 'text']],
  ['office', ['pdf', 'text']],
  ['doc-image', ['image', 'pdf']],
  ['docgap', ['pdf', 'image']],
  ['pdfinspect', ['pdf', 'text']],
  ['stationery', ['pdf', 'image']],
  ['sheetsplit', ['text', 'sheet']],
  ['audio', ['audio']],
  ['audioconvert', ['audio']],
  ['audiojoin', ['audio']],
  ['speech', ['audio']],
  ['vocals', ['audio']],
  ['media', ['video', 'audio', 'image']],
  ['record', ['video', 'audio']],
  ['videotransform', ['video']],
  ['archive', ['zip', 'image', 'pdf', 'text', 'audio', 'video', 'sheet', 'document', 'slides']],
])

/** A tool by the id a pipeline saved, also when it has since been folded into another. */
export function stepTool(id: string): ToolMeta | undefined {
  return getTool(MOVED_IDS[id] ?? id)
}

export function makes(id: string): readonly HandoffKind[] {
  return MAKES.get(stepTool(id)?.id ?? id) ?? []
}

export function canFollow(before: string, after: string): boolean {
  const passed = makes(before)
  return !!stepTool(after)?.accepts?.some((kind) => passed.includes(kind))
}

/** Tools with several jobs in them, so that one can follow itself: take pages out, then join the rest. */
const REPEATS = new Set(['pages', 'pdfpages'])

/**
 * The tools that can come next. A first step has to pass something on; a last
 * one does not, so a tool that only shows something can still end a pipeline.
 */
export function nextTools(previous: string | null): ToolMeta[] {
  if (previous === null) return tools.filter((tool) => makes(tool.id).length)
  const id = stepTool(previous)?.id
  return tools.filter((tool) => (tool.id !== id || REPEATS.has(tool.id)) && canFollow(previous, tool.id))
}

/** Positions of steps that cannot open what the step before them makes. A step whose tool is gone is not one. */
export function brokenLinks(steps: readonly { toolId: string }[]): number[] {
  return steps.flatMap(({ toolId }, index) => {
    const before = steps[index - 1]?.toolId
    if (!before || !stepTool(before) || !stepTool(toolId)) return []
    return canFollow(before, toolId) ? [] : [index]
  })
}
