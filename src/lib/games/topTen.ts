import { GAME_ROSTER, gameRoot } from './roster'

/**
 * The top ten of one game or level, with the names people typed on this
 * device. For a game with a number the entry holds that number; for a game
 * that is only won or lost it holds how many times that person has won.
 */

export type TopEntry = { name: string; score: number; at: number }

export const TOP_KEPT = 10
export const NAME_LENGTH = 12
/** Names offered again with one press. */
export const NAMES_KEPT = 8

/**
 * Whether a game's list counts wins for each name. The rest list single
 * results. The crate puzzle keeps a best, but it is how many levels are done
 * on this device, not something one person did in one game.
 */
export function countsWins(id: string): boolean {
  const root = gameRoot(id)
  return !GAME_ROSTER[root]?.best || root === 'push' || id === 'show.rival'
}

/** Whole letters, so a Hindi syllable or an emoji is never cut in half. */
function letters(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl)
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment)
  return [...text]
}

/** A typed name made fit to show: one line, no control characters, twelve letters at most. */
export function cleanName(text: string): string {
  const line = text
    .normalize('NFC')
    // Direction marks could turn the rest of the row around; joiners stay, Hindi and emoji need them.
    .replace(/[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return letters(line).slice(0, NAME_LENGTH).join('').trim()
}

export const sameName = (a: string, b: string): boolean => a.toLocaleLowerCase() === b.toLocaleLowerCase()

const rank = (lower: boolean) => (a: TopEntry, b: TopEntry) =>
  (lower ? a.score - b.score : b.score - a.score) || a.at - b.at

/** Reads a stored list, leaving out anything that is not an entry. */
export function readTop(raw: unknown, lower: boolean): TopEntry[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
    .map((entry) => ({
      name: typeof entry.name === 'string' ? cleanName(entry.name) : '',
      score: typeof entry.score === 'number' && Number.isFinite(entry.score) ? entry.score : NaN,
      at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : 0,
    }))
    .filter((entry) => entry.name && !Number.isNaN(entry.score))
    .sort(rank(lower))
    .slice(0, TOP_KEPT)
}

/** The place a new score would take, 1 to 10, or null when it does not reach the list. Equals go below. */
export function placeOf(list: TopEntry[], score: number, lower: boolean): number | null {
  const better = list.filter((entry) => (lower ? entry.score <= score : entry.score >= score)).length
  return better < TOP_KEPT ? better + 1 : null
}

export function addScore(list: TopEntry[], entry: TopEntry, lower: boolean): TopEntry[] {
  return [...list, entry].sort(rank(lower)).slice(0, TOP_KEPT)
}

/**
 * One more win for a name. Everyone keeps one line, whatever case they typed
 * it in. A newcomer always gets a line: they take the place of whoever has the
 * fewest wins and has not won for longest.
 */
export function addWin(list: TopEntry[], name: string, at: number): TopEntry[] {
  const mine = list.find((entry) => sameName(entry.name, name))
  const others = list.filter((entry) => entry !== mine)
  if (!mine && others.length >= TOP_KEPT) {
    const out = others.reduce((low, entry) =>
      entry.score < low.score || (entry.score === low.score && entry.at < low.at) ? entry : low,
    )
    others.splice(others.indexOf(out), 1)
  }
  return [...others, { name, score: (mine?.score ?? 0) + 1, at }].sort(rank(false))
}

/**
 * Takes a line just written back out, for another name to go in its place.
 * `out` is what it replaced: the line it pushed off the list, or the wins that
 * name had before. Lines removed or added since then are left as they are.
 */
export function takeBack(list: TopEntry[], line: { name: string; at: number }, out: TopEntry[], lower: boolean) {
  const mine = list.find((entry) => entry.at === line.at && sameName(entry.name, line.name))
  if (!mine) return list
  return [...list.filter((entry) => entry !== mine), ...out].sort(rank(lower)).slice(0, TOP_KEPT)
}

/** Puts a name first in the list of names used lately. */
export function rememberName(names: string[], name: string): string[] {
  return [name, ...names.filter((other) => !sameName(other, name))].slice(0, NAMES_KEPT)
}

export function readNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const names = raw.filter((name): name is string => typeof name === 'string').map(cleanName)
  return names
    .filter((name, at) => name && names.findIndex((other) => sameName(other, name)) === at)
    .slice(0, NAMES_KEPT)
}
