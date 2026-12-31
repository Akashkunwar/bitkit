import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { exportPdf, turnAnnotation, type Annotation, type PageState } from '../lib/pdfEdit'
import { changedPage, changePages, redoChange, startHistory, undoChange } from '../lib/pdfHistory'
import { boxOf, limitMove, moveEnd, moveMark, resizeMark, straighten } from '../lib/pdfMarks'

const shape: Annotation = {
  id: 's',
  kind: 'shape',
  shape: 'box',
  x: 10,
  y: 20,
  w: 30,
  h: 40,
  color: '#ff0000',
  width: 2,
}
const image: Annotation = { id: 'i', kind: 'image', x: 10, y: 10, w: 40, h: 20, dataUrl: '' }
const line: Annotation = {
  id: 'l',
  kind: 'line',
  style: 'arrow',
  lines: [
    [
      { x: 0, y: 0 },
      { x: 50, y: 10 },
    ],
  ],
  color: '#000000',
  width: 1,
}
const text: Annotation = { id: 't', kind: 'text', x: 10, y: 10, text: 'Hi', size: 12, color: '#000000' }
const page = (id: string, annotations: Annotation[] = []): PageState => ({
  id,
  sourceIndex: 0,
  rotation: 0,
  annotations,
})

describe('moving and resizing marks', () => {
  it('moves every kind', () => {
    expect(moveMark(shape, 5, -5)).toMatchObject({ x: 15, y: 15, w: 30, h: 40 })
    expect(moveMark(line, 1, 2)).toMatchObject({
      lines: [
        [
          { x: 1, y: 2 },
          { x: 51, y: 12 },
        ],
      ],
    })
    expect(moveMark(text, 1, 1)).toMatchObject({ x: 11, y: 11, text: 'Hi' })
  })

  it('stretches a box freely, also past its own corner', () => {
    const box = boxOf(shape)!
    expect(resizeMark(shape, box, 'se', { x: 60, y: 30 })).toMatchObject({ x: 10, y: 20, w: 50, h: 10 })
    expect(resizeMark(shape, box, 'nw', { x: 100, y: 100 })).toMatchObject({ x: 40, y: 60, w: 60, h: 40 })
  })

  it('keeps the shape of a picture and scales text by its size', () => {
    expect(resizeMark(image, boxOf(image)!, 'se', { x: 90, y: 50 })).toMatchObject({ x: 10, y: 10, w: 80, h: 40 })
    const box = { x: 10, y: 10, w: 20, h: 15 }
    expect(resizeMark(text, box, 'se', { x: 50, y: 40 })).toMatchObject({ x: 10, y: 10, size: 24 })
    expect(resizeMark(text, box, 'se', { x: 10, y: 10 })).toMatchObject({ size: 4 })
  })

  it('keeps part of a mark on the page', () => {
    const by = limitMove({ x: 10, y: 10, w: 40, h: 40 }, -500, 5000, { w: 200, h: 300 })
    expect(by).toEqual({ x: -38, y: 278 })
  })

  it('moves one end of a line and straightens with Shift', () => {
    expect(moveEnd(line, 1, { x: 9, y: 9 })).toMatchObject({
      lines: [
        [
          { x: 0, y: 0 },
          { x: 9, y: 9 },
        ],
      ],
    })
    const flat = straighten({ x: 0, y: 0 }, { x: 50, y: 4 })
    expect(flat.y).toBeCloseTo(0)
  })

  it('turns lines and shapes with the page, and four turns bring them back', () => {
    for (const mark of [shape, line]) {
      let turned: Annotation = mark
      for (const height of [100, 200, 100, 200]) turned = turnAnnotation(turned, height)
      expect(boxOf(turned)).toEqual(boxOf(mark))
    }
  })
})

describe('undo and redo', () => {
  const [a, b] = [page('a'), page('b')]

  it('goes back and forward over anything, such as a deleted page', () => {
    const cut = changePages(startHistory([a, b]), [a])
    const back = undoChange(cut)
    expect(back.now).toEqual([a, b])
    expect(redoChange(back).now).toEqual([a])
    expect(undoChange(back)).toEqual(back)
    expect(changePages(back, [b]).future).toEqual([])
  })

  it('takes a run of nudges as one step', () => {
    let history = startHistory([a])
    for (const id of ['1', '2', '3']) history = changePages(history, [page(id)], 'move-x')
    expect(undoChange(history).now).toEqual([a])
    history = changePages(undoChange(history), [page('4')], 'move-x')
    expect(undoChange(history).now).toEqual([a])
  })

  it('shows the page that changed', () => {
    expect(changedPage([a, b], [a, { ...b }], 'a')).toBe('b')
    expect(changedPage([a, b], [a], 'b')).toBe('a')
    expect(changedPage([a, b], [b, a], 'b')).toBe('b')
  })
})

describe('marks in the saved file', () => {
  /** What was drawn on the page after its own content. */
  async function drawn(marks: Annotation[], prepare?: (page: ReturnType<PDFDocument['addPage']>) => void) {
    const source = await PDFDocument.create()
    const made = source.addPage([400, 600])
    made.drawRectangle({ x: 0, y: 0, width: 1, height: 1 })
    prepare?.(made)
    const out = await PDFDocument.load(await exportPdf(await source.save(), [page('p', marks)]))
    let words = ''
    for (const [, object] of out.context.enumerateIndirectObjects()) {
      if (object instanceof PDFRawStream && !object.dict.has(PDFName.of('Subtype'))) {
        words += `${new TextDecoder('latin1').decode(decodePDFRawStream(object).decode())}\n`
      }
    }
    return words
  }
  const cover: Annotation = { id: 'w', kind: 'whiteout', x: 0, y: 0, w: 50, h: 20, color: '#ffffff', opacity: 1 }

  /** Where drawing the last box started, its top left corner, after every shift in force. */
  function lastBox(words: string): [number, number] {
    const steps = [...words.matchAll(/([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) cm/g)].map((m) =>
      m.slice(1).map(Number),
    )
    const shift = steps.filter(([, , , , x, y]) => x || y).pop()!
    return [shift[4], shift[5]]
  }

  it('starts from the corner of the visible part on a cropped page', async () => {
    expect(lastBox(await drawn([cover]))).toEqual([0, 600])
    const cropped = await drawn([cover], (made) => made.setCropBox(36, 50, 300, 500))
    expect(lastBox(cropped)).toEqual([36, 550])
  })

  it('draws lines, arrows, boxes and ovals', async () => {
    const plain = await drawn([])
    for (const mark of [
      shape,
      { ...shape, shape: 'oval' } as Annotation,
      line,
      { ...line, style: 'strike' } as Annotation,
    ]) {
      const words = await drawn([mark])
      expect(words.length).toBeGreaterThan(plain.length + 30)
      expect(words).not.toMatch(/NaN|undefined/)
    }
  })
})
