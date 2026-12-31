/** Turns a drawing on screen into files that look right by themselves. */

/** Most browsers refuse a larger picture, or quietly hand back an empty one. */
const LONGEST_SIDE = 8192
const MOST_PIXELS = 40_000_000

/** Mermaid sizes a drawing to its container. A file needs a size of its own, and a white sheet. */
export function drawingToSvg(svg: string): string {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  const [, , width, height] = (root.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  if (width > 0 && height > 0) {
    root.setAttribute('width', String(Math.ceil(width)))
    root.setAttribute('height', String(Math.ceil(height)))
  }
  root.setAttribute('style', 'background: #ffffff')
  return new XMLSerializer().serializeToString(root)
}

/** Twice the drawn size, so it stays sharp when enlarged, or as much as the browser can hold. */
export function pngScale(width: number, height: number): number {
  return Math.min(2, LONGEST_SIDE / Math.max(width, height), Math.sqrt(MOST_PIXELS / (width * height)))
}

export async function drawingToPng(svg: string): Promise<Blob> {
  const image = new Image()
  // Labels are HTML inside the SVG. From a blob: address, Chrome treats those as foreign and locks the canvas.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawingToSvg(svg))}`
  await image.decode()
  const scale = pngScale(image.naturalWidth, image.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture came out.'))), 'image/png')
  })
}
