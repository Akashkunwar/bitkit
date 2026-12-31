import type { Language } from './i18n'
import { offsetMinutes } from './meeting'
import { findPlaces, placeForZone, popularPlaces } from './places'
import { modernZone, usableZone } from './zones'

/** Several cities on one clock: which ones, and how each differs from home. */

export type City = { name: string; zone: string }

export const MOST_CITIES = 24

/** The name in the visitor's language. A name that is not in our list gives way to the main city of its zone. */
export function cityIn(city: City, language: Language): string {
  const found = findPlaces(city.name, language, 40).find((place) => place.zone === city.zone)
  return found?.name ?? placeForZone(city.zone, language)
}

/** The cities out of storage or a link, which anyone can write. Null when there is no list at all. */
export function readCities(value: unknown): City[] | null {
  if (!Array.isArray(value)) return null
  const seen = new Set<string>()
  return value
    .flatMap((entry: Partial<City> | null) => {
      if (!entry || typeof entry.name !== 'string' || typeof entry.zone !== 'string') return []
      const zone = usableZone(entry.zone)
      if (!zone) return []
      // Only names we know, so that a link cannot put words of its own on the page.
      const name = cityIn({ name: entry.name.slice(0, 60), zone }, 'en')
      if (seen.has(`${name}~${zone}`)) return []
      seen.add(`${name}~${zone}`)
      return [{ name, zone }]
    })
    .slice(0, MOST_CITIES)
}

export const citiesToParam = (cities: readonly City[]): string =>
  cities.map(({ name, zone }) => `${name}~${zone}`).join('|')

export const citiesFromParam = (text: string): City[] =>
  readCities(
    text.split('|').map((part) => {
      const [name = '', zone = ''] = part.split('~')
      return { name, zone }
    }),
  ) ?? []

/** What somebody sees who has not chosen any: big cities that are not on their own time. */
export function startingCities(home: string): City[] {
  return popularPlaces('en')
    .filter(({ zone }) => zone !== modernZone(home))
    .slice(0, 5)
    .map(({ name, zone }) => ({ name, zone }))
}

export type CityTime = {
  hour: number
  minute: number
  /** Midnight of its calendar day as a UTC time, for writing the date. */
  day: number
  /** Minutes ahead of home, or behind it. */
  difference: number
  /** Calendar days from home's: 1 is tomorrow. */
  dayShift: number
  /** Six in the morning until six in the evening. */
  light: boolean
}

const DAY = 86_400_000

export function cityTime(at: number, zone: string, home: string): CityTime {
  const date = new Date(at)
  const offset = offsetMinutes(date, zone)
  const homeOffset = offsetMinutes(date, home)
  const wall = at + offset * 60_000
  const day = Math.floor(wall / DAY) * DAY
  const homeDay = Math.floor((at + homeOffset * 60_000) / DAY) * DAY
  const minutes = Math.floor((wall - day) / 60_000)
  const hour = Math.floor(minutes / 60)
  return {
    hour,
    minute: minutes % 60,
    day,
    difference: offset - homeOffset,
    dayShift: Math.round((day - homeDay) / DAY),
    light: hour >= 6 && hour < 18,
  }
}

/** "4 h 30 min ahead", said from home. */
export function differenceWords(minutes: number, language: Language): string {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (!minutes) return L('Same time', 'यही समय')
  const hours = Math.floor(Math.abs(minutes) / 60)
  const rest = Math.abs(minutes) % 60
  const size = [hours ? L(`${hours} h`, `${hours} घंटे`) : '', rest ? L(`${rest} min`, `${rest} मिनट`) : '']
    .filter(Boolean)
    .join(' ')
  return minutes > 0 ? L(`${size} ahead`, `${size} आगे`) : L(`${size} behind`, `${size} पीछे`)
}
