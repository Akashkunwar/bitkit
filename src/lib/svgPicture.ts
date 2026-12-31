import { encodeCanvas } from './imagePixels'

/** A PNG of an SVG at these pixels. What the SVG leaves empty stays see-through. */
export async function svgPicture(svg: string, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable in this browser.')
    ctx.drawImage(image, 0, 0, width, height)
    return await encodeCanvas(canvas, 'image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}
