/**
 * Document blocks into a Word (.docx) file, without a conversion service.
 * Reading one is in `docxRead.ts`.
 */
import { zipStore, type ZipEntry } from './zip'
import { cellRuns, safeHref, type DocBlock, type ImageBlock, type Run, type TableBlock } from './docBlocks'
import { addressBytes, pictureKind } from './docPicture'

export { docxBlocksFromXml, readDocx } from './docxRead'

const enc = new TextEncoder()

// Control characters are illegal in XML 1.0 and make Word refuse the file.
// eslint-disable-next-line no-control-regex
const ILLEGAL_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replace(ILLEGAL_XML, '')
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`

const RELATION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

/** Everything the document points to: web addresses, and pictures that go in the file beside it. */
class Relations {
  readonly media: ZipEntry[] = []
  private readonly lines = [`<Relationship Id="rId1" Type="${RELATION}/styles" Target="styles.xml"/>`]
  private readonly links = new Map<string, string>()
  private readonly pictures = new Map<string, string | null>()

  private add(type: string, target: string, external = false): string {
    const id = `rId${this.lines.length + 1}`
    const mode = external ? ' TargetMode="External"' : ''
    this.lines.push(`<Relationship Id="${id}" Type="${RELATION}/${type}" Target="${escapeXml(target)}"${mode}/>`)
    return id
  }

  link(href: string): string {
    const known = this.links.get(href)
    if (known) return known
    const id = this.add('hyperlink', href, true)
    this.links.set(href, id)
    return id
  }

  /** Null for a kind that Word cannot be sure to open: see `drawablePictures`. */
  picture(src: string): string | null {
    const known = this.pictures.get(src)
    if (known !== undefined) return known
    const data = addressBytes(src)
    const kind = data && pictureKind(data)
    let id: string | null = null
    if (data && (kind === 'png' || kind === 'jpeg' || kind === 'gif')) {
      const name = `picture${this.media.length + 1}.${kind}`
      this.media.push({ name: `word/media/${name}`, data })
      id = this.add('image', `media/${name}`)
    }
    this.pictures.set(src, id)
    return id
  }

  xml(): string {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.lines.join('')}</Relationships>`
  }
}

/** Half-point sizes, matching Word's own heading scale closely enough. */
const HEADING_SIZES = [32, 26, 22, 20]

function stylesXml(): string {
  const headings = HEADING_SIZES.map(
    (size, i) =>
      `<w:style w:type="paragraph" w:styleId="Heading${i + 1}"><w:name w:val="heading ${i + 1}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${240 - i * 40}" w:after="120"/><w:outlineLvl w:val="${i}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`,
  ).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${headings}<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/></w:rPr></w:style></w:styles>`
}

function runXml(run: Run, relations: Relations): string {
  const props: string[] = []
  const href = safeHref(run.href)
  if (run.mono) props.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>')
  if (run.bold) props.push('<w:b/>')
  if (run.italic) props.push('<w:i/>')
  if (href) props.push('<w:color w:val="0563C1"/><w:u w:val="single"/>')
  const rPr = props.length ? `<w:rPr>${props.join('')}</w:rPr>` : ''
  const text = run.text
    .split('\n')
    // xml:space="preserve" keeps the spaces between styled runs from collapsing.
    .map((line) => (line ? `<w:t xml:space="preserve">${escapeXml(line)}</w:t>` : ''))
    .join('<w:br/>')
  const xml = `<w:r>${rPr}${text}</w:r>`
  return href ? `<w:hyperlink r:id="${relations.link(href)}">${xml}</w:hyperlink>` : xml
}

function paragraphXml(runs: Run[], relations: Relations, pPr = ''): string {
  return `<w:p>${pPr}${runs.map((run) => runXml(run, relations)).join('')}</w:p>`
}

/** An A4 page less its margins, in the twentieths of a point Word counts in. */
const TEXT_WIDTH = { portrait: 9638, landscape: 14570 }

function tableXml(block: TableBlock, relations: Relations, textWidth: number): string {
  const { rows, header } = block
  const cols = Math.max(...rows.map((row) => row.length))
  const width = Math.floor(textWidth / cols)
  const borders =
    '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="C8C8C8"/><w:left w:val="single" w:sz="4" w:color="C8C8C8"/><w:bottom w:val="single" w:sz="4" w:color="C8C8C8"/><w:right w:val="single" w:sz="4" w:color="C8C8C8"/><w:insideH w:val="single" w:sz="4" w:color="C8C8C8"/><w:insideV w:val="single" w:sz="4" w:color="C8C8C8"/></w:tblBorders>'
  const grid = `<w:tblGrid>${new Array(cols).fill(`<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>`
  const body = rows
    .map((_, r) => {
      const bold = header && r === 0
      const cells = new Array(cols)
        .fill(0)
        .map((_, c) => {
          const shade = bold ? '<w:shd w:val="clear" w:fill="F1F4F4"/>' : ''
          const side = block.right?.[c] ? '<w:pPr><w:jc w:val="right"/></w:pPr>' : ''
          const runs = cellRuns(block, r, c).map((run) => (bold ? { ...run, bold } : run))
          return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${shade}</w:tcPr>${paragraphXml(runs, relations, side)}</w:tc>`
        })
        .join('')
      const trPr = bold ? '<w:trPr><w:tblHeader/></w:trPr>' : ''
      return `<w:tr>${trPr}${cells}</w:tr>`
    })
    .join('')
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${borders}</w:tblPr>${grid}${body}</w:tbl>`
}

function imageXml(block: ImageBlock, relations: Relations, number: number, landscape: boolean): string {
  const id = relations.picture(block.src)
  const alt = escapeXml(block.alt)
  if (!id) return alt ? paragraphXml([{ text: `[${block.alt}]`, italic: true }], relations) : ''
  // Never wider or taller than the text of a page.
  const [wide, high] = landscape ? [971, 610] : [642, 940]
  const scale = Math.min(1, wide / block.width, high / block.height)
  const cx = Math.max(1, Math.round(block.width * scale * 9525))
  const cy = Math.max(1, Math.round(block.height * scale * 9525))
  const name = `Picture ${number}`
  return `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${number}" name="${name}" descr="${alt}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${number}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
}

function bodyXml(blocks: DocBlock[], relations: Relations, landscape: boolean): string {
  const out: string[] = []
  let pictures = 0
  for (const block of blocks) {
    if (block.kind === 'h') {
      out.push(paragraphXml(block.runs, relations, `<w:pPr><w:pStyle w:val="Heading${block.level}"/></w:pPr>`))
    } else if (block.kind === 'p') {
      out.push(paragraphXml(block.runs, relations, '<w:pPr><w:spacing w:after="120"/></w:pPr>'))
    } else if (block.kind === 'li') {
      const indent = 360 + block.depth * 360
      out.push(
        paragraphXml(
          [{ text: `${block.marker} ` }, ...block.runs],
          relations,
          `<w:pPr><w:spacing w:after="60"/><w:ind w:left="${indent}" w:hanging="360"/></w:pPr>`,
        ),
      )
    } else if (block.kind === 'pre') {
      for (const line of block.text.split('\n')) {
        out.push(
          paragraphXml([{ text: line || ' ', mono: true }], relations, '<w:pPr><w:pStyle w:val="Code"/></w:pPr>'),
        )
      }
    } else if (block.kind === 'image') {
      pictures += 1
      out.push(imageXml(block, relations, pictures, landscape))
    } else if (block.kind === 'table') {
      out.push(tableXml(block, relations, TEXT_WIDTH[landscape ? 'landscape' : 'portrait']))
      // Word needs a paragraph after a table, or adjacent tables merge into one.
      out.push('<w:p/>')
    } else {
      out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
    }
  }
  if (!out.length) out.push('<w:p/>')
  return out.join('')
}

const NAMESPACES = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  `xmlns:r="${RELATION}"`,
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',
].join(' ')

/** Pictures must be PNG, JPEG or GIF. Send the blocks through `drawablePictures` first if they may be anything else. */
export function buildDocx(blocks: DocBlock[], { landscape = false }: { landscape?: boolean } = {}): Uint8Array {
  const relations = new Relations()
  const body = bodyXml(blocks, relations, landscape)
  const size = landscape ? 'w:w="16838" w:h="11906" w:orient="landscape"' : 'w:w="11906" w:h="16838"'
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${NAMESPACES}><w:body>${body}<w:sectPr><w:pgSz ${size}/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`
  return zipStore([
    { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: enc.encode(ROOT_RELS) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(relations.xml()) },
    { name: 'word/styles.xml', data: enc.encode(stylesXml()) },
    { name: 'word/document.xml', data: enc.encode(document) },
    ...relations.media,
  ])
}
