import { describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts, degrees } from '@cantoo/pdf-lib'
import { PDFDocument as ForkDocument } from '@cantoo/pdf-lib'
import {
  autoLandscape,
  addMarginsPdf,
  displaySize,
  fitInto,
  grow,
  interleaveOrder,
  interleavePdfs,
  interleaveSingle,
  nUpCells,
  nUpGrid,
  nUpPdf,
  pickPages,
  placeRotated,
  recentre,
  resizePdf,
  reverseOrder,
  selectPages,
  sheetSize,
  sidesForRotation,
} from '../lib/pdfPageTools'
import {
  buildTextPdf,
  cleanText,
  expandTabs,
  layoutText,
  paginate,
  wrapLine,
  type TextPdfOptions,
} from '../lib/textPdf'
import { unsupportedChars } from '../lib/winAnsi'
import {
  ALL_ALLOWED,
  LockError,
  canOpen,
  changePdfPassword,
  fromPermissionFlags,
  isEncrypted,
  isRestrictOnly,
  protectPdf,
  removePdfPassword,
  restrictPdf,
  toForkPermissions,
} from '../lib/pdfLock'
import {
  codecName,
  describeEncryption,
  formatPdfDate,
  groupPageSizes,
  inspectPdfBytes,
  paperName,
  percentages,
  reportForExport,
  reportToMarkdown,
  textStats,
} from '../lib/pdfInspect'
import { blocksToStandaloneHtml } from '../lib/pdfText'
import type { DocBlock } from '../lib/docBlocks'

async function makePdf(sizes: [number, number][], rotate = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  sizes.forEach(([w, h], i) => {
    const page = doc.addPage([w, h])
    page.drawText(`Page ${i + 1}`, { x: 20, y: h - 40, size: 12, font })
    if (rotate) page.setRotation(degrees(rotate))
  })
  return doc.save()
}

async function pageSizes(bytes: Uint8Array): Promise<{ w: number; h: number }[]> {
  const doc = await PDFDocument.load(bytes)
  return doc.getPages().map((p) => {
    const box = p.getMediaBox()
    return { w: Math.round(box.width * 100) / 100, h: Math.round(box.height * 100) / 100 }
  })
}

const A4: [number, number] = [595.28, 841.89]

describe('pdf page tools: layout maths', () => {
  it('lays out N-up grids for each count and orientation', () => {
    expect(nUpGrid(2, false)).toEqual({ cols: 1, rows: 2 })
    expect(nUpGrid(2, true)).toEqual({ cols: 2, rows: 1 })
    expect(nUpGrid(4, false)).toEqual({ cols: 2, rows: 2 })
    expect(nUpGrid(6, false)).toEqual({ cols: 2, rows: 3 })
    expect(nUpGrid(8, true)).toEqual({ cols: 4, rows: 2 })
    expect(nUpGrid(9, true)).toEqual({ cols: 3, rows: 3 })
    expect(nUpGrid(16, false)).toEqual({ cols: 4, rows: 4 })
  })

  it('computes cell rects with margin and gutter, in both reading orders', () => {
    const sheet = { width: 200, height: 100 }
    const across = nUpCells(sheet, { cols: 2, rows: 2 }, 10, 10, 'across')
    // (200 - 20 - 10) / 2 = 85 wide, (100 - 20 - 10) / 2 = 35 tall
    expect(across[0]).toEqual({ x: 10, y: 55, width: 85, height: 35 })
    expect(across[1]).toEqual({ x: 105, y: 55, width: 85, height: 35 })
    expect(across[2]).toEqual({ x: 10, y: 10, width: 85, height: 35 })
    const down = nUpCells(sheet, { cols: 2, rows: 2 }, 10, 10, 'down')
    expect(down[1]).toEqual({ x: 10, y: 10, width: 85, height: 35 })
    expect(down[2]).toEqual({ x: 105, y: 55, width: 85, height: 35 })
    expect(() => nUpCells(sheet, { cols: 2, rows: 2 }, 60, 0, 'across')).toThrow(/no room/)
  })

  it('fits and centres keeping aspect', () => {
    const fit = fitInto(100, 200, { x: 0, y: 0, width: 100, height: 100 })
    expect(fit).toEqual({ x: 25, y: 0, width: 50, height: 100, scale: 0.5 })
    expect(fitInto(10, 10, { x: 5, y: 5, width: 40, height: 20 }).scale).toBe(2)
  })

  it('picks landscape for 2-up portrait pages and portrait for 4-up', () => {
    const page = { width: A4[0], height: A4[1] }
    const sheet = sheetSize('a4')
    expect(autoLandscape(page, sheet, 2, 0, 0)).toBe(true)
    expect(autoLandscape(page, sheet, 4, 0, 0)).toBe(false)
  })

  it('anchors rotated pages so they land inside the target', () => {
    expect(placeRotated({ x: 10, y: 20, width: 200, height: 100 }, 1, 100, 200, 90)).toEqual({
      x: 10,
      y: 120,
      rotate: -90,
    })
    expect(placeRotated({ x: 0, y: 0, width: 100, height: 200 }, 2, 50, 100, 180)).toEqual({
      x: 100,
      y: 200,
      rotate: -180,
    })
    expect(placeRotated({ x: 0, y: 0, width: 200, height: 100 }, 1, 100, 200, 270)).toEqual({
      x: 200,
      y: 0,
      rotate: -270,
    })
    expect(displaySize(100, 200, 90)).toEqual({ width: 200, height: 100 })
  })

  it('interleaves fronts and reversed backs', () => {
    expect(interleaveOrder(3, 3, true)).toEqual([
      { file: 0, index: 0 },
      { file: 1, index: 2 },
      { file: 0, index: 1 },
      { file: 1, index: 1 },
      { file: 0, index: 2 },
      { file: 1, index: 0 },
    ])
    expect(interleaveOrder(3, 1, false).map((r) => `${r.file}:${r.index}`)).toEqual(['0:0', '1:0', '0:1', '0:2'])
    expect(interleaveSingle(6, true)).toEqual([0, 5, 1, 4, 2, 3])
    expect(interleaveSingle(6, false)).toEqual([0, 3, 1, 4, 2, 5])
    expect(interleaveSingle(5, false)).toEqual([0, 3, 1, 4, 2])
  })

  it('lists odd, even, and every Nth page', () => {
    expect(pickPages(7, 'odd')).toEqual([0, 2, 4, 6])
    expect(pickPages(7, 'even')).toEqual([1, 3, 5])
    expect(pickPages(10, 'nth', 3, 3)).toEqual([2, 5, 8])
    expect(pickPages(10, 'nth', 4, 1)).toEqual([0, 4, 8])
    expect(reverseOrder(4)).toEqual([3, 2, 1, 0])
  })

  it('maps visible margins to unrotated sides', () => {
    const sides = { top: 1, right: 2, bottom: 3, left: 4 }
    expect(sidesForRotation(sides, 0)).toEqual(sides)
    expect(sidesForRotation(sides, 90)).toEqual({ left: 1, top: 2, right: 3, bottom: 4 })
    expect(sidesForRotation(sides, 180)).toEqual({ left: 2, right: 4, top: 3, bottom: 1 })
    expect(sidesForRotation(sides, 270)).toEqual({ left: 3, top: 4, right: 1, bottom: 2 })
    expect(grow({ x: 0, y: 0, width: 100, height: 100 }, sides)).toEqual({ x: -4, y: -3, width: 106, height: 104 })
    expect(recentre({ x: 0, y: 0, width: 100, height: 100 }, 50, 150)).toEqual({
      x: 25,
      y: -25,
      width: 50,
      height: 150,
    })
  })
})

describe('pdf page tools: files', () => {
  it('N-up puts 5 pages on 2 sheets at 4-up', async () => {
    const src = await makePdf(Array.from({ length: 5 }, () => A4))
    const out = await nUpPdf(src, {
      count: 4,
      sheet: 'a4',
      orientation: 'auto',
      order: 'across',
      marginMm: 5,
      gutterMm: 3,
      borders: true,
    })
    const sizes = await pageSizes(out)
    expect(sizes).toHaveLength(2)
    expect(sizes[0]).toEqual({ w: 595.28, h: 841.89 })
  })

  it('2-up goes landscape automatically', async () => {
    const src = await makePdf([A4, A4, A4])
    const out = await nUpPdf(src, {
      count: 2,
      sheet: 'a4',
      orientation: 'auto',
      order: 'across',
      marginMm: 0,
      gutterMm: 0,
      borders: false,
    })
    expect(await pageSizes(out)).toEqual([
      { w: 841.89, h: 595.28 },
      { w: 841.89, h: 595.28 },
    ])
  })

  it('interleaves two files and selects pages', async () => {
    const fronts = await makePdf([
      [100, 100],
      [101, 100],
    ])
    const backs = await makePdf([
      [200, 100],
      [201, 100],
    ])
    const out = await interleavePdfs(fronts, backs, true)
    expect((await pageSizes(out)).map((s) => s.w)).toEqual([100, 201, 101, 200])
    const picked = await selectPages(out, [3, 0])
    expect((await pageSizes(picked)).map((s) => s.w)).toEqual([200, 100])
  })

  it('resizes by fitting onto Letter, and by changing the box only', async () => {
    const src = await makePdf([A4, [841.89, 595.28]])
    const fit = await resizePdf(src, { size: { width: 612, height: 792 }, orientation: 'match', mode: 'fit' })
    expect(await pageSizes(fit)).toEqual([
      { w: 612, h: 792 },
      { w: 792, h: 612 },
    ])
    const box = await resizePdf(src, { size: { width: 612, height: 792 }, orientation: 'portrait', mode: 'box' })
    expect(await pageSizes(box)).toEqual([
      { w: 612, h: 792 },
      { w: 612, h: 792 },
    ])
  })

  it('adds margins by enlarging the page', async () => {
    const src = await makePdf([[100, 200]])
    const out = await addMarginsPdf(src, { top: 10, right: 20, bottom: 30, left: 40 })
    const doc = await PDFDocument.load(out)
    const box = doc.getPage(0).getMediaBox()
    expect(box).toEqual({ x: -40, y: -30, width: 160, height: 240 })
  })
})

describe('text to pdf', () => {
  const mono = (s: string) => s.length

  it('expands tabs to tab stops', () => {
    expect(expandTabs('a\tb', 4)).toBe('a   b')
    expect(expandTabs('abcd\te', 4)).toBe('abcd    e')
    expect(cleanText('x\r\ny\rz\u0007')).toEqual(['x', 'y', 'z'])
  })

  it('wraps at spaces and hard-wraps long words', () => {
    expect(wrapLine('the quick brown fox', 10, mono)).toEqual(['the quick', 'brown fox'])
    expect(wrapLine('abcdefghijklmnop', 5, mono)).toEqual(['abcde', 'fghij', 'klmno', 'p'])
    expect(wrapLine('  indented line here', 12, mono)).toEqual(['  indented', 'line here'])
    expect(wrapLine('', 5, mono)).toEqual([''])
  })

  it('paginates', () => {
    expect(paginate([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(paginate([], 3)).toEqual([[]])
  })

  it('knows which characters the built-in fonts lack', () => {
    expect(unsupportedChars('Café “quoted” — €5')).toEqual([])
    expect(unsupportedChars('नमस्ते 🎉 ok')).toContain('🎉')
    expect(unsupportedChars('नमस्ते')).toContain('न')
  })

  const opts: TextPdfOptions = {
    paper: 'a4',
    landscape: false,
    marginMm: 20,
    font: 'courier',
    fontSize: 10,
    lineHeight: 1.2,
    tabSize: 4,
    header: 'Report',
    pageNumbers: true,
  }

  it('lays out Courier text with an exact line count per page', () => {
    // A4 height 841.89pt, margins 56.69pt each → 728.5pt; step 12pt → floor((728.5-10)/12)+1 = 60 lines
    const layout = layoutText(Array.from({ length: 130 }, (_, i) => `line ${i}`).join('\n'), opts, (s) => s.length * 6)
    expect(layout.linesPerPage).toBe(60)
    expect(layout.pages.map((p) => p.length)).toEqual([60, 60, 10])
  })

  it('builds a PDF with the expected page count', async () => {
    const { bytes, pages } = await buildTextPdf(Array.from({ length: 130 }, (_, i) => `line ${i}`).join('\n'), opts)
    expect(pages).toBe(3)
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(3)
  })
})

describe('pdf password', () => {
  async function plain(): Promise<Uint8Array> {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    doc.addPage([300, 300]).drawText('Secret words', { x: 20, y: 200, size: 14, font })
    doc.setTitle('Plain title')
    return doc.save()
  }

  it('maps permissions both ways', () => {
    expect(toForkPermissions({ ...ALL_ALLOWED, printHigh: false, copy: false })).toMatchObject({
      printing: 'lowResolution',
      copying: false,
      modifying: true,
    })
    expect(toForkPermissions({ ...ALL_ALLOWED, print: false }).printing).toBe(false)
    expect(fromPermissionFlags([4, 16, 2048])).toMatchObject({
      print: true,
      printHigh: true,
      copy: true,
      modify: false,
    })
    expect(fromPermissionFlags(null)).toEqual(ALL_ALLOWED)
  })

  it('protects a file so it needs its password, and rejects a wrong one', async () => {
    const locked = await protectPdf(await plain(), {
      userPassword: 'open-me',
      ownerPassword: 'owner-pw',
      permissions: { ...ALL_ALLOWED, copy: false },
    })
    expect(await isEncrypted(locked)).toBe(true)
    await expect(ForkDocument.load(locked)).rejects.toThrow(/encrypted/i)
    await expect(ForkDocument.load(locked, { password: 'wrong' })).rejects.toThrow(/incorrect/i)
    expect(await canOpen(locked)).toBe(false)
    expect(await canOpen(locked, 'wrong')).toBe(false)
    expect(await canOpen(locked, 'open-me')).toBe(true)
    expect(await canOpen(locked, 'owner-pw')).toBe(true)
    expect(await canOpen(locked, '')).toBe(false)
    expect(await isRestrictOnly(locked)).toBe(false)
    const opened = await ForkDocument.load(locked, { password: 'open-me' })
    expect(opened.getPageCount()).toBe(1)
    // It is really AES-256: security handler V5 R6.
    const raw = await PDFDocument.load(locked, { ignoreEncryption: true })
    const enc = raw.context.lookup(raw.context.trailerInfo.Encrypt)
    expect(String(enc)).toMatch(/\/V 5/)
    expect(String(enc)).toMatch(/\/R 6/)
    await expect(
      protectPdf(locked, { userPassword: 'x', ownerPassword: '', permissions: ALL_ALLOWED }),
    ).rejects.toThrow(/already/)
  })

  it('removes the password by decrypting, so the copy opens without one', async () => {
    const locked = await protectPdf(await plain(), {
      userPassword: 'open-me',
      ownerPassword: 'owner-pw',
      permissions: ALL_ALLOWED,
    })
    await expect(removePdfPassword(locked, 'nope')).rejects.toBeInstanceOf(LockError)
    const unlocked = await removePdfPassword(locked, 'open-me', { title: 'Plain title' })
    expect(await isEncrypted(unlocked)).toBe(false)
    expect(new TextDecoder('latin1').decode(unlocked)).not.toMatch(/\/Encrypt/)
    // Loads with no password in both pdf-lib builds.
    const again = await PDFDocument.load(unlocked)
    expect(again.getPageCount()).toBe(1)
    expect(again.getTitle()).toBe('Plain title')
    const fork = await ForkDocument.load(unlocked)
    expect(fork.isEncrypted).toBe(false)
  })

  it('changes the password', async () => {
    const locked = await protectPdf(await plain(), {
      userPassword: 'old',
      ownerPassword: 'old-owner',
      permissions: ALL_ALLOWED,
    })
    const changed = await changePdfPassword(locked, 'old', {
      userPassword: 'new',
      ownerPassword: 'new-owner',
      permissions: ALL_ALLOWED,
    })
    expect(await canOpen(changed, 'old')).toBe(false)
    expect(await canOpen(changed, 'new')).toBe(true)
    expect(await canOpen(changed)).toBe(false)
  })

  it('restricts without an open password, and lifting it needs the owner password', async () => {
    const restricted = await restrictPdf(await plain(), 'boss', { ...ALL_ALLOWED, print: false, copy: false })
    expect(await isEncrypted(restricted)).toBe(true)
    expect(await isRestrictOnly(restricted)).toBe(true)
    expect(await canOpen(restricted, '')).toBe(true)
    const raw = await PDFDocument.load(restricted, { ignoreEncryption: true })
    const info = describeEncryption(raw.context.lookup(raw.context.trailerInfo.Encrypt) as never)
    expect(info.method).toBe('AES-256')
    expect(info.denied).toEqual(expect.arrayContaining(['Print', 'Copy text and images']))
    await expect(removePdfPassword(restricted, '')).rejects.toThrow(/owner password/)
    await expect(removePdfPassword(restricted, 'guess')).rejects.toThrow(/wrong/)
    const freed = await removePdfPassword(restricted, 'boss')
    expect(await isEncrypted(freed)).toBe(false)
  })
})

describe('pdf inspector', () => {
  async function richPdf(): Promise<Uint8Array> {
    const doc = await PDFDocument.create()
    const helv = await doc.embedFont(StandardFonts.Helvetica)
    const times = await doc.embedFont(StandardFonts.TimesRoman)
    // A 2×1 red PNG.
    const png = Uint8Array.from(
      atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAD/wH/kKdk1wAAAABJRU5ErkJggg=='),
      (c) => c.charCodeAt(0),
    )
    const image = await doc.embedPng(png)
    const p1 = doc.addPage([595.28, 841.89])
    p1.drawText('Hello inspector world', { x: 50, y: 700, size: 14, font: helv })
    p1.drawImage(image, { x: 50, y: 500, width: 100, height: 50 })
    const p2 = doc.addPage([612, 792])
    p2.drawText('Second page', { x: 50, y: 700, size: 12, font: times })
    doc.addPage([842, 595])
    await doc.attach(`data:text/csv;base64,${btoa('a,b\n1,2\n')}`, 'data.csv', {
      mimeType: 'text/csv',
      description: 'Sample data',
    })
    doc.setTitle('Inspector test')
    doc.setAuthor('BitKit')
    const form = doc.getForm()
    form.createTextField('name').addToPage(p2, { x: 50, y: 600, width: 200, height: 20 })
    return doc.save()
  }

  it('reports pages, fonts, images, attachments, metadata, and sizes', async () => {
    const bytes = await richPdf()
    const report = await inspectPdfBytes(bytes)
    expect(report.version).toBe('1.7')
    expect(report.pageCount).toBe(3)
    expect(report.pageSizes.map((g) => g.name).sort()).toEqual(['A4', 'A4', 'Letter'])
    const landscape = report.pageSizes.find((g) => g.orientation === 'landscape')
    expect(landscape?.pages).toEqual([3])
    expect(report.info.Title).toBe('Inspector test')
    expect(report.info.Author).toBe('BitKit')
    expect(report.encryption.encrypted).toBe(false)
    const names = report.fonts.map((f) => f.name)
    expect(names).toEqual(expect.arrayContaining(['Helvetica', 'Times-Roman']))
    expect(report.fonts.find((f) => f.name === 'Helvetica')).toMatchObject({
      type: 'Type1',
      embedded: false,
      subset: false,
    })
    expect(report.images).toHaveLength(1)
    expect(report.images[0]).toMatchObject({ width: 2, height: 1, codec: 'Flate (lossless)', colorSpace: 'DeviceRGB' })
    expect(report.colorSpaces).toContain('DeviceRGB')
    expect(report.attachments).toHaveLength(1)
    expect(report.attachments[0].name).toBe('data.csv')
    expect(report.attachments[0].description).toBe('Sample data')
    expect(new TextDecoder().decode(report.attachments[0].data ?? new Uint8Array())).toBe('a,b\n1,2\n')
    expect(report.forms.fields).toBe(1)
    expect(report.safety.javascript).toBe(0)
    expect(report.sizes.images).toBeGreaterThan(0)
    expect(report.sizes.content).toBeGreaterThan(0)
    expect(report.sizes.images + report.sizes.fonts + report.sizes.content + report.sizes.other).toBe(bytes.length)
    expect(report.objects.find((o) => o.type === 'Page')?.count).toBe(3)
    const md = reportToMarkdown(report, 'test.pdf', textStats(['Hello inspector world', 'Second page', '']))
    expect(md).toMatch(/# PDF report: test.pdf/)
    expect(md).toMatch(/Text: 5 words/)
    const json = JSON.parse(JSON.stringify(reportForExport(report)))
    expect(json.attachments[0].data).toBeUndefined()
  })

  it('detects JavaScript and launch actions', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    const js = doc.context.obj({ S: 'JavaScript', JS: 'app.alert(1)' })
    doc.catalog.set((await import('@cantoo/pdf-lib')).PDFName.of('OpenAction'), doc.context.register(js))
    const report = await inspectPdfBytes(await doc.save())
    expect(report.safety.openAction).toBe(true)
    expect(report.safety.javascript).toBeGreaterThan(0)
  })

  it('reports encryption on a protected file', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    const locked = await protectPdf(await doc.save(), {
      userPassword: 'a',
      ownerPassword: 'b',
      permissions: ALL_ALLOWED,
    })
    const report = await inspectPdfBytes(locked)
    expect(report.encryption).toMatchObject({ encrypted: true, method: 'AES-256', revision: 6 })
  })

  it('names paper sizes, dates, and codecs', () => {
    expect(paperName(595.28, 841.89)).toBe('A4')
    expect(paperName(792, 612)).toBe('Letter')
    expect(paperName(500, 500)).toBeNull()
    expect(
      groupPageSizes([
        { width: 612, height: 792 },
        { width: 612, height: 792 },
      ])[0],
    ).toMatchObject({
      widthMm: 215.9,
      heightIn: 11,
      pages: [1, 2],
    })
    expect(formatPdfDate("D:20240102030405+05'30'")).toBe('2024-01-02 03:04:05 +05:30')
    expect(codecName(['DCTDecode'])).toBe('JPEG')
    expect(codecName(['ASCII85Decode', 'FlateDecode'])).toBe('Flate (lossless)')
    expect(codecName([])).toBe('Uncompressed')
    expect(textStats(['Two words', ' '])).toEqual({ words: 2, characters: 10, charactersNoSpaces: 8, pagesWithText: 1 })
    const pct = percentages({ images: 50, fonts: 25, content: 25, other: 0 })
    expect(pct.images).toBe(50)
  })
})

describe('pdf to html', () => {
  const blocks: DocBlock[] = [
    { kind: 'h', level: 1, runs: [{ text: 'Title & more' }] },
    { kind: 'p', runs: [{ text: 'First paragraph.' }] },
    { kind: 'li', runs: [{ text: 'one' }], depth: 0, marker: '•' },
    { kind: 'li', runs: [{ text: 'two' }], depth: 0, marker: '•' },
    { kind: 'break' },
    { kind: 'h', level: 2, runs: [{ text: 'Second' }] },
    { kind: 'p', runs: [{ text: '<b>not bold</b>' }] },
  ]

  it('builds a standalone semantic HTML file', () => {
    const html = blocksToStandaloneHtml(blocks, { title: 'Doc <1>', sections: false })
    expect(html).toMatch(/^<!doctype html>/)
    expect(html).toContain('<title>Doc &lt;1&gt;</title>')
    expect(html).toContain('<h1>Title &amp; more</h1>')
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>')
    expect(html).toContain('<hr />')
    expect(html).toContain('&lt;b&gt;not bold&lt;/b&gt;')
    expect(html).not.toMatch(/<script|https?:\/\//)
  })

  it('wraps each page in a section when asked', () => {
    const html = blocksToStandaloneHtml(blocks, { title: 'Doc', sections: true })
    expect(html.match(/<section class="page"/g)).toHaveLength(2)
    expect(html).toContain('aria-label="Page 2"')
    expect(html).not.toContain('<hr />')
  })
})
