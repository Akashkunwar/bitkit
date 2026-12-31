import { PDFDocument, PDFName, rgb } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { NO_CHANGE, changesNothing, recolour, recolourPdf } from '../lib/pdfColours'

const one = (look: Partial<typeof NO_CHANGE>, colour: number[]) => {
  const data = new Uint8ClampedArray([...colour, 255])
  recolour(data, { ...NO_CHANGE, ...look })
  return [...data].slice(0, 3)
}

async function colourful(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < 2; i += 1) {
    const page = doc.addPage([300, 200])
    page.drawRectangle({ x: 20, y: 20, width: 80, height: 60, color: rgb(1, 0, 0) })
    page.drawRectangle({ x: 120, y: 20, width: 80, height: 60, color: rgb(0.8, 0.8, 0.8) })
    page.drawText(`Page ${i + 1} words`, { x: 20, y: 150, size: 18, color: rgb(0, 0, 0.8) })
  }
  return doc.save()
}

describe('colours of a PDF', () => {
  it('changes pixels the way the sliders say', () => {
    expect(one({ grey: true }, [255, 0, 0])).toEqual([76, 76, 76])
    expect(one({ invert: true }, [255, 255, 255])).toEqual([0, 0, 0])
    expect(one({ darker: 50 }, [255, 255, 255])).toEqual([255, 255, 255])
    expect(one({ darker: 50 }, [128, 128, 128])[0]).toBeLessThan(80)
    expect(one({ whiter: 50 }, [200, 200, 200])).toEqual([255, 255, 255])
    expect(one({ whiter: 50 }, [0, 0, 0])).toEqual([0, 0, 0])
    expect(changesNothing(NO_CHANGE)).toBe(true)
  })

  it('covers only the chosen pages and keeps the text', async () => {
    const { bytes, note } = await recolourPdf(await colourful(), { ...NO_CHANGE, grey: true, darker: 40 }, '2')
    expect(note.pages).toBe(1)
    const doc = await PDFDocument.load(bytes)
    const states = (n: number) => doc.getPage(n).node.Resources()?.lookup(PDFName.of('ExtGState'))
    expect(String(states(0))).not.toContain('/Tint')
    expect(String(states(1))).toContain('/Tint')
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const loading = getDocument({ data: bytes.slice(), verbosity: 0 })
    const { items } = await (await (await loading.promise).getPage(2)).getTextContent()
    expect(items.map((item) => ('str' in item ? item.str : '')).join('')).toBe('Page 2 words')
    await loading.destroy()
  })
})
