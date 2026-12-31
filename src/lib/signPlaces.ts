/**
 * What a signing request holds, and where its boxes stand. Nothing here needs
 * the PDF library, so the page can use it while drawing. signRequest.ts reads
 * and writes the PDF.
 */
import type { Language } from './i18n'

export type PlaceKind = 'signature' | 'name' | 'date'

/** A box on a page. Its place and size are shares of the page as a reader shows it, from the top left. */
export type Place = {
  id: string
  person: number
  kind: PlaceKind
  /** Counted from 0. */
  page: number
  x: number
  y: number
  w: number
  h: number
}

export type SignedAs = {
  name: string
  /** By the clock of the device it was signed on, such as 2026-12-30T18:05:00+05:30. */
  at: string
}

export type SignRequest = {
  title: string
  from: string
  message: string
  language: Language
  /** Pages of the document itself. The record follows them. */
  pages: number
  /** Where each person's line stands in the record: the page of the file, and points from its bottom. */
  rows: { page: number; y: number }[]
  /** SHA-256 of the file the request was made from. */
  fingerprint: string
  people: string[]
  places: Place[]
  /** One for each person, null until that person has signed. */
  signed: (SignedAs | null)[]
}

export type RequestDraft = Pick<SignRequest, 'title' | 'from' | 'message' | 'language' | 'people' | 'places'>

export const MOST_PEOPLE = 10
export const MOST_PLACES = 200
export const LONGEST_NAME = 80
export const LONGEST_MESSAGE = 1000

/** A first size for each kind, in points. */
const FIRST_SIZE: Record<PlaceKind, { w: number; h: number }> = {
  signature: { w: 170, h: 50 },
  name: { w: 170, h: 22 },
  date: { w: 110, h: 22 },
}
/** Smaller than this and nobody could read what is in it, in points. */
const SMALLEST = { w: 40, h: 14 }

export type PageSize = { width: number; height: number }

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high))

/** Keeps a box readable and inside the page. */
export function fitPlace<T extends Pick<Place, 'x' | 'y' | 'w' | 'h'>>(place: T, page: PageSize): T {
  const w = clamp(place.w, Math.min(1, SMALLEST.w / page.width), 1)
  const h = clamp(place.h, Math.min(1, SMALLEST.h / page.height), 1)
  return { ...place, w, h, x: clamp(place.x, 0, 1 - w), y: clamp(place.y, 0, 1 - h) }
}

/** A new box near the bottom of the page, where people sign, clear of the boxes already there. */
export function newPlace(
  id: string,
  kind: PlaceKind,
  person: number,
  page: number,
  size: PageSize,
  others: Place[],
): Place {
  const w = FIRST_SIZE[kind].w / size.width
  const h = FIRST_SIZE[kind].h / size.height
  const gap = 10 / size.height
  const here = others.filter((place) => place.page === page)
  const spot = (x: number, y: number) => fitPlace({ id, kind, person, page, x, y, w, h }, size)
  for (const x of [0.1, 0.55]) {
    for (let y = 0.72; y >= 0.05; y -= gap) {
      const place = spot(x, y)
      if (!here.some((other) => overlaps(place, other))) return place
    }
  }
  return spot(0.1, 0.72)
}

const overlaps = (a: Place, b: Place) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export type DraftProblem = 'no-people' | 'no-name' | 'same-name' | 'no-signature'

/** What still has to be done before a request can be saved, and for whom. */
export function draftProblem({ people, places }: RequestDraft): { problem: DraftProblem; person: number } | null {
  if (!people.length) return { problem: 'no-people', person: 0 }
  const names = people.map((name) => name.trim().toLowerCase())
  for (let person = 0; person < people.length; person += 1) {
    if (!names[person]) return { problem: 'no-name', person }
    if (names.indexOf(names[person]) < person) return { problem: 'same-name', person }
    if (!places.some((place) => place.person === person && place.kind === 'signature'))
      return { problem: 'no-signature', person }
  }
  return null
}

/** Takes a person and their boxes out, and renumbers everyone after them. */
export function withoutPerson<T extends Pick<RequestDraft, 'people' | 'places'>>(draft: T, person: number): T {
  return {
    ...draft,
    people: draft.people.filter((_, index) => index !== person),
    places: draft.places
      .filter((place) => place.person !== person)
      .map((place) => (place.person > person ? { ...place, person: place.person - 1 } : place)),
  }
}

/** This moment with the time zone of the device, so that a reader elsewhere is not misled. */
export function deviceTime(now: Date): string {
  const ahead = -now.getTimezoneOffset()
  const two = (value: number) => String(Math.trunc(Math.abs(value))).padStart(2, '0')
  const local = new Date(now.getTime() + ahead * 60_000).toISOString().slice(0, 19)
  return `${local}${ahead < 0 ? '-' : '+'}${two(ahead / 60)}:${two(ahead % 60)}`
}

/** "2026-12-30T18:05:00+05:30" as "2026-12-30 18:05 (UTC+05:30)". */
export function showTime(at: string): string {
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):\d{2}([+-]\d{2}:\d{2})$/.exec(at)
  return parts ? `${parts[1]} ${parts[2]} (UTC${parts[3]})` : at
}

const isText = (value: unknown, longest: number): value is string =>
  typeof value === 'string' && value.length <= longest
const isIndex = (value: unknown, below: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < below
const isShare = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1

/** The request inside a file that anyone may have made. Null unless every part of it can be trusted to draw. */
export function readRequestData(value: unknown): SignRequest | null {
  if (typeof value !== 'object' || value === null) return null
  const { title, from, message, language, pages, rows, fingerprint, people, places, signed } = value as Record<
    string,
    unknown
  >
  if (!isText(title, 300) || !isText(from, LONGEST_NAME) || !isText(message, LONGEST_MESSAGE)) return null
  if (language !== 'en' && language !== 'hi') return null
  if (!isIndex(pages, 100_000) || !pages) return null
  if (typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint)) return null
  if (!Array.isArray(people) || !people.length || people.length > MOST_PEOPLE) return null
  if (!people.every((name) => isText(name, LONGEST_NAME))) return null
  if (!Array.isArray(signed) || signed.length !== people.length) return null
  const marks = signed.map((mark: Record<string, unknown> | null) =>
    mark && isText(mark.name, LONGEST_NAME) && isText(mark.at, 40) ? { name: mark.name, at: mark.at } : null,
  )
  if (marks.some((mark, index) => !mark && signed[index] !== null)) return null
  if (!Array.isArray(rows) || rows.length !== people.length) return null
  const lines: SignRequest['rows'] = []
  for (const row of rows as (Record<string, unknown> | null)[]) {
    if (!row || !isIndex(row.page, 100_100) || row.page < pages || typeof row.y !== 'number') return null
    lines.push({ page: row.page, y: row.y })
  }
  if (!Array.isArray(places) || places.length > MOST_PLACES) return null
  const boxes: Place[] = []
  for (const place of places as (Record<string, unknown> | null)[]) {
    if (!place || !isText(place.id, 60) || !isIndex(place.person, people.length) || !isIndex(place.page, pages))
      return null
    if (place.kind !== 'signature' && place.kind !== 'name' && place.kind !== 'date') return null
    const { x, y, w, h } = place
    if (!isShare(x) || !isShare(y) || !isShare(w) || !isShare(h) || !w || !h) return null
    boxes.push({ id: place.id, person: place.person, page: place.page, kind: place.kind, x, y, w, h })
  }
  return { title, from, message, language, pages, rows: lines, fingerprint, people, places: boxes, signed: marks }
}
