import { degrees, PDFDocument, PDFName } from '@cantoo/pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'
import { inspectPdfBytes } from '../lib/pdfInspect'
import { ALL_ALLOWED, protectPdf } from '../lib/pdfLock'
import {
  deviceTime,
  draftProblem,
  fitPlace,
  newPlace,
  readRequestData,
  showTime,
  withoutPerson,
  type Place,
  type RequestDraft,
} from '../lib/signPlaces'
import { getTool } from '../registry'
import {
  addSignature,
  addressFor,
  fingerprintOf,
  hasDigitalSignature,
  makeRequest,
  readRequest,
  SignRequestError,
} from '../lib/signRequest'

/** A short stroke of ink on nothing. */
const INK =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADwAAAAUCAQAAAB7CpaiAAAAp0lEQVR42u2VQRKAIAhFkekI3P+E3YEWjakJKJkumlg5DPJ5gAXw2yILspsYAGAP84RRl51raNHqBRCPloey225ylB2RRinpKasxvzN/9E63lPUzxxtosdTMeYSXmZg4Zds8LZQiiNsFRLk8MrRk08zLc1+xkmRF3LPL9fbLU05eLafKcme2OpL7dUaB2LvLMnOv5EX8bKk8bXVNT3sGS7/tK34a37cDvtVXc/Qfaz4AAAAASUVORK5CYII='
const NOW = new Date('2026-12-30T10:00:00Z')

const box = (person: number, kind: Place['kind'], page = 0, y = 0.7): Place => ({
  id: `${person}${kind}${page}`,
  person,
  kind,
  page,
  x: 0.1,
  y,
  w: 0.3,
  h: 0.06,
})

const draft = (extra: Partial<RequestDraft> = {}): RequestDraft => ({
  title: 'Lease.pdf',
  from: 'Meera',
  message: 'Please sign by Friday.',
  language: 'en',
  people: ['Asha Rao', 'Ravi'],
  places: [box(0, 'signature'), box(0, 'date', 0, 0.8), box(1, 'signature', 1), box(1, 'name', 1, 0.8)],
  ...extra,
})

let original: Uint8Array

async function makePdf(turns: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const turn of turns) {
    const page = doc.addPage([400, 600])
    page.drawText('The words of the agreement', { x: 40, y: 500, size: 14 })
    page.setRotation(degrees(turn))
  }
  return doc.save()
}

const boxesOn = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes)).getPages().map((page) => page.node.Annots()?.asArray().length ?? 0)

beforeAll(async () => {
  original = await makePdf([0, 90])
})

describe('a request that travels in the file', () => {
  it('goes in and comes out again', async () => {
    const asked = await makeRequest(original, draft())
    const request = await readRequest(asked)
    expect(request).toMatchObject({
      title: 'Lease.pdf',
      people: ['Asha Rao', 'Ravi'],
      pages: 2,
      signed: [null, null],
      fingerprint: await fingerprintOf(original),
    })
    // Two boxes on each page. On the record: a line for each person, and the link.
    expect(await boxesOn(asked)).toEqual([2, 2, 3])
    expect(await readRequest(original)).toBeNull()
  })

  it('is signed by one person after the other', async () => {
    const asked = await makeRequest(original, draft())
    const first = await addSignature(asked, { person: 1, name: 'Ravi Kumar', picture: INK }, NOW)
    expect(first.request.signed).toEqual([null, { name: 'Ravi Kumar', at: deviceTime(NOW) }])
    expect(await boxesOn(first.bytes)).toEqual([2, 0, 2])

    const second = await addSignature(first.bytes, { person: 0, name: 'Asha Rao', picture: INK }, NOW)
    expect(await boxesOn(second.bytes)).toEqual([0, 0, 1])
    const request = await readRequest(second.bytes)
    expect(request?.signed.every(Boolean)).toBe(true)
    // The first signer's mark and the sender's facts are still there.
    expect(request).toMatchObject({ signed: [{ name: 'Asha Rao' }, { name: 'Ravi Kumar' }], from: 'Meera' })
    expect((await inspectPdfBytes(second.bytes)).pageCount).toBe(3)
  })

  it('refuses a second signature from the same person, and one after everybody has signed', async () => {
    const one = await makeRequest(original, draft({ people: ['Asha'], places: [box(0, 'signature')] }))
    const signed = await addSignature(one, { person: 0, name: 'Asha', picture: INK }, NOW)
    await expect(addSignature(signed.bytes, { person: 0, name: 'Asha', picture: INK }, NOW)).rejects.toMatchObject({
      kind: 'finished',
    })
    const two = await addSignature(await makeRequest(original, draft()), { person: 0, name: 'A', picture: INK }, NOW)
    await expect(addSignature(two.bytes, { person: 0, name: 'A', picture: INK }, NOW)).rejects.toMatchObject({
      kind: 'already-signed',
    })
  })

  it('says so when pages were added or taken out on the way', async () => {
    const doc = await PDFDocument.load(await makeRequest(original, draft()))
    doc.addPage()
    await expect(readRequest(await doc.save())).rejects.toMatchObject({ kind: 'pages-changed' })
  })

  it('refuses a locked file and one that is no PDF', async () => {
    const locked = await protectPdf(original, { userPassword: 'x', ownerPassword: '', permissions: ALL_ALLOWED })
    await expect(makeRequest(locked, draft())).rejects.toMatchObject({ kind: 'locked' })
    await expect(readRequest(new TextEncoder().encode('hello'))).rejects.toBeInstanceOf(SignRequestError)
  })

  it('starts a second record page when there are many people', async () => {
    const people = Array.from({ length: 10 }, (_, i) => `Person ${i + 1}`)
    const places = people.map((_, i) => box(i, 'signature'))
    const asked = await makeRequest(original, draft({ people, places, message: 'word '.repeat(200).trim() }))
    const request = await readRequest(asked)
    expect((await PDFDocument.load(asked)).getPageCount()).toBeGreaterThan(3)
    expect(request?.rows.every((row) => row.y >= 40)).toBe(true)
  })

  it('writes Hindi names and messages', async () => {
    const asked = await makeRequest(
      original,
      draft({
        language: 'hi',
        people: ['आशा राव'],
        places: [box(0, 'signature'), box(0, 'name')],
        message: 'कृपया हस्ताक्षर करें।',
      }),
    )
    const { bytes } = await addSignature(asked, { person: 0, name: 'आशा राव', picture: INK }, NOW)
    expect((await readRequest(bytes))?.signed[0]?.name).toBe('आशा राव')
  })

  it('sends the signer to the page of this tool', () => {
    expect(new URL(addressFor('en')).pathname).toBe(getTool('signrequest')?.path)
    expect(new URL(addressFor('hi')).pathname).toBe(`/hi${getTool('signrequest')?.path}`)
  })

  it('knows a file with a certified signature, which a change would break', async () => {
    expect(await hasDigitalSignature(original)).toBe(false)
    const doc = await PDFDocument.load(original)
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [], SigFlags: 3 }))
    expect(await hasDigitalSignature(await doc.save())).toBe(true)
  })

  it('draws upright on pages that are stored turned', async () => {
    const turned = await makePdf([0, 90, 180, 270])
    const places = [0, 1, 2, 3].flatMap((page) => [box(0, 'signature', page, 0.1), box(0, 'name', page, 0.2)])
    const asked = await makeRequest(turned, draft({ people: ['Asha'], places }))
    const { bytes } = await addSignature(asked, { person: 0, name: 'Asha', picture: INK }, NOW)
    expect(await boxesOn(bytes)).toEqual([0, 0, 0, 0, 1])
  })
})

describe('a request made by somebody else', () => {
  const good = {
    title: 't',
    from: '',
    message: '',
    language: 'en',
    pages: 1,
    rows: [{ page: 1, y: 300 }],
    fingerprint: 'a'.repeat(64),
    people: ['Asha'],
    places: [{ id: '1', person: 0, kind: 'signature', page: 0, x: 0.1, y: 0.1, w: 0.2, h: 0.1 }],
    signed: [null],
  }

  it('is read when it is whole', () => expect(readRequestData(good)).toEqual(good))

  it.each([
    ['nothing', null],
    ['text', 'hi'],
    ['no people', { ...good, people: [], signed: [], rows: [] }],
    ['a page that is not there', { ...good, places: [{ ...good.places[0], page: 1 }] }],
    ['a person who is not there', { ...good, places: [{ ...good.places[0], person: 1 }] }],
    ['a box outside the page', { ...good, places: [{ ...good.places[0], x: 4 }] }],
    ['a number that is none', { ...good, places: [{ ...good.places[0], w: NaN }] }],
    ['a record line inside the document', { ...good, rows: [{ page: 0, y: 1 }] }],
    ['a mark that is not one', { ...good, signed: ['yes'] }],
    ['a name as long as a book', { ...good, people: ['x'.repeat(5000)] }],
    ['a bad fingerprint', { ...good, fingerprint: '<b>' }],
  ])('is refused with %s', (_, value) => expect(readRequestData(value)).toBeNull())
})

describe('placing boxes', () => {
  const page = { width: 595, height: 842 }

  it('puts new boxes clear of each other and inside the page', () => {
    const places: Place[] = []
    for (let i = 0; i < 12; i += 1) places.push(newPlace(String(i), 'signature', 0, 0, page, places))
    places.forEach((a, i) => {
      expect(a.x + a.w).toBeLessThanOrEqual(1)
      expect(a.y + a.h).toBeLessThanOrEqual(1)
      for (const b of places.slice(i + 1))
        expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false)
    })
  })

  it('keeps a dragged box on the page and large enough to read', () => {
    const fitted = fitPlace({ x: 2, y: -1, w: 0.001, h: 5 }, page)
    expect(fitted.w).toBeCloseTo(40 / 595)
    expect(fitted).toMatchObject({ y: 0, h: 1 })
    expect(fitted.x + fitted.w).toBeCloseTo(1)
  })

  it('says what is still missing', () => {
    expect(draftProblem(draft())).toBeNull()
    expect(draftProblem(draft({ people: [], places: [] }))?.problem).toBe('no-people')
    expect(draftProblem(draft({ people: ['Asha', ' '] }))).toEqual({ problem: 'no-name', person: 1 })
    expect(draftProblem(draft({ people: ['Asha', 'asha '] }))).toEqual({ problem: 'same-name', person: 1 })
    expect(draftProblem(draft({ places: [box(0, 'signature'), box(1, 'date')] }))).toEqual({
      problem: 'no-signature',
      person: 1,
    })
  })

  it('takes a person out with their boxes', () => {
    const { people, places } = withoutPerson(draft(), 0)
    expect(people).toEqual(['Ravi'])
    expect(places.map((place) => place.person)).toEqual([0, 0])
  })

  it('writes the time with its zone', () => {
    expect(deviceTime(NOW)).toMatch(/^2026-12-30T\d\d:\d\d:00[+-]\d\d:\d\d$/)
    expect(Date.parse(deviceTime(NOW))).toBe(NOW.getTime())
    expect(showTime('2026-12-30T18:05:00+05:30')).toBe('2026-12-30 18:05 (UTC+05:30)')
    expect(showTime('odd')).toBe('odd')
  })
})
