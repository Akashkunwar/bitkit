/**
 * Text into placed letter shapes: picks a font for every character, puts
 * right-to-left text in the order it is drawn, and shapes each stretch.
 *
 * Letters that are drawn as one thing, such as "क्षि", become one glyph of the
 * PDF's font that carries their text in the order it was typed. So selecting,
 * copying and searching give back exactly that, although the i-sign is drawn
 * first.
 */
import bidiFactory from 'bidi-js'
import { clusters } from './clusters'
import { dropControls } from '../winAnsi'
import { loadHarfBuzz, type HarfBuzz, type HbFont } from './harfbuzz'
import { FONT_SUBSETS, loadFontFile, subsetsFor, type FontSubset, type FontWeight } from './notoFiles'
import { traceText } from './trace'
import { EM, outlineReader, unpackWoff, type FontPart, type Outline } from './trueType'

/** One glyph of the font that will be written. */
export type Piece = { key: string; text: string; advance: number; parts: FontPart[] }

type Face = HbFont & { id: string; order: number; scale: number; outline: (gid: number) => Outline }

const RTL =
  /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u200f\u202b\u202e\u2067]|[\u{10800}-\u{10fff}]|[\u{1e800}-\u{1efff}]/u
/** Joiners and variation signs follow the letter before them. They never decide which font is used. */
const SILENT = /^[\p{Cf}\p{Variation_Selector}]$/u
const JOINER = /^[\u200c\u200d]$/
/** Written one sign at a time, so each can be traced alone. Other scripts may join up, so whole words are. */
const STANDS_ALONE = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Common}]/u

const engine: { current: Promise<HarfBuzz> | null } = { current: null }
const faces = new Map<string, Promise<Face | null>>()

/**
 * Null when a file cannot be loaded: the text is then traced from the visitor's
 * own fonts. It is asked for again next time, though Chrome only does so after a reload.
 */
async function retryable<T>(store: () => Promise<T>, forget: () => void): Promise<T | null> {
  try {
    return await store()
  } catch {
    forget()
    return null
  }
}

function loadEngine(): Promise<HarfBuzz> {
  engine.current ??= loadHarfBuzz()
  return engine.current
}

function loadFace(subset: FontSubset, weight: FontWeight): Promise<Face | null> {
  const id = `${subset}-${weight}`
  let face = faces.get(id)
  if (!face) {
    face = retryable(
      async () => {
        const hb = await loadEngine()
        const font = await unpackWoff(await loadFontFile(subset, weight))
        const read = outlineReader(font)
        const head = new DataView(font.buffer, font.byteOffset)
        return { ...hb.open(font), id, order: FONT_SUBSETS.indexOf(subset), scale: EM / unitsOf(head), outline: read }
      },
      () => {
        faces.delete(id)
        engine.current = null
      },
    )
    faces.set(id, face)
  }
  return face
}

function unitsOf(font: DataView): number {
  for (let i = 0; i < font.getUint16(4); i += 1) {
    if (font.getUint32(12 + i * 16) === 0x68656164) return font.getUint16(font.getUint32(12 + i * 16 + 8) + 18)
  }
  return EM
}

const bidi = bidiFactory()

export function isRtlText(text: string): boolean {
  return RTL.test(text) && bidi.getEmbeddingLevels(text).paragraphs[0]?.level === 1
}

const mirrored = (text: string) => [...text].map((ch) => bidi.getMirroredCharacter(ch) ?? ch).join('')

type Run = { start: number; end: number; level: number; face: Face | null }

/** The runs in the order they are drawn, left to right. */
function visualRuns(runs: Run[]): Run[] {
  const out = [...runs]
  const top = Math.max(0, ...runs.map((run) => run.level))
  for (let level = top; level > 0; level -= 1) {
    for (let i = 0; i < out.length; i += 1) {
      if (out[i].level < level) continue
      let end = i
      while (end < out.length && out[end].level >= level) end += 1
      out.splice(i, end - i, ...out.slice(i, end).reverse())
      i = end
    }
  }
  return out
}

/** Set up for one weight and the characters of the texts it was made for. */
export type Shaper = {
  layout: (line: string) => Piece[]
}

type Segmenter = { segment: (text: string) => Iterable<{ segment: string }> }
const wordSegmenter = (() => {
  const Ctor = (Intl as unknown as { Segmenter?: new (locale?: string, options?: object) => Segmenter }).Segmenter
  return Ctor ? new Ctor(undefined, { granularity: 'word' }) : null
})()

/** Text no bundled font has, cut into what can be traced on its own. */
function traceable(text: string): string[] {
  const words = wordSegmenter ? [...wordSegmenter.segment(text)].map((part) => part.segment) : text.split(/(\s+)/)
  return words.flatMap((word) => (STANDS_ALONE.test(word) ? clusters(word) : word ? [word] : []))
}

export async function makeShaper(texts: string[], weight: FontWeight, lang?: string): Promise<Shaper> {
  const wanted = new Set<number>()
  for (const text of texts) {
    for (const ch of text.normalize('NFC')) if (!SILENT.test(ch)) wanted.add(ch.codePointAt(0)!)
  }
  const usable = new Map<string, Face>()
  // Two files can claim the same sign. The second is fetched only if the first turns out not to have it.
  for (let rank = 0; wanted.size; rank += 1) {
    const subsets = new Set([...wanted].map((code) => subsetsFor(code)[rank]).filter((name) => name !== undefined))
    if (!subsets.size) break
    for (const face of await Promise.all([...subsets].map((name) => loadFace(name, weight)))) {
      if (!face) continue
      usable.set(face.id, face)
      for (const code of wanted) if (face.coverage.has(code)) wanted.delete(code)
    }
  }
  const stack = [...usable.values()].sort((a, b) => a.order - b.order)
  const done = new Map<string, Piece[]>()

  const faceFor = (cluster: string, before: Face | null): Face | null => {
    const codes = [...cluster].filter((ch) => !SILENT.test(ch)).map((ch) => ch.codePointAt(0)!)
    const has = (face: Face) => codes.every((code) => face.coverage.has(code))
    if (before && has(before)) return before
    return stack.find(has) ?? null
  }

  const shapeRun = (text: string, run: Run & { face: Face }): Piece[] => {
    const { face, start, end, level } = run
    const glyphs = face.shape(text, start, end, level % 2 === 1, lang)
    const starts = [...new Set(glyphs.map((glyph) => glyph.cluster))].sort((a, b) => a - b)
    const textOf = new Map(starts.map((from, i) => [from, text.slice(from, starts[i + 1] ?? end)]))
    const out: Piece[] = []
    for (let i = 0; i < glyphs.length;) {
      const { cluster } = glyphs[i]
      const parts: FontPart[] = []
      let advance = 0
      for (; i < glyphs.length && glyphs[i].cluster === cluster; i += 1) {
        const glyph = glyphs[i]
        const outline = face.outline(glyph.gid)
        if (outline.length) {
          const x = (advance + glyph.x) * face.scale
          parts.push({ id: `${face.id}:${glyph.gid}`, outline, x, y: glyph.y * face.scale })
        }
        advance += glyph.advance
      }
      out.push(...spell(textOf.get(cluster) ?? '', advance * face.scale, parts, level % 2 === 1))
    }
    return out
  }

  const traceRun = (text: string, run: Run): Piece[] => {
    const rtl = run.level % 2 === 1
    const units = traceable(text.slice(run.start, run.end)).map((unit) => {
      // Emoji that also exist as a plain sign are asked for that way: a PDF font has no colours. Keys such as 1️⃣ do not.
      const plain = unit.replace(/\ufe0f(?!\u20e3)/g, '\ufe0e')
      // On its own a bracket would open the wrong way in a line that runs from the right.
      const shown = rtl && !RTL.test(plain) ? mirrored(plain) : plain
      const traced = traceText(shown, weight === 700)
      if (!traced) throw new Error(`There is no font here for ${[...unit].slice(0, 6).join('')}.`)
      return spell(unit, traced.advance, [{ id: `trace:${shown}`, outline: traced.outline, x: 0, y: 0 }], rtl)
    })
    return (rtl ? units.reverse() : units).flat()
  }

  const layout = (line: string): Piece[] => {
    const known = done.get(line)
    if (known) return known
    const text = dropControls(line)
      .normalize('NFC')
      .replace(/[\r\n]/g, '')
      .replaceAll('\t', '    ')
    const levels = RTL.test(text) ? levelsOf(text) : null
    const runs: Run[] = []
    let at = 0
    for (const cluster of clusters(text)) {
      const last = runs[runs.length - 1]
      const level = levels?.[at] ?? 0
      const attached = last && /^[\p{M}\p{Cf}]/u.test(cluster)
      const face = attached ? last.face : faceFor(cluster, last?.face ?? null)
      if (last && last.face === face && last.level === level) last.end = at + cluster.length
      else runs.push({ start: at, end: at + cluster.length, level, face })
      at += cluster.length
    }
    const pieces = visualRuns(runs)
      .flatMap((run) => (run.face ? shapeRun(text, { ...run, face: run.face }) : traceRun(text, run)))
      // Direction marks have done their work by now.
      .filter((made) => made.advance > 0 || made.parts.length || !SILENT.test(made.text) || JOINER.test(made.text))
    if (done.size > 5000) done.clear()
    done.set(line, pieces)
    return pieces
  }
  return { layout }
}

function levelsOf(text: string): Uint8Array {
  const { levels, paragraphs } = bidi.getEmbeddingLevels(text)
  const base = paragraphs[0]?.level ?? 0
  // Spaces at the end of a line belong to the line, not to the last word.
  for (let i = text.length - 1; i >= 0 && /\s/.test(text[i]); i -= 1) levels[i] = base
  return levels
}

/**
 * The glyphs that stand for one group of letters. One carries the whole
 * drawing, the others are blank. Every accent or joiner gets a blank one of its
 * own with no width, because pdf.js, which Firefox and our own PDF tools read
 * with, takes any glyph whose text holds an accent to have no width, and puts a
 * space after it.
 */
function spell(text: string, advance: number, parts: FontPart[], rtl: boolean): Piece[] {
  const isMark = (unit: string) => /^[\p{Mn}\p{Cf}]$/u.test(unit)
  // Text that runs from the right is stored in the order it is seen. Readers turn it around again, sign by sign.
  const units = rtl ? [...text].reverse() : (text.match(/[^\p{Mn}\p{Cf}]+|[\p{Mn}\p{Cf}]/gu) ?? [text])
  const drawn = Math.max(
    0,
    units.findIndex((unit) => !isMark(unit)),
  )
  const letters = units.filter((unit) => !isMark(unit)).length
  const width = letters ? advance / letters : 0
  return units.map((unit, i) => {
    const own = isMark(unit) ? (letters || i !== drawn ? 0 : advance) : width
    return piece(unit, own, i === drawn ? parts : [])
  })
}

function piece(text: string, advance: number, parts: FontPart[]): Piece {
  const spots = parts.map((part) => `${part.id}@${Math.round(part.x)},${Math.round(part.y)}`)
  return { key: `${text}|${Math.round(advance)}|${spots.join(' ')}`, text, advance: Math.round(advance), parts }
}
