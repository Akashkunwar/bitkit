/**
 * What a PDF report holds, and how it is written out. Nothing here needs the
 * PDF library, so the page can show before pdfInspect.ts has been fetched.
 */
export type PageSizeGroup = {
  widthPt: number
  heightPt: number
  widthMm: number
  heightMm: number
  widthIn: number
  heightIn: number
  name: string | null
  orientation: 'portrait' | 'landscape' | 'square'
  /** 1-based page numbers with this size. */
  pages: number[]
}

export type FontInfo = { name: string; type: string; subset: boolean; embedded: boolean; count: number }

export type ImageInfo = {
  width: number
  height: number
  codec: string
  bitsPerComponent: number | null
  colorSpace: string
  bytes: number
  /** A soft mask or stencil used for another image's transparency. */
  mask: boolean
}

export type AttachmentInfo = {
  name: string
  description: string
  size: number
  mime: string
  /** Decoded file bytes, or null when the stream uses a filter that cannot be decoded here. */
  data: Uint8Array | null
}

export type EncryptionInfo = {
  encrypted: boolean
  method?: string
  revision?: number
  /** Things readers are told not to allow. Empty when everything is allowed. */
  denied?: string[]
}

export type SafetyInfo = {
  javascript: number
  openAction: boolean
  additionalActions: number
  launch: number
  uri: number
  submitForm: number
  importData: number
  remoteGoTo: number
}

export type SizeBreakdown = { images: number; fonts: number; content: number; other: number }

export type InspectReport = {
  fileSize: number
  version: string | null
  catalogVersion: string | null
  pageCount: number
  pageSizes: PageSizeGroup[]
  info: Record<string, string>
  xmp: boolean
  tagged: boolean
  outline: boolean
  encryption: EncryptionInfo
  /** Locked, and the password is not known, so names and contents could not be read. */
  scrambled: boolean
  fonts: FontInfo[]
  images: ImageInfo[]
  attachments: AttachmentInfo[]
  colorSpaces: string[]
  forms: { fields: number; signatures: number; xfa: boolean }
  safety: SafetyInfo
  objects: { type: string; count: number }[]
  objectTotal: number
  objectStreams: number
  sizes: SizeBreakdown
  notes: string[]
}

// ---------------------------------------------------------------- text + export

export type TextStats = { words: number; characters: number; charactersNoSpaces: number; pagesWithText: number }

export function textStats(pages: string[]): TextStats {
  let words = 0
  let characters = 0
  let charactersNoSpaces = 0
  let pagesWithText = 0
  for (const page of pages) {
    const trimmed = page.trim()
    if (trimmed) pagesWithText += 1
    words += trimmed ? trimmed.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0
    characters += [...page].length
    charactersNoSpaces += [...page.replace(/\s+/g, '')].length
  }
  return { words, characters, charactersNoSpaces, pagesWithText }
}

export function percentages(sizes: SizeBreakdown): Record<keyof SizeBreakdown, number> {
  const total = sizes.images + sizes.fonts + sizes.content + sizes.other || 1
  return {
    images: (sizes.images / total) * 100,
    fonts: (sizes.fonts / total) * 100,
    content: (sizes.content / total) * 100,
    other: (sizes.other / total) * 100,
  }
}

/** The report without attachment bytes, ready for JSON. */
export function reportForExport(report: InspectReport, text?: TextStats | null) {
  return {
    ...report,
    attachments: report.attachments.map(({ data: _data, ...rest }) => rest),
    text: text ?? null,
  }
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

const cell = (value: string | number) => String(value).replaceAll('|', '\\|')

export function reportToMarkdown(report: InspectReport, name: string, text?: TextStats | null): string {
  const lines: string[] = [`# PDF report: ${name}`, '']
  lines.push(`- File size: ${fmtBytes(report.fileSize)}`)
  lines.push(
    `- PDF version: ${report.version ?? 'unknown'}${report.catalogVersion ? ` (catalog says ${report.catalogVersion})` : ''}`,
  )
  lines.push(`- Pages: ${report.pageCount}`)
  lines.push(
    `- Encryption: ${report.encryption.encrypted ? `${report.encryption.method}${report.encryption.denied?.length ? `; restricts ${report.encryption.denied.join(', ')}` : ''}` : 'none'}`,
  )
  lines.push(
    `- XMP metadata: ${report.xmp ? 'yes' : 'no'} · Tagged: ${report.tagged ? 'yes' : 'no'} · Bookmarks: ${report.outline ? 'yes' : 'no'}`,
  )
  if (text) lines.push(`- Text: ${text.words} words, ${text.characters} characters`)
  lines.push('', '## Page sizes', '', '| Size | mm | in | Orientation | Pages |', '| --- | --- | --- | --- | --- |')
  for (const g of report.pageSizes) {
    lines.push(
      `| ${g.name ?? 'Custom'} | ${g.widthMm} × ${g.heightMm} | ${g.widthIn} × ${g.heightIn} | ${g.orientation} | ${g.pages.length} |`,
    )
  }
  const info = Object.entries(report.info)
  if (info.length) {
    lines.push('', '## Metadata', '')
    for (const [key, value] of info) lines.push(`- ${key}: ${value}`)
  }
  lines.push('', '## Fonts', '')
  if (report.fonts.length) {
    lines.push('| Font | Type | Subset | Embedded |', '| --- | --- | --- | --- |')
    for (const f of report.fonts) {
      lines.push(`| ${cell(f.name)} | ${f.type} | ${f.subset ? 'yes' : 'no'} | ${f.embedded ? 'yes' : 'no'} |`)
    }
  } else lines.push('None.')
  lines.push('', '## Images', '')
  if (report.images.length) {
    lines.push('| Pixels | Codec | Colour | Bytes |', '| --- | --- | --- | --- |')
    for (const img of report.images) {
      lines.push(
        `| ${img.width} × ${img.height}${img.mask ? ' (mask)' : ''} | ${img.codec} | ${img.colorSpace} | ${fmtBytes(img.bytes)} |`,
      )
    }
  } else lines.push('None.')
  lines.push('', '## Attachments', '')
  if (report.attachments.length) for (const a of report.attachments) lines.push(`- ${a.name} (${fmtBytes(a.size)})`)
  else lines.push('None.')
  lines.push('', '## Colour spaces', '', report.colorSpaces.length ? report.colorSpaces.join(', ') : 'None declared.')
  const s = report.safety
  lines.push(
    '',
    '## Safety',
    '',
    `- Form fields: ${report.forms.fields} (signatures: ${report.forms.signatures}${report.forms.xfa ? ', XFA form' : ''})`,
    `- JavaScript: ${s.javascript}`,
    `- Open action: ${s.openAction ? 'yes' : 'no'} · Additional actions: ${s.additionalActions}`,
    `- Launch actions: ${s.launch} · Web links: ${s.uri} · Form submits: ${s.submitForm} · Remote go-to: ${s.remoteGoTo}`,
  )
  const pct = percentages(report.sizes)
  lines.push(
    '',
    '## Size',
    '',
    `- Images: ${fmtBytes(report.sizes.images)} (${pct.images.toFixed(1)}%)`,
    `- Fonts: ${fmtBytes(report.sizes.fonts)} (${pct.fonts.toFixed(1)}%)`,
    `- Page content: ${fmtBytes(report.sizes.content)} (${pct.content.toFixed(1)}%)`,
    `- Other: ${fmtBytes(report.sizes.other)} (${pct.other.toFixed(1)}%)`,
    '',
    '## Objects',
    '',
    `${report.objectTotal} indirect objects.`,
    '',
  )
  for (const o of report.objects) lines.push(`- ${o.type}: ${o.count}`)
  if (report.notes.length) {
    lines.push('', '## Notes', '')
    for (const note of report.notes) lines.push(`- ${note}`)
  }
  return lines.join('\n') + '\n'
}
