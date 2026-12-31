import type { Point } from './pdfEdit'

/** Where the canvas sits on screen: its outer corner, its border, and the size of the drawing area inside it. */
export type PadFrame = {
  left: number
  top: number
  borderLeft: number
  borderTop: number
  shownWidth: number
  shownHeight: number
}

/** The canvas pixel under the pointer. A canvas is rarely shown at its own pixel size, so both axes are scaled. */
export function padPoint(
  pointer: { clientX: number; clientY: number },
  frame: PadFrame,
  canvas: { width: number; height: number },
): Point {
  if (!frame.shownWidth || !frame.shownHeight) return { x: 0, y: 0 }
  return {
    x: ((pointer.clientX - frame.left - frame.borderLeft) * canvas.width) / frame.shownWidth,
    y: ((pointer.clientY - frame.top - frame.borderTop) * canvas.height) / frame.shownHeight,
  }
}

export function padFrame(canvas: HTMLCanvasElement): PadFrame {
  const rect = canvas.getBoundingClientRect()
  return {
    left: rect.left,
    top: rect.top,
    borderLeft: canvas.clientLeft,
    borderTop: canvas.clientTop,
    shownWidth: canvas.clientWidth,
    shownHeight: canvas.clientHeight,
  }
}
