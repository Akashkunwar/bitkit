/**
 * HarfBuzz, the text shaper inside Chrome, Firefox and Android, as a small
 * WebAssembly file. It turns a string into the glyphs a font needs for it and
 * where each one sits: joined Hindi consonants, the i-matra drawn before its
 * letter, Arabic letters in their joined forms.
 *
 * It is called directly and not through harfbuzzjs's own wrapper, which waits
 * for the engine while the module loads. The build target does not allow that.
 */
import { bytesOf } from './bytesOf'

type Pointer = number

type Exports = {
  memory: WebAssembly.Memory
  __wasm_call_ctors: () => void
  malloc: (size: number) => Pointer
  free: (at: Pointer) => void
  hb_blob_create: (data: Pointer, length: number, mode: number, user: Pointer, destroy: Pointer) => Pointer
  hb_face_create: (blob: Pointer, index: number) => Pointer
  hb_face_collect_unicodes: (face: Pointer, set: Pointer) => void
  hb_set_create: () => Pointer
  hb_set_destroy: (set: Pointer) => void
  hb_set_get_population: (set: Pointer) => number
  hb_set_next_many: (set: Pointer, after: number, out: Pointer, size: number) => number
  hb_font_create: (face: Pointer) => Pointer
  hb_buffer_create: () => Pointer
  hb_buffer_reset: (buffer: Pointer) => void
  hb_buffer_add_utf16: (buffer: Pointer, text: Pointer, length: number, from: number, count: number) => void
  hb_buffer_set_direction: (buffer: Pointer, direction: number) => void
  hb_buffer_set_language: (buffer: Pointer, language: Pointer) => void
  hb_language_from_string: (text: Pointer, length: number) => Pointer
  hb_buffer_guess_segment_properties: (buffer: Pointer) => void
  hb_shape: (font: Pointer, buffer: Pointer, features: Pointer, count: number) => void
  hb_buffer_get_length: (buffer: Pointer) => number
  hb_buffer_get_glyph_infos: (buffer: Pointer, length: Pointer) => Pointer
  hb_buffer_get_glyph_positions: (buffer: Pointer, length: Pointer) => Pointer
}

/** One glyph in drawing order, in font units. `cluster` is where its text starts in the string. */
export type ShapedGlyph = { gid: number; cluster: number; advance: number; x: number; y: number }

export type HbFont = {
  coverage: Set<number>
  /** Shapes `text` from `start` to `end`. The rest of the string is only looked at for how letters join. */
  shape: (text: string, start: number, end: number, rtl: boolean, lang?: string) => ShapedGlyph[]
}

const READ_ONLY = 1
const LEFT_TO_RIGHT = 4
const RIGHT_TO_LEFT = 5
/** Both glyph tables are five 32-bit numbers a row. */
const ROW = 5
const PAGE = 65536

export type HarfBuzz = { open: (font: Uint8Array) => HbFont }

export async function startHarfBuzz(bytes: BufferSource): Promise<HarfBuzz> {
  let hb: Exports | null = null
  const stop = () => {
    throw new Error('The text shaper stopped.')
  }
  const { instance } = await WebAssembly.instantiate(bytes, {
    env: {
      _abort_js: stop,
      _emscripten_runtime_keepalive_clear: () => undefined,
      _setitimer_js: () => 0,
      emscripten_resize_heap: (size: number) => {
        const memory = hb?.memory
        if (!memory) return 0
        try {
          const wanted = Math.max(size >>> 0, memory.buffer.byteLength * 1.2)
          memory.grow(Math.ceil((wanted - memory.buffer.byteLength) / PAGE))
          return 1
        } catch {
          return 0
        }
      },
    },
    wasi_snapshot_preview1: { proc_exit: stop },
  })
  const api = (hb = instance.exports as unknown as Exports)
  api.__wasm_call_ctors()

  const copyIn = (data: Uint8Array): Pointer => {
    const at = api.malloc(data.length || 1)
    if (!at) throw new Error('There is not enough memory for the fonts.')
    new Uint8Array(api.memory.buffer).set(data, at)
    return at
  }
  const buffer = api.hb_buffer_create()
  const languages = new Map<string, Pointer>()
  const languageOf = (tag: string): Pointer => {
    let found = languages.get(tag)
    if (found === undefined) {
      const text = new TextEncoder().encode(tag)
      const at = copyIn(text)
      found = api.hb_language_from_string(at, text.length)
      api.free(at)
      languages.set(tag, found)
    }
    return found
  }

  const open = (bytesOfFont: Uint8Array): HbFont => {
    const blob = api.hb_blob_create(copyIn(bytesOfFont), bytesOfFont.length, READ_ONLY, 0, 0)
    const face = api.hb_face_create(blob, 0)
    const font = api.hb_font_create(face)

    const set = api.hb_set_create()
    api.hb_face_collect_unicodes(face, set)
    const size = api.hb_set_get_population(set)
    const list = api.malloc(size * 4 || 1)
    api.hb_set_next_many(set, -1, list, size)
    const coverage = new Set(new Uint32Array(api.memory.buffer, list, size))
    api.free(list)
    api.hb_set_destroy(set)

    const shape: HbFont['shape'] = (text, start, end, rtl, lang) => {
      const codes = new Uint16Array(text.length)
      for (let i = 0; i < text.length; i += 1) codes[i] = text.charCodeAt(i)
      const at = copyIn(new Uint8Array(codes.buffer))
      api.hb_buffer_reset(buffer)
      api.hb_buffer_add_utf16(buffer, at, text.length, start, end - start)
      api.free(at)
      api.hb_buffer_set_direction(buffer, rtl ? RIGHT_TO_LEFT : LEFT_TO_RIGHT)
      if (lang) api.hb_buffer_set_language(buffer, languageOf(lang))
      api.hb_buffer_guess_segment_properties(buffer)
      api.hb_shape(font, buffer, 0, 0)
      const count = api.hb_buffer_get_length(buffer)
      const infos = new Uint32Array(api.memory.buffer, api.hb_buffer_get_glyph_infos(buffer, 0), count * ROW)
      const spots = new Int32Array(api.memory.buffer, api.hb_buffer_get_glyph_positions(buffer, 0), count * ROW)
      return Array.from({ length: count }, (_, i) => ({
        gid: infos[i * ROW],
        cluster: infos[i * ROW + 2],
        advance: spots[i * ROW],
        x: spots[i * ROW + 2],
        y: spots[i * ROW + 3],
      }))
    }
    return { coverage, shape }
  }
  return { open }
}

export async function loadHarfBuzz(): Promise<HarfBuzz> {
  const { default: wasm } = await import('harfbuzzjs/dist/harfbuzz.wasm?url&inline')
  return startHarfBuzz(bytesOf(wasm))
}
