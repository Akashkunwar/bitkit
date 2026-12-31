/**
 * Reading Rich Text (.rtf) files into document blocks.
 *
 * RTF is one stream of groups in braces. Many hold no text of the document but
 * its fonts, colours, styles and author, and those must stay out. Words in
 * other scripts come as bytes of an old character set, or as \u numbers with a
 * stand-in behind them.
 */
import { plain, safeHref, type DocBlock, type Run } from './docBlocks'
import { imageBlock } from './docPicture'
import { headingLevel, joinRuns, linkOf, SYMBOLS, type ReadDocument } from './docxRead'
import { lose, OfficeError, type Lost } from './officeXml'

/** Character sets by their Windows number, in the names TextDecoder knows. */
const CODE_PAGES: Record<number, string> = {
  ...{ 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 866: 'ibm866', 65001: 'utf-8' },
  ...{ 10000: 'macintosh', 10007: 'x-mac-cyrillic', 20866: 'koi8-r', 28592: 'iso-8859-2', 28595: 'iso-8859-5' },
}
for (let page = 1250; page <= 1258; page += 1) CODE_PAGES[page] = `windows-${page}`

/** And by the number a font has for them. 0 and 1 mean the one of the whole file. */
const FONT_SETS: Record<number, number> = {
  ...{ 77: 10000, 128: 932, 129: 949, 134: 936, 136: 950, 161: 1253, 162: 1254, 163: 1258, 177: 1255, 178: 1256 },
  ...{ 186: 1257, 204: 1251, 222: 874, 238: 1250 },
}
const SYMBOL_SET = 2

/** Groups that say something about the document and are not part of it. */
const ABOUT = new Set(
  (
    'colortbl info listtable listoverridetable revtbl rsidtbl generator themedata colorschememapping latentstyles ' +
    'datastore xmlnstbl filetbl nonshppict objdata objclass objname bkmkstart bkmkend atnid atnauthor atndate atnref ' +
    'atrfstart atrfend pn pnseclvl shprslt sn datafield formfield ffname ffdeftext mmathPr wgrffmtfilter private ' +
    'fontemb fontfile falt panose tc xe template ftnsep ftnsepc ftncn aftnsep aftnsepc aftncn pgptbl do'
  ).split(' '),
)
/** Groups marked as "skip this if you do not know it" that are known here. */
const KNOWN = new Set(['shppict', 'shpinst', 'fldinst', 'shptxt', 'footnote', 'ud', 'annotation', 'listtext', 'pntext'])

const SIGNS: Record<string, string> = {
  ...{ tab: '\t', emdash: '—', endash: '–', emspace: ' ', enspace: ' ', qmspace: ' ', bullet: '•' },
  ...{ lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', line: '\n', zwj: '\u200d', zwnj: '\u200c' },
}

type Flow = {
  blocks: DocBlock[]
  /** Text boxes and pictures, which come after the paragraph they hang on. */
  after: DocBlock[]
  runs: Run[]
  marker: string
  rows: Run[][][]
  cells: Run[][]
  header: boolean
  breakFirst: boolean
}

const newFlow = (): Flow => ({
  ...{ blocks: [], after: [], runs: [], marker: '', rows: [], cells: [] },
  ...{ header: false, breakFirst: false },
})

type Paragraph = { inTable: boolean; level: 1 | 2 | 3 | 4 | null; depth: number; pageBefore: boolean }
type Picture = { hex: string[]; binary: string; width?: number; height?: number; scaleX: number; scaleY: number }

type State = {
  /** `mute` ignores the text but not a picture inside it. */
  to: 'text' | 'mute' | 'skip' | 'fonts' | 'styles' | 'picture' | 'code' | 'marker'
  flow: Flow
  bold: boolean
  italic: boolean
  hidden: boolean
  font: number
  /** How many stand-in letters follow each \u. */
  spare: number
  paragraph: Paragraph
  field: { code: string } | null
  href?: string
  picture: Picture | null
  /** What to do when the group closes. */
  close?: () => void
}

const PLAIN_PARAGRAPH: Paragraph = { inTable: false, level: null, depth: 0, pageBefore: false }

export function readRtf(source: string, language: 'en' | 'hi' = 'en'): ReadDocument {
  if (!/^[\s\0\uFEFFï»¿]*\{\s*\\rtf/.test(source)) {
    throw new OfficeError(
      'That is not a Rich Text file, although its name ends in .rtf. Open it in the program it came from and save it again.',
      'इस फ़ाइल का नाम .rtf है, पर यह Rich Text नहीं है। इसे उसी प्रोग्राम में खोलकर फिर से सेव करें।',
    )
  }
  const lost: Lost = {}
  const notes: DocBlock[][] = []
  const fonts = new Map<number, number>()
  const styles = new Map<number, string>()
  let codePage = 1252
  let state: State = {
    ...{ to: 'text', flow: newFlow(), bold: false, italic: false, hidden: false, font: -1, spare: 1 },
    ...{ paragraph: { ...PLAIN_PARAGRAPH }, field: null, picture: null },
  }
  const main = state.flow
  const stack: State[] = []
  let bytes: number[] = []
  let skip = 0
  let styleNumber = 0
  let styleName = ''

  const decode = (list: number[]): string => {
    const set = fonts.get(state.font) ?? 0
    if (set === SYMBOL_SET)
      return list
        .map((byte) => SYMBOLS[(0xf000 + byte).toString(16)] ?? (byte < 0x80 ? String.fromCharCode(byte) : '•'))
        .join('')
    const name = CODE_PAGES[FONT_SETS[set] ?? codePage] ?? 'windows-1252'
    try {
      return new TextDecoder(name).decode(new Uint8Array(list))
    } catch {
      return new TextDecoder('windows-1252').decode(new Uint8Array(list))
    }
  }

  const put = (text: string) => {
    if (!text) return
    if (state.to === 'styles') styleName += text
    else if (state.to === 'code' && state.field) state.field.code += text
    else if (state.to === 'marker') state.flow.marker += text
    else if (state.to === 'text' && !state.hidden) {
      state.flow.runs.push({
        text,
        ...(state.bold ? { bold: true } : {}),
        ...(state.italic ? { italic: true } : {}),
        ...(state.href ? { href: state.href } : {}),
      })
    }
  }
  /** Bytes wait until they are all there, since one letter can take two. */
  const settle = () => {
    if (!bytes.length) return
    const list = bytes
    bytes = []
    put(decode(list))
  }

  const endTable = (flow: Flow) => {
    if (flow.cells.length) endRow(flow)
    if (!flow.rows.length) return
    const width = Math.max(...flow.rows.map((row) => row.length))
    const rich = flow.rows.map((row) => [...row, ...Array.from({ length: width - row.length }, () => [] as Run[])])
    const first = rich[0].flat().filter((run) => run.text.trim())
    const header = rich.length > 1 && (flow.header || (first.length > 0 && first.every((run) => run.bold)))
    const styled = rich.some((row, r) =>
      row.flat().some((run) => run.href || ((run.bold || run.italic) && !(header && !r))),
    )
    if (rich.flat(2).some((run) => run.text.trim())) {
      if (flow.breakFirst) flow.blocks.push({ kind: 'break' })
      flow.breakFirst = false
      flow.blocks.push({ kind: 'table', rows: rich.map((row) => row.map(plain)), header, ...(styled ? { rich } : {}) })
    }
    flow.rows = []
    flow.header = false
    flow.blocks.push(...flow.after)
    flow.after = []
  }
  const endRow = (flow: Flow) => {
    if (flow.cells.length) flow.rows.push(flow.cells)
    flow.cells = []
  }
  const takeRuns = (flow: Flow): Run[] => {
    const runs = joinRuns(flow.runs).filter((run) => run.text)
    flow.runs = []
    if (runs.length) {
      runs[0].text = runs[0].text.replace(/^[ \n]+/, '')
      runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd()
    }
    return runs.filter((run) => run.text)
  }

  const endParagraph = () => {
    settle()
    const { flow, paragraph } = state
    if (paragraph.inTable) {
      // Paragraphs inside a cell are lines of it.
      if (flow.runs.length) flow.runs.push({ text: '\n' })
      return
    }
    endTable(flow)
    const runs = takeRuns(flow)
    const marker = flow.marker.trim()
    flow.marker = ''
    if (runs.some((run) => run.text.trim())) {
      if (flow.breakFirst || paragraph.pageBefore) flow.blocks.push({ kind: 'break' })
      flow.breakFirst = false
      const { level } = paragraph
      if (level)
        flow.blocks.push({
          kind: 'h',
          level,
          runs: /[\p{L}\p{N}]/u.test(marker) ? [{ text: `${marker} ` }, ...runs] : runs,
        })
      else if (marker) {
        const bullet = !/[\p{L}\p{N}]/u.test(marker)
        flow.blocks.push({ kind: 'li', runs, depth: paragraph.depth, marker: bullet ? '•' : marker })
      } else flow.blocks.push({ kind: 'p', runs })
    }
    flow.blocks.push(...flow.after)
    flow.after = []
  }

  const endCell = () => {
    settle()
    const { flow } = state
    const marker = flow.marker.trim()
    flow.marker = ''
    flow.cells.push(marker ? joinRuns([{ text: `${marker} ` }, ...takeRuns(flow)]) : takeRuns(flow))
  }

  const endPicture = (flow: Flow, picture: Picture) => {
    const hex = picture.hex.join('')
    const data = picture.binary
      ? Uint8Array.from(picture.binary, (ch) => ch.charCodeAt(0) & 255)
      : Uint8Array.from({ length: hex.length >> 1 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16))
    if (!data.length) return
    const side = (twips: number | undefined, scale: number) => (twips ? (twips / 15) * (scale / 100) : undefined)
    const image = imageBlock(data, '', side(picture.width, picture.scaleX), side(picture.height, picture.scaleY))
    if (image) flow.after.push(image)
    else lose(lost, 'pictures')
  }

  /** A group with a flow of its own, such as a footnote. */
  const openFlow = (done: (blocks: DocBlock[]) => void) => {
    const flow = newFlow()
    state = {
      ...state,
      to: 'text',
      flow,
      paragraph: { ...PLAIN_PARAGRAPH },
      bold: false,
      italic: false,
      href: undefined,
    }
    state.close = () => {
      state.paragraph.inTable = false
      endParagraph()
      done(flow.blocks)
    }
  }

  const control = (word: string, value: number | null, starred: boolean) => {
    if (state.to === 'skip') return
    const on = value !== 0
    const { paragraph, flow, picture } = state
    if (starred && !KNOWN.has(word)) {
      state.to = 'skip'
      return
    }
    if (ABOUT.has(word)) {
      // {\pict} can also follow \sn in a shape, but never inside these.
      state.to = 'skip'
      return
    }
    if (SIGNS[word]) {
      settle()
      put(SIGNS[word])
      return
    }
    switch (word) {
      case 'ansicpg':
        if (value) codePage = value
        break
      case 'mac':
        codePage = 10000
        break
      case 'fonttbl':
        state.to = 'fonts'
        break
      case 'stylesheet':
        state.to = 'styles'
        styleName = ''
        break
      case 'deff':
      case 'f':
        settle()
        state.font = value ?? 0
        break
      case 'fcharset':
        if (state.to === 'fonts') fonts.set(state.font, value ?? 0)
        break
      case 's':
        if (state.to === 'styles') styleNumber = value ?? 0
        else paragraph.level = headingLevel(styles.get(value ?? 0) ?? null) ?? paragraph.level
        break
      case 'outlinelevel':
        if (state.to === 'text' && value !== null && value < 9)
          paragraph.level ??= Math.min(4, value + 1) as 1 | 2 | 3 | 4
        break
      case 'uc':
        state.spare = value ?? 1
        break
      case 'u':
        settle()
        if (value !== null) put(String.fromCharCode(value & 0xffff))
        skip = state.spare
        break
      case 'b':
      case 'i':
      case 'v':
      case 'deleted':
        settle()
        if (word === 'b') state.bold = on
        else if (word === 'i') state.italic = on
        else state.hidden = on
        break
      case 'plain':
        settle()
        state.bold = false
        state.italic = false
        state.hidden = false
        break
      case 'pard':
        settle()
        state.paragraph = { ...PLAIN_PARAGRAPH }
        break
      case 'intbl':
        paragraph.inTable = true
        break
      case 'ilvl':
        paragraph.depth = Math.min(4, value ?? 0)
        break
      case 'pagebb':
        paragraph.pageBefore = on
        break
      case 'trhdr':
        if (!flow.rows.length) flow.header = true
        break
      case 'par':
        if (state.to === 'text') endParagraph()
        break
      case 'cell':
        if (state.to === 'text') endCell()
        break
      case 'nestcell':
        settle()
        put(' ')
        break
      case 'nestrow':
        settle()
        put('\n')
        break
      case 'row':
        settle()
        if (flow.runs.some((run) => run.text.trim())) endCell()
        endRow(flow)
        break
      case 'page':
        if (paragraph.inTable) break
        endParagraph()
        flow.breakFirst = flow.blocks.length > 0
        break
      case 'sect':
        endParagraph()
        flow.breakFirst = flow.blocks.length > 0
        break
      case 'sbknone':
      case 'sbkcol':
        flow.breakFirst = false
        break
      case 'field':
        state.field = { code: '' }
        break
      case 'fldinst':
        state.to = 'code'
        break
      case 'fldrslt':
        state.href = safeHref(linkOf(state.field?.code ?? ''))
        break
      case 'listtext':
      case 'pntext':
        state.to = 'marker'
        break
      case 'header':
      case 'headerl':
      case 'headerr':
      case 'headerf':
      case 'footer':
      case 'footerl':
      case 'footerr':
      case 'footerf':
        openFlow((blocks) => {
          if (blocks.some((block) => 'runs' in block && /\p{L}/u.test(plain(block.runs)))) lost.headers = 1
        })
        break
      case 'annotation':
        state.to = 'skip'
        lose(lost, 'comments')
        break
      case 'footnote': {
        settle()
        const number = notes.push([])
        put(`[${number}]`)
        openFlow((blocks) => (notes[number - 1] = blocks))
        break
      }
      case 'shptxt':
        settle()
        openFlow((blocks) => flow.after.push(...blocks))
        break
      case 'sp':
      case 'sv':
        state.to = 'mute'
        break
      case 'upr':
        state.to = 'mute'
        break
      case 'ud':
        state.to = 'text'
        break
      case 'pict': {
        const made: Picture = { hex: [], binary: '', scaleX: 100, scaleY: 100 }
        state.to = 'picture'
        state.picture = made
        state.close = () => endPicture(flow, made)
        break
      }
      case 'picwgoal':
        if (picture && value) picture.width = value
        break
      case 'pichgoal':
        if (picture && value) picture.height = value
        break
      case 'picscalex':
        if (picture && value) picture.scaleX = value
        break
      case 'picscaley':
        if (picture && value) picture.scaleY = value
        break
    }
  }

  let i = source.indexOf('{')
  let starred = false
  while (i < source.length) {
    const ch = source[i]
    if (ch === '{') {
      settle()
      skip = 0
      stack.push(state)
      state = { ...state, paragraph: state.paragraph, close: undefined }
      i += 1
    } else if (ch === '}') {
      settle()
      skip = 0
      const { to, close } = state
      close?.()
      if (to === 'styles' && styleName) {
        styles.set(styleNumber, styleName.replace(/;.*$/s, '').trim())
        styleName = ''
        styleNumber = 0
      }
      const outer = stack.pop()
      if (!outer || !stack.length) break
      // The settings of a paragraph go on after a group. Only those of letters end with it.
      if (outer.flow === state.flow) outer.paragraph = state.paragraph
      state = outer
      i += 1
    } else if (ch === '\\') {
      const next = source[i + 1]
      const word = /^([a-z]+)(-?\d+)? ?/i.exec(source.slice(i + 1, i + 48))
      if (word) {
        i += 1 + word[0].length
        const value = word[2] === undefined ? null : Number(word[2])
        if (word[1] === 'bin') {
          // Raw bytes, in which braces mean nothing.
          const data = source.slice(i, i + Math.max(0, value ?? 0))
          if (state.picture && state.to === 'picture') state.picture.binary += data
          i += data.length
        } else if (skip > 0) skip -= 1
        else control(word[1], value, starred)
        starred = false
      } else if (next === "'") {
        const byte = parseInt(source.slice(i + 2, i + 4), 16)
        i += 4
        if (skip > 0) skip -= 1
        else if (Number.isFinite(byte) && state.to !== 'skip') bytes.push(byte)
      } else {
        i += 2
        if (next === '*') starred = true
        else if (next === '\n' || next === '\r') {
          if (next === '\r' && source[i] === '\n') i += 1
          if (state.to === 'text') endParagraph()
        } else if (skip > 0) skip -= 1
        else {
          settle()
          if (next === '~') put('\u00a0')
          else if (next === '_') put('-')
          else if (next === '\\' || next === '{' || next === '}') put(next)
        }
      }
    } else if (ch === '\r' || ch === '\n' || ch === '\0') {
      i += 1
    } else {
      let end = i + 1
      while (end < source.length && !/[\\{}\r\n\0]/.test(source[end])) end += 1
      let text = source.slice(i, end)
      i = end
      if (skip > 0) {
        const dropped = Math.min(skip, text.length)
        text = text.slice(dropped)
        skip -= dropped
      }
      if (!text || state.to === 'skip' || state.to === 'mute') continue
      if (state.to === 'picture') state.picture?.hex.push(text.replace(/[^0-9a-f]/gi, ''))
      else if (/[^\0-\xff]/.test(text)) {
        settle()
        put(text)
      } else for (const letter of text) bytes.push(letter.charCodeAt(0))
    }
  }
  while (stack.length > 1) state = stack.pop()!
  state = { ...state, flow: main, to: 'text', paragraph: { ...PLAIN_PARAGRAPH } }
  endParagraph()

  const { blocks } = main
  const listed = notes.flatMap((note, n): DocBlock[] => {
    const [first, ...rest] = note
    const lead = { text: `[${n + 1}] ` }
    return first && 'runs' in first ? [{ kind: 'p', runs: joinRuns([lead, ...first.runs]) }, ...rest] : note
  })
  if (listed.length) {
    blocks.push({ kind: 'h', level: 3, runs: [{ text: language === 'hi' ? 'टिप्पणियाँ' : 'Notes' }] }, ...listed)
  }
  return { blocks, lost }
}
