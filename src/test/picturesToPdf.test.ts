import { PDFDocument, type PDFRawStream } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { drawJpeg, holdJpeg, jpegMatrix, jpegProfile } from '../lib/pdfJpeg'
import { CARD, cardCell, groupSheets, sheetFor } from '../lib/pictureSheets'
import type { Rotation } from '../lib/pageLayout'

/** A real 8 by 8 grey JPEG. */
const TINY = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAIAAgBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/AK9f/9k=',
  ),
  (c) => c.charCodeAt(0),
)

const segment = (marker: number, body: number[]) => [
  0xff,
  marker,
  (body.length + 2) >> 8,
  (body.length + 2) & 255,
  ...body,
]
const text = (value: string) => [...value].map((c) => c.charCodeAt(0))
/** Puts segments right after the start of the file. */
const withSegments = (...parts: number[][]) => Uint8Array.from([0xff, 0xd8, ...parts.flat(), ...TINY.slice(2)])
const lying = (orientation: number) =>
  segment(0xe1, [
    ...text('Exif\0\0'),
    ...text('MM\0*'),
    0,
    0,
    0,
    8,
    0,
    1,
    1,
    0x12,
    0,
    3,
    0,
    0,
    0,
    1,
    0,
    orientation,
    0,
    0,
    0,
    0,
    0,
    0,
  ])

describe('a JPEG in a PDF', () => {
  it('keeps its own bytes, without the hidden details', async () => {
    const doc = await PDFDocument.create()
    const held = await holdJpeg(doc, withSegments(lying(6), segment(0xfe, text('taken at home'))))
    expect(held?.lie).toBe(6)
    await drawJpeg(doc.addPage(), held!, 0, { x: 0, y: 0, width: 100, height: 100 })
    const saved = new TextDecoder('latin1').decode(await doc.save({ useObjectStreams: false }))
    expect(saved).not.toContain('taken at home')
    const stream = doc.context.lookup(held!.image.ref) as PDFRawStream
    // The pictures' own data, from the tables to the end mark.
    const tail = TINY.slice(20)
    expect([...stream.contents.slice(-tail.length)]).toEqual([...tail])
  })

  it('takes the colour profile along, in the order of its parts', async () => {
    const profile = Array.from({ length: 200 }, (_, i) => i)
    const part = (at: number, data: number[]) => segment(0xe2, [...text('ICC_PROFILE\0'), at, 2, ...data])
    const bytes = withSegments(part(2, profile.slice(120)), part(1, profile.slice(0, 120)))
    expect([...jpegProfile(bytes)!]).toEqual(profile)
    const doc = await PDFDocument.create()
    const held = await holdJpeg(doc, bytes)
    const stream = doc.context.lookup(held!.image.ref) as PDFRawStream
    expect(stream.dict.toString()).toContain('/ICCBased')
  })

  it('says no to what a PDF cannot show as it is', async () => {
    const doc = await PDFDocument.create()
    expect(await holdJpeg(doc, TINY.slice(0, 100))).toBeNull()
    expect(await holdJpeg(doc, Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBeNull()
  })

  /** Where the top left corner of the stored picture ends up, seen from the lower left. */
  const topLeft = (lie: number, rotation: Rotation) => {
    const [, , c, d, e, f] = jpegMatrix(lie, rotation, { x: 10, y: 20, width: 100, height: 50 })
    return [c + e, d + f].map(Math.round)
  }

  it.each([
    [1, 0, [10, 70]],
    [3, 0, [110, 20]],
    [6, 0, [110, 70]],
    [8, 0, [10, 20]],
    [1, 90, [110, 70]],
    [6, 270, [10, 70]],
    [2, 0, [110, 70]],
    [5, 0, [10, 70]],
  ] as [number, Rotation, number[]][])('lies the right way (EXIF %i, turned by %i)', (lie, rotation, corner) => {
    expect(topLeft(lie, rotation)).toEqual(corner)
  })
})

describe('several pictures on a page', () => {
  const setup = { pageSize: 'a4', orientation: 'auto', margin: 18, perPage: 2 } as const
  const wide = { width: 856, height: 540 }
  const tall = { width: 300, height: 900 }

  it('lays the page so that they come out largest', () => {
    expect(sheetFor([wide, wide], setup).width).toBeCloseTo(595.28)
    expect(sheetFor([tall, tall], setup).width).toBeCloseTo(841.89)
    expect(sheetFor([tall, tall], { ...setup, orientation: 'portrait' }).width).toBeCloseTo(595.28)
  })

  it.each([2, 4, 6] as const)('%i cells lie on the page, in reading order, and do not touch', (perPage) => {
    const { cells, width, height } = sheetFor([wide], { ...setup, pageSize: 'fit', perPage })
    expect(cells).toHaveLength(perPage)
    cells.forEach((cell, i) => {
      expect(cell.x).toBeGreaterThanOrEqual(17.9)
      expect(cell.y).toBeGreaterThanOrEqual(17.9)
      expect(cell.x + cell.width).toBeLessThanOrEqual(width - 17.9)
      expect(cell.y + cell.height).toBeLessThanOrEqual(height - 17.9)
      const next = cells[i + 1]
      if (next) expect(next.x > cell.x + cell.width || next.y + next.height < cell.y).toBe(true)
    })
  })

  it('makes a card as large as a card, the way it lies', () => {
    const cell = { x: 0, y: 0, width: 500, height: 400 }
    expect(cardCell(cell, wide)).toMatchObject({ width: CARD.long, height: CARD.short })
    expect(cardCell(cell, tall)).toMatchObject({ width: CARD.short, height: CARD.long })
  })

  it('starts a new page after a PDF', () => {
    const isPicture = (item: string) => item !== 'PDF'
    expect(groupSheets(['a', 'b', 'c', 'PDF', 'd', 'PDF', 'e', 'f'], isPicture, 2)).toEqual([
      ['a', 'b'],
      ['c'],
      ['PDF'],
      ['d'],
      ['PDF'],
      ['e', 'f'],
    ])
  })
})
