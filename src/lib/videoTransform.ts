/**
 * Geometry for Video transform. The crop is chosen in the output's
 * orientation (after rotate and flip), so "9:16" always means a tall result.
 * One affine matrix then maps source pixels straight onto the output canvas.
 */

export type Rotation = 0 | 90 | 180 | 270
/** Canvas order: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [number, number, number, number, number, number]
export type CropRatio = 'original' | '1:1' | '9:16' | '4:5' | '16:9' | '4:3' | 'free'
export type Rect = { x: number; y: number; width: number; height: number }
export type Size = { width: number; height: number }

export const CROP_RATIOS: { value: CropRatio; label: string }[] = [
  { value: 'original', label: 'None' },
  { value: '1:1', label: '1:1' },
  { value: '9:16', label: '9:16' },
  { value: '4:5', label: '4:5' },
  { value: '16:9', label: '16:9' },
  { value: '4:3', label: '4:3' },
  { value: 'free', label: 'Free' },
]

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

export function orientedSize(width: number, height: number, rotation: Rotation): Size {
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height }
}

/** Width ÷ height for a named ratio; null for none or free. */
export function ratioValue(ratio: CropRatio): number | null {
  if (ratio === 'original' || ratio === 'free') return null
  const [w, h] = ratio.split(':').map(Number)
  return w / h
}

const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2)

export type CropOptions = {
  ratio: CropRatio
  /** 0–1: where the crop sits along the spare width / height. 0.5 is centred. */
  x: number
  y: number
  /** 0.1–1: size of the crop relative to the largest one that fits (ratios), or of the frame (free). */
  zoom: number
  /** Free crop only: width and height as fractions of the frame. */
  freeWidth?: number
  freeHeight?: number
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0.5))

/** The crop in oriented-frame pixels, with even sides so H.264 accepts it. */
export function cropRect(frame: Size, options: CropOptions): Rect {
  const fw = frame.width
  const fh = frame.height
  let width: number
  let height: number
  const ratio = ratioValue(options.ratio)
  if (options.ratio === 'free') {
    width = fw * Math.min(1, Math.max(0.1, options.freeWidth ?? 1))
    height = fh * Math.min(1, Math.max(0.1, options.freeHeight ?? 1))
  } else if (ratio === null) {
    width = fw
    height = fh
  } else {
    const zoom = Math.min(1, Math.max(0.1, options.zoom || 1))
    width = Math.min(fw, fh * ratio) * zoom
    height = width / ratio
  }
  width = Math.min(even(fw), even(width))
  height = Math.min(even(fh), even(height))
  return {
    x: Math.round((fw - width) * clamp01(options.x)),
    y: Math.round((fh - height) * clamp01(options.y)),
    width,
    height,
  }
}

/** Output size for a crop: `shortEdge` 0 keeps it; otherwise scale down (never up) so the short side matches. */
export function outputSize(crop: Size, shortEdge: number): Size {
  const short = Math.min(crop.width, crop.height)
  const scale = shortEdge > 0 && short > shortEdge ? shortEdge / short : 1
  return { width: even(crop.width * scale), height: even(crop.height * scale) }
}

export function multiply(m: Matrix, n: Matrix): Matrix {
  // Returns m ∘ n: apply n first, then m.
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

export function applyMatrix(m: Matrix, x: number, y: number): { x: number; y: number } {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }
}

/** Source pixels → oriented frame: rotate clockwise, then mirror in the rotated frame. */
export function orientMatrix(
  width: number,
  height: number,
  rotation: Rotation,
  flipH: boolean,
  flipV: boolean,
): Matrix {
  let m: Matrix
  if (rotation === 90) m = [0, 1, -1, 0, height, 0]
  else if (rotation === 180) m = [-1, 0, 0, -1, width, height]
  else if (rotation === 270) m = [0, -1, 1, 0, 0, width]
  else m = [1, 0, 0, 1, 0, 0]
  const o = orientedSize(width, height, rotation)
  if (flipH) m = multiply([-1, 0, 0, 1, o.width, 0], m)
  if (flipV) m = multiply([1, 0, 0, -1, 0, o.height], m)
  return m
}

export type TransformSpec = {
  source: Size
  rotation: Rotation
  flipH: boolean
  flipV: boolean
  crop: Rect
  output: Size
}

/** One matrix from source pixels to output pixels: orient, shift by the crop, scale to the output. */
export function transformMatrix(spec: TransformSpec): Matrix {
  const orient = orientMatrix(spec.source.width, spec.source.height, spec.rotation, spec.flipH, spec.flipV)
  const sx = spec.output.width / spec.crop.width
  const sy = spec.output.height / spec.crop.height
  return multiply([sx, 0, 0, sy, -spec.crop.x * sx, -spec.crop.y * sy], orient)
}

/** Seconds of output for a span played at `speed`. */
export function outputDuration(start: number, end: number, speed: number): number {
  return Math.max(0, end - start) / (speed > 0 ? speed : 1)
}

export function turn(rotation: Rotation, delta: 90 | -90): Rotation {
  return ((((rotation + delta) % 360) + 360) % 360) as Rotation
}
