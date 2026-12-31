/** Writes a GIF that stores only what changed from one frame to the next. No canvas, so it runs in a worker. */
import { createGifPaletteBuilder, GifWriter, indexGifFrame, type GifEncodeOptions, type GifPalette } from './gif'

const solid = (rgba: Uint8ClampedArray, p: number) => rgba[p + 3] >= 128

type Patch = { left: number; top: number; width: number; height: number; rgba: Uint8ClampedArray }

/**
 * The part of `next` that has to be drawn over `shown`. Pixels that may stay
 * are left see-through. Null when nothing changed.
 */
function changedPart(
  next: Uint8ClampedArray,
  before: Uint8ClampedArray | null,
  shown: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
): Patch | null {
  const far = tolerance * tolerance * 3
  const changed = new Uint8Array(width * height)
  let [x0, y0, x1, y1] = [width, height, -1, -1]
  for (let y = 0, i = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += 1) {
      const p = i * 4
      if (!solid(next, p)) continue
      if (solid(shown, p)) {
        // The same as last time, so what is shown was already near enough.
        if (before && before[p] === next[p] && before[p + 1] === next[p + 1] && before[p + 2] === next[p + 2]) continue
        const off = (shown[p] - next[p]) ** 2 + (shown[p + 1] - next[p + 1]) ** 2 + (shown[p + 2] - next[p + 2]) ** 2
        if (off <= far) continue
      }
      changed[i] = 1
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  if (x1 < 0) return null
  const patch = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
  const rgba = new Uint8ClampedArray(patch.width * patch.height * 4)
  for (let y = 0; y < patch.height; y += 1) {
    for (let x = 0; x < patch.width; x += 1) {
      const i = (y0 + y) * width + x0 + x
      if (!changed[i]) continue
      const to = (y * patch.width + x) * 4
      rgba[to] = next[i * 4]
      rgba[to + 1] = next[i * 4 + 1]
      rgba[to + 2] = next[i * 4 + 2]
      rgba[to + 3] = 255
    }
  }
  return { ...patch, rgba }
}

/** The same patch on a see-through frame of full size. */
function spread(patch: Patch, width: number, height: number): Patch {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < patch.height; y += 1)
    rgba.set(
      patch.rgba.subarray(y * patch.width * 4, (y + 1) * patch.width * 4),
      ((patch.top + y) * width + patch.left) * 4,
    )
  return { left: 0, top: 0, width, height, rgba }
}

/** True when a pixel that shows something has to become see-through in the next frame. */
function hasToClear(now: Uint8ClampedArray, next: Uint8ClampedArray): boolean {
  for (let p = 0; p < now.length; p += 4) if (solid(now, p) && !solid(next, p)) return true
  return false
}

/** The most a colour may be off, squared, at full strength. */
const LOSSY_FULL = 2200

/**
 * Bends colours a little where that lets the packing run on. `strength` goes
 * from 0 to 100. What a pixel loses is partly carried to the next one, so flat
 * areas keep their shade.
 */
export function lossyIndices(indices: Uint8Array, palette: GifPalette, strength: number): Uint8Array {
  if (strength <= 0 || indices.length < 2) return indices
  const most = (Math.min(100, strength) / 100) * LOSSY_FULL
  const { colors, transparentIndex } = palette
  let bits = 2
  while (1 << bits < colors.length) bits += 1
  const first = (1 << bits) + 2
  // The same words the packer will know at this point, as a tree.
  const child = new Int16Array(4096).fill(-1)
  const sibling = new Int16Array(4096).fill(-1)
  const value = new Uint8Array(4096)
  let next = first
  const out = indices.slice()
  let word = out[0]
  let [r, g, b] = [0, 0, 0]
  for (let i = 1; i < indices.length; i += 1) {
    const want = indices[i]
    const colour = colors[want]
    let exact = -1
    let near = -1
    let nearest = most + 1
    for (let code = child[word]; code >= 0; code = sibling[code]) {
      if (value[code] === want) {
        exact = code
        break
      }
      if (want === transparentIndex || value[code] === transparentIndex) continue
      const other = colors[value[code]]
      const off = (colour.r + r - other.r) ** 2 + (colour.g + g - other.g) ** 2 + (colour.b + b - other.b) ** 2
      if (off < nearest) {
        nearest = off
        near = code
      }
    }
    if (exact >= 0) {
      word = exact
      r = g = b = 0
    } else if (near >= 0) {
      const other = colors[value[near]]
      out[i] = value[near]
      word = near
      r = (colour.r + r - other.r) / 2
      g = (colour.g + g - other.g) / 2
      b = (colour.b + b - other.b) / 2
    } else {
      if (next < 4096) {
        value[next] = want
        sibling[next] = child[word]
        child[word] = next
        next += 1
      } else {
        child.fill(-1)
        next = first
      }
      word = want
      r = g = b = 0
    }
  }
  return out
}

type DeltaOptions = {
  /** How far a colour may be off before a pixel is drawn again, 0 to 40. */
  tolerance?: number
  /** See `lossyIndices`. */
  lossy?: number
  /** Whether a frame may use the colours made for it alone. Left out, every frame uses the shared ones. */
  own?: (colours: GifPalette) => boolean
}

const allKnown = (rgba: Uint8ClampedArray, { exact }: GifPalette): boolean => {
  for (let p = 0; p < rgba.length; p += 4)
    if (rgba[p + 3] && !exact.has((rgba[p] << 16) | (rgba[p + 1] << 8) | rgba[p + 2])) return false
  return true
}

/**
 * Takes whole frames one at a time and writes the part that differs. The shared
 * palette needs a see-through slot. A frame handed over must not change later.
 */
export class GifDeltaWriter {
  /** Bytes each frame came to; 0 for one that looks like the last. */
  readonly sizes: number[] = []
  private readonly writer: GifWriter
  private readonly shown: Uint8ClampedArray
  private before: Uint8ClampedArray | null = null
  private current: { rgba: Uint8ClampedArray; delayCs: number } | null = null
  private ready: { patch: Patch; indices: Uint8Array; own?: GifPalette; clear: boolean; at: number } | null = null
  private delay = 0
  private frames = 0
  private readonly width: number
  private readonly height: number
  private readonly palette: GifPalette
  private readonly options: GifEncodeOptions
  private readonly delta: DeltaOptions

  constructor(
    width: number,
    height: number,
    palette: GifPalette,
    options: GifEncodeOptions = {},
    delta: DeltaOptions = {},
  ) {
    this.width = width
    this.height = height
    this.palette = palette
    this.options = options
    this.delta = delta
    this.writer = new GifWriter(width, height, palette, options)
    this.shown = new Uint8ClampedArray(width * height * 4)
  }

  add(rgba: Uint8ClampedArray, delayCs: number): void {
    if (this.current) this.place(this.current.rgba, this.current.delayCs, rgba)
    this.current = { rgba, delayCs }
  }

  finish(): { bytes: Uint8Array; frames: number } {
    if (this.current) this.place(this.current.rgba, this.current.delayCs, null)
    this.current = null
    this.flush()
    return { bytes: this.writer.finish(), frames: this.frames }
  }

  private flush(): void {
    if (!this.ready) return
    const { patch, indices, own, clear, at } = this.ready
    const before = this.writer.size
    this.writer.addPatch(indices, Math.min(65535, this.delay), { ...patch, palette: own, clear })
    this.sizes[at] = this.writer.size - before
    this.frames += 1
    this.ready = null
  }

  private place(rgba: Uint8ClampedArray, delayCs: number, next: Uint8ClampedArray | null): void {
    const { width, height, shown, options, delta } = this
    const at = this.sizes.push(0) - 1
    const clear = !!next && hasToClear(rgba, next)
    // A frame that is wiped afterwards has to hold everything that can be seen.
    let patch = clear
      ? changedPart(rgba, null, new Uint8ClampedArray(shown.length), width, height, 0)
      : changedPart(rgba, this.before, shown, width, height, delta.tolerance ?? 0)
    // The first frame has to be there, so has an empty one after a frame that is wiped, and one frame
    // cannot stay for more than eleven minutes.
    if (!patch && (!this.ready || this.ready.clear || this.delay + delayCs > 65535))
      patch = { left: 0, top: 0, width: 1, height: 1, rgba: new Uint8ClampedArray(4) }
    this.before = clear ? null : rgba
    if (!patch) {
      this.delay += delayCs
      return
    }
    // Some apps paint what the first frame leaves out, so it always covers the whole picture.
    if (!at) patch = spread(patch, width, height)
    this.flush()
    let own: GifPalette | undefined
    if (delta.own && !allKnown(patch.rgba, this.palette)) {
      const holes = patch.rgba.some((value, i) => i % 4 === 3 && !value)
      const local = createGifPaletteBuilder({ ...options, transparent: holes }, patch.width * patch.height)
      local.add(patch.rgba)
      const colours = local.finish()
      if (delta.own(colours)) own = colours
    }
    const palette = own ?? this.palette
    const indices = lossyIndices(indexGifFrame({ ...patch, delayCs: 0 }, palette, options), palette, delta.lossy ?? 0)
    this.ready = { patch, indices, own, clear, at }
    this.delay = delayCs
    if (clear) {
      shown.fill(0)
      return
    }
    const { colors, transparentIndex } = palette
    for (let i = 0; i < indices.length; i += 1) {
      if (indices[i] === transparentIndex) continue
      const p = ((patch.top + Math.floor(i / patch.width)) * width + patch.left + (i % patch.width)) * 4
      const colour = colors[indices[i]]
      shown[p] = colour.r
      shown[p + 1] = colour.g
      shown[p + 2] = colour.b
      shown[p + 3] = 255
    }
  }
}
