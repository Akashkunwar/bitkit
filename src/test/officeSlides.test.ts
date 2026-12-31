import { describe, expect, it } from 'vitest'
import { blocksToText } from '../lib/docBlocks'
import { readOdp } from '../lib/slidesOdp'
import { chartPicture, readPptx } from '../lib/slidesPptx'
import { deckBlocks, fontStack, slideElement, slideTitle, type SlideShape } from '../lib/slides'
import { drawnOutline, presetOutline } from '../lib/slideShapes'
import { parseXml } from '../lib/officeXml'
import { zipStore } from '../lib/zip'

const text = (value: string) => new TextEncoder().encode(value)
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='),
  (ch) => ch.charCodeAt(0),
)
const pack = (files: Record<string, string | Uint8Array>) =>
  zipStore(Object.entries(files).map(([name, data]) => ({ name, data: typeof data === 'string' ? text(data) : data })))

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'
const T = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rels = (list: [string, string, string][]) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(([id, type, target]) => `<Relationship Id="${id}" Type="${T}/${type}" Target="${target}"/>`)
    .join('')}</Relationships>`
/** In inches. */
const xfrm = (x: number, y: number, w: number, h: number, more = '', inner = '') =>
  `<a:xfrm${more}><a:off x="${x * 914400}" y="${y * 914400}"/><a:ext cx="${w * 914400}" cy="${h * 914400}"/>${inner}</a:xfrm>`
const nv = (kind: string, ph = '') =>
  `<p:nv${kind}Pr><p:cNvPr id="1" name="n"/><p:cNv${kind}Pr/><p:nvPr>${ph}</p:nvPr></p:nv${kind}Pr>`
const sp = (props: string, words = '', ph = '') =>
  `<p:sp>${nv('Sp', ph)}<p:spPr>${props}</p:spPr>${words ? `<p:txBody><a:bodyPr/>${words}</p:txBody>` : ''}</p:sp>`
const para = (words: string, props = '', run = '') => `<a:p>${props}<a:r><a:rPr${run}/><a:t>${words}</a:t></a:r></a:p>`
const tree = (inner: string, bg = '') => `<p:cSld>${bg}<p:spTree>${inner}</p:spTree></p:cSld>`

function deck(first: string, more: Record<string, string | Uint8Array> = {}, links: [string, string, string][] = []) {
  return pack({
    '_rels/.rels': rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': `<p:presentation ${NS}><p:sldIdLst><p:sldId id="257" r:id="rId8"/><p:sldId id="256" r:id="rId7"/><p:sldId id="258" r:id="rId9"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([
      ['rId7', 'slide', 'slides/slide1.xml'],
      ['rId8', 'slide', 'slides/slide2.xml'],
      ['rId9', 'slide', 'slides/slide3.xml'],
    ]),
    // Shown first, although its number is higher.
    'ppt/slides/slide2.xml': `<p:sld ${NS}>${tree(first)}</p:sld>`,
    'ppt/slides/_rels/slide2.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ...links]),
    'ppt/slides/slide1.xml': `<p:sld ${NS}>${tree(sp('', para('Second'), '<p:ph type="title"/>'))}</p:sld>`,
    'ppt/slides/_rels/slide1.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]),
    'ppt/slides/slide3.xml': `<p:sld ${NS} show="0">${tree(sp('', para('Not shown'), '<p:ph type="title"/>'))}</p:sld>`,
    'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout ${NS}>${tree(
      sp(xfrm(1, 0.5, 10, 1), para('Click to add title'), '<p:ph type="title"/>') +
        sp(xfrm(1, 2, 10, 4), '', '<p:ph idx="1"/>'),
    )}</p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    'ppt/slideMasters/slideMaster1.xml': `<p:sldMaster ${NS}>${tree(
      sp(`${xfrm(0, 7, 13, 0.5)}<a:prstGeom prst="rect"/><a:solidFill><a:schemeClr val="accent1"/></a:solidFill>`),
      '<p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill></p:bgPr></p:bg>',
    )}<p:clrMap bg1="lt1" tx1="dk1" accent1="accent1"/><p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="4400" b="1"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr marL="228600" indent="-228600"><a:buChar char="•"/><a:defRPr sz="2800"/></a:lvl1pPr><a:lvl2pPr marL="685800" indent="-228600"><a:buAutoNum type="arabicPeriod"/><a:defRPr sz="2400"/></a:lvl2pPr></p:bodyStyle></p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['rId1', 'theme', '../theme/theme1.xml']]),
    'ppt/theme/theme1.xml': `<a:theme ${NS}><a:themeElements><a:clrScheme name="x"><a:dk1><a:sysClr val="windowText" lastClr="112233"/></a:dk1><a:lt1><a:srgbClr val="FFFFF0"/></a:lt1><a:accent1><a:srgbClr val="FF8000"/></a:accent1></a:clrScheme><a:fontScheme name="x"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont><a:minorFont><a:latin typeface="Verdana"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`,
    ...more,
  })
}
const own = (shapes: SlideShape[]) => shapes.filter((shape) => !shape.behind)

describe('PowerPoint slides', () => {
  it('puts slides in the order of the show, with what the design hands down', async () => {
    const { deck: made, lost } = await readPptx(
      deck(
        sp('', para('Our plan'), '<p:ph type="title"/>') +
          sp('', para('Big') + para('small', '<a:pPr lvl="1"/>') + para('next', '<a:pPr lvl="1"/>'), '<p:ph idx="1"/>'),
      ),
    )
    expect([made.width, made.height]).toEqual([1280, 720])
    expect(made.slides.map(slideTitle)).toEqual(['Our plan', 'Second'])
    expect(lost).toEqual({ hiddenSlides: 1 })
    const [slide] = made.slides
    expect(slide.background).toEqual({ kind: 'color', color: 'rgb(255, 255, 240)' })
    expect(slide.shapes[0]).toMatchObject({ behind: true, fill: { color: 'rgb(255, 128, 0)' }, y: 672 })
    const [title, body] = own(slide.shapes)
    expect(title).toMatchObject({ x: 96, y: 48, w: 960, h: 96, role: 'title' })
    expect(title.text?.paras[0]).toMatchObject({
      align: 'center',
      runs: [{ bold: true, font: 'Georgia', color: 'rgb(17, 34, 51)' }],
    })
    expect(title.text?.paras[0].runs[0].size).toBeCloseTo(58.67, 1)
    expect(body.text?.paras.map((one) => one.bullet?.text)).toEqual(['•', '1.', '2.'])
    expect(body.text?.paras[1].runs[0]).toMatchObject({ size: 32, font: 'Verdana' })
    // What the design says in its empty boxes is not on the slide.
    expect(blocksToText(deckBlocks(made))).not.toContain('Click to add')
    expect(deckBlocks(made).slice(0, 4)).toMatchObject([
      { kind: 'h', runs: [{ text: 'Our plan' }] },
      { kind: 'li', depth: 0, marker: '•' },
      { kind: 'li', depth: 1, marker: '1.' },
      { kind: 'li', depth: 1, marker: '2.' },
    ])
  })

  it('places shapes in groups, pictures with their cut, and tables', async () => {
    const group = `<p:grpSp><p:nvGrpSpPr/><p:grpSpPr>${xfrm(2, 2, 4, 2, '', '<a:chOff x="0" y="0"/><a:chExt cx="1828800" cy="914400"/>')}</p:grpSpPr>${sp(`${xfrm(1, 0.5, 0.5, 0.25)}<a:prstGeom prst="ellipse"/><a:solidFill><a:srgbClr val="00FF00"><a:alpha val="50000"/></a:srgbClr></a:solidFill><a:ln w="25400"><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill><a:tailEnd type="triangle"/></a:ln>`)}</p:grpSp>`
    const picture = `<p:pic>${nv('Pic')}<p:blipFill><a:blip r:embed="rId2"/><a:srcRect l="25000"/></p:blipFill><p:spPr>${xfrm(0, 0, 1, 1)}</p:spPr></p:pic>`
    const cell = (words: string, more = '') =>
      `<a:tc${more}><a:txBody><a:bodyPr/>${para(words)}</a:txBody><a:tcPr/></a:tc>`
    const table = `<p:graphicFrame>${nv('GraphicFrame')}<p:xfrm><a:off x="914400" y="914400"/><a:ext cx="1828800" cy="914400"/></p:xfrm><a:graphic><a:graphicData><a:tbl><a:tblGrid><a:gridCol w="914400"/><a:gridCol w="914400"/></a:tblGrid><a:tr h="457200">${cell('Wide', ' gridSpan="2"')}${cell('', ' hMerge="1"')}</a:tr><a:tr h="457200">${cell('a')}${cell('b')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`
    const { deck: made } = await readPptx(
      deck(group + picture + table, { 'ppt/media/a.png': PNG }, [['rId2', 'image', '../media/a.png']]),
    )
    const [oval, photo, grid] = own(made.slides[0].shapes)
    expect(oval).toMatchObject({ x: 384, y: 288, w: 96, h: 48, fill: { color: 'rgba(0, 255, 0, 0.5)' } })
    expect(oval.line).toMatchObject({ color: 'rgb(0, 0, 255)', end: true })
    expect(photo.picture).toMatchObject({ cut: { left: 0.25, right: 0 } })
    const cuts = new Map()
    const drawn = deckBlocks(made, 'en', cuts).filter((block) => block.kind === 'image')
    expect(cuts.get(drawn[0])).toMatchObject({ left: 0.25 })
    expect(grid.table?.rows[0].cells.map((one) => [one.across, one.covered])).toEqual([
      [2, false],
      [1, true],
    ])

    const page = slideElement(made, made.slides[0])
    expect(page.style.width).toBe('1280px')
    expect(page.querySelectorAll('td')).toHaveLength(3)
    expect(parseFloat(page.querySelector('img')!.style.left)).toBeCloseTo(-33.33, 1)
  })

  it('says what a slide cannot show', async () => {
    const film = `<p:pic><p:nvPicPr><p:cNvPr id="1" name="n"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="rId5"/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/></p:blipFill><p:spPr>${xfrm(0, 0, 1, 1)}</p:spPr></p:pic>`
    const odd = sp(
      `${xfrm(0, 0, 1, 1)}<a:prstGeom prst="swooshArrow"/><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill>`,
    )
    const { lost } = await readPptx(
      deck(
        film + odd,
        {
          'ppt/media/a.emf': new Uint8Array([1, 0, 0, 0]),
          'ppt/notesSlides/n.xml': `<p:notes ${NS}>${tree(sp('', para('Say hello'), '<p:ph type="body" idx="1"/>'))}</p:notes>`,
        },
        [
          ['rId2', 'image', '../media/a.emf'],
          ['rId3', 'notesSlide', '../notesSlides/n.xml'],
        ],
      ),
    )
    expect(lost).toEqual({ hiddenSlides: 1, media: 1, pictures: 1, shapes: 1, notes: 1 })
  })

  it('draws a chart again from its saved numbers', () => {
    const cache = (kind: string, list: string[]) =>
      `<c:${kind}Ref><c:${kind}Cache>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:${kind}Cache></c:${kind}Ref>`
    const root = parseXml(
      `<c:chartSpace ${NS}><c:chart><c:plotArea><c:barChart><c:ser><c:tx>${cache('str', ['Cakes'])}</c:tx><c:cat>${cache('str', ['Jan', 'Feb'])}</c:cat><c:val>${cache('num', ['3', '5'])}</c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`,
    )
    const address = chartPicture(root, 400, 300)!
    const svg = new TextDecoder().decode(Uint8Array.from(atob(address.split(',')[1]), (ch) => ch.charCodeAt(0)))
    expect(svg).toContain('Jan')
    expect(
      chartPicture(
        parseXml(`<c:chartSpace ${NS}><c:chart><c:plotArea><c:stockChart/></c:plotArea></c:chart></c:chartSpace>`),
        4,
        3,
      ),
    ).toBeNull()
  })
})

describe('slide shapes', () => {
  it('follows a hand-drawn path with its sums', () => {
    const drawn = parseXml(
      `<a:custGeom ${NS}><a:gdLst><a:gd name="half" fmla="*/ w 1 2"/></a:gdLst><a:pathLst><a:path w="100" h="100"><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="100" y="50"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>`,
    )!
    expect(drawnOutline(drawn, 200, 100)?.paths[0].d).toBe('M0 0L200 50Z')
  })
  it('knows its shapes and admits the others', () => {
    const none = new Map<string, number>()
    expect(presetOutline('rightArrow', 200, 100, none)?.paths[0].d).toBe(
      'M0 75L0 25L150 25L150 0L200 50L150 100L150 75Z',
    )
    expect(presetOutline('swooshArrow', 10, 10, none)).toBeNull()
  })
  it('keeps a font name from saying more than a name', () => {
    expect(fontStack(`x'; background: url(//a)`)).not.toMatch(/[;:(]/)
  })
})

describe('LibreOffice slides', () => {
  const ODF =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"'
  it('reads boxes, points, colours and the page behind them', async () => {
    const { deck: made, lost } = await readOdp(
      pack({
        'styles.xml': `<office:document-styles ${ODF}><office:automatic-styles><style:page-layout style:name="PM1"><style:page-layout-properties fo:page-width="25.4cm" fo:page-height="14.2875cm"/></style:page-layout><style:style style:name="dp1" style:family="drawing-page"><style:drawing-page-properties draw:fill="solid" draw:fill-color="#eeeeff"/></style:style></office:automatic-styles><office:master-styles><style:master-page style:name="M" style:page-layout-name="PM1" draw:style-name="dp1"/></office:master-styles></office:document-styles>`,
        'content.xml': `<office:document-content ${ODF}><office:automatic-styles><style:style style:name="g1" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="#ff0000" draw:stroke="none"/></style:style><style:style style:name="T1" style:family="text"><style:text-properties fo:font-size="18pt" fo:font-weight="bold"/></style:style></office:automatic-styles><office:body><office:presentation><draw:page draw:master-page-name="M">
          <draw:frame presentation:class="title" svg:x="2.54cm" svg:y="1.27cm" svg:width="20cm" svg:height="2cm"><draw:text-box><text:p><text:span text:style-name="T1">नमस्ते</text:span></text:p></draw:text-box></draw:frame>
          <draw:custom-shape draw:style-name="g1" svg:x="0cm" svg:y="0cm" svg:width="2.54cm" svg:height="2.54cm"><text:p/><draw:enhanced-geometry draw:type="ellipse"/></draw:custom-shape>
          <presentation:notes><draw:frame><draw:text-box><text:p>Say it slowly</text:p></draw:text-box></draw:frame></presentation:notes>
        </draw:page></office:presentation></office:body></office:document-content>`,
      }),
    )
    expect(Math.round(made.width)).toBe(960)
    const [slide] = made.slides
    expect(slide.background).toEqual({ kind: 'color', color: '#eeeeff' })
    expect(slideTitle(slide)).toBe('नमस्ते')
    expect(slide.shapes[0].text?.paras[0].runs[0]).toMatchObject({ size: 24, bold: true })
    expect(slide.shapes[1]).toMatchObject({ fill: { color: '#ff0000' }, line: null })
    expect(lost).toEqual({ notes: 1 })
  })
})
