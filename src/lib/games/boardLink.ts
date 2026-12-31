import { replay, type BoardSpec } from './boardSpecs'

/**
 * A board game played by sending links. The whole game travels in the part of
 * the address after "#", which browsers never send to a server: a name for the
 * match, the choices made before it, and every move so far. The receiver plays
 * the moves over again, so a link can only hold a game the rules allow.
 */

export type Match = {
  match: string
  opts: string
  moves: number[]
  /** The side this device plays. */
  seat: 0 | 1
  /** How many moves had been passed over, either way, when the last link was sent or opened. */
  base: number
  /** The moves on this device were sent and the friend is next. */
  sent: boolean
  /** The result was counted in the statistics. */
  filed?: boolean
  at: number
}

export type Incoming = { match: string; opts: string; moves: number[] }

export const LINK_MARK = 'play'
/** Matches kept on a device; the oldest go first. */
export const MATCHES_KEPT = 20

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export function packMoves(moves: number[], size: number): string {
  return moves.map((move) => (size > 64 ? ALPHABET[move >> 6] : '') + ALPHABET[move & 63]).join('')
}

export function unpackMoves(text: string, size: number): number[] | null {
  const width = size > 64 ? 2 : 1
  if (text.length % width || text.length > 1200) return null
  const out: number[] = []
  for (let at = 0; at < text.length; at += width) {
    const digits = [...text.slice(at, at + width)].map((letter) => ALPHABET.indexOf(letter))
    if (digits.includes(-1)) return null
    const move = digits.reduce((sum, digit) => sum * 64 + digit, 0)
    if (move >= size) return null
    out.push(move)
  }
  return out
}

export function newMatchId(random: () => number = Math.random): string {
  return Array.from({ length: 6 }, () => ALPHABET[Math.floor(random() * 62)]).join('')
}

/** The part after "#": `play=connect.1.Ab3dEf.1.DDEC`. */
export const linkHash = <S>(spec: BoardSpec<S>, game: Incoming): string =>
  `${LINK_MARK}=${spec.id}.1.${game.match}.${game.opts}.${packMoves(game.moves, spec.size)}`

export type Read = { ok: true; game: Incoming } | { ok: false; why: 'none' | 'other' | 'broken' }

/** Reads a whole address, or only the part after "#". `other` is a good link for another game. */
export function readLink<S>(spec: BoardSpec<S>, text: string): Read {
  const found = text.match(/play=([a-z]+)\.(\d+)\.([A-Za-z0-9]{4,12})\.([A-Za-z0-9]{1,4})\.([A-Za-z0-9_-]*)/)
  if (!found) return { ok: false, why: text.includes(`${LINK_MARK}=`) ? 'broken' : 'none' }
  const [, id, version, match, opts, packed] = found
  if (id !== spec.id) return { ok: false, why: 'other' }
  const moves = version === '1' ? unpackMoves(packed, spec.size) : null
  if (!moves || !replay(spec, opts, moves)) return { ok: false, why: 'broken' }
  return { ok: true, game: { match, opts, moves } }
}

const startsWith = (long: number[], short: number[]) =>
  long.length >= short.length && short.every((move, index) => long[index] === move)

export type Arrival =
  /** `new`: first seen here. `moved`: the friend's move. `same`: nothing new. `old`: behind what is here. `clash`: tells it differently. */
  { kind: 'new' | 'moved' | 'same' | 'old' | 'clash'; match: Match }

/** The side of whoever opens a link they have not seen: the one to move, or after the end the one who did not finish it. */
export function seatFor<S>(spec: BoardSpec<S>, game: Incoming): 0 | 1 {
  const positions = replay(spec, game.opts, game.moves)
  if (!positions) return 0
  const last = positions[positions.length - 1]
  if (spec.end(last) === null || positions.length < 2) return spec.turn(last)
  return spec.turn(positions[positions.length - 2]) === 0 ? 1 : 0
}

/** Fits an opened link to what this device knows of the match. A clash is only reported; nothing is overwritten. */
export function receive<S>(
  spec: BoardSpec<S>,
  known: Match | undefined,
  game: Incoming,
  now: number,
  force = false,
): Arrival {
  const fresh = { ...game, base: game.moves.length, sent: false, at: now }
  if (!known) return { kind: 'new', match: { ...fresh, seat: seatFor(spec, game) } }
  if (known.opts === game.opts) {
    if (known.moves.length === game.moves.length && startsWith(known.moves, game.moves)) {
      return { kind: 'same', match: known }
    }
    if (startsWith(game.moves, known.moves)) return { kind: 'moved', match: { ...known, ...fresh, filed: known.filed } }
    if (startsWith(known.moves, game.moves) && !force) return { kind: 'old', match: known }
  }
  if (!force) return { kind: 'clash', match: known }
  return { kind: 'moved', match: { ...known, ...fresh, seat: known.seat, filed: known.filed } }
}

/** Puts a match at the front of the list, and drops the oldest past the limit. */
export function keepMatch(list: Match[], match: Match): Match[] {
  return [match, ...list.filter((item) => item.match !== match.match)].slice(0, MATCHES_KEPT)
}

/** Stored matches that still make sense; anything damaged is left out. */
export function readMatches<S>(spec: BoardSpec<S>, raw: unknown): Match[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is Match => {
      if (typeof item !== 'object' || item === null) return false
      const { match, opts, moves, seat, base, at } = item as Partial<Match>
      return (
        typeof match === 'string' &&
        typeof opts === 'string' &&
        Array.isArray(moves) &&
        moves.every((move) => Number.isInteger(move)) &&
        (seat === 0 || seat === 1) &&
        Number.isInteger(base) &&
        typeof at === 'number' &&
        replay(spec, opts, moves) !== null
      )
    })
    .slice(0, MATCHES_KEPT)
}
