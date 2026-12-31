/** Every browser in use holds a canvas of this many pixels. */
const SAFE_AREA = 16_777_216

function holds(width: number, height: number): boolean {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    // A canvas that is too large gives no error: it stays empty.
    ctx.fillRect(width - 1, height - 1, 1, 1)
    const held = ctx.getImageData(width - 1, height - 1, 1, 1).data[3] === 255
    canvas.width = 0
    return held
  } catch {
    return false
  }
}

/**
 * How much of a wanted canvas this browser can hold: 1 for all of it, less when
 * both sides have to shrink. Phones stop far earlier than computers do.
 */
export function canvasRoom(width: number, height: number, test = holds): number {
  if (width * height <= SAFE_AREA && Math.max(width, height) <= 8192) return 1
  if (test(Math.round(width), Math.round(height))) return 1
  return Math.min(1, Math.sqrt(SAFE_AREA / (width * height)), 8192 / Math.max(width, height))
}
