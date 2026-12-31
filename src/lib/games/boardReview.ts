/**
 * Looking back at a finished board game: how good each move was, and which one
 * lost the game. The engines say how every choice would turn out for the side
 * to move, from 0 (lost) to 1 (won); this turns that into words and marks.
 */

export type Rated = { move: number; chance: number }

/** A search value as a chance. Anything past `sure` is a game already decided. */
export function chanceOf(value: number, scale: number, sure: number): number {
  if (value >= sure) return 1
  if (value <= -sure) return 0
  return 1 / (1 + Math.exp(-value / scale))
}

export type Verdict = 'good' | 'slip' | 'mistake'

export type Judged = {
  move: number
  /** 0 for the side that began the game, 1 for the other. */
  by: 0 | 1
  /** The strongest choice, when it was clearly better than the move played. */
  better: number | null
  /** The chance given away, 0 to 1. */
  lost: number
  verdict: Verdict
}

/** One position of the game: who was to move, what they played, and how each choice was rated. */
export type Turn = { by: 0 | 1; move: number; rated: Rated[] }

const SLIP = 0.14
const MISTAKE = 0.3

/**
 * Judges a whole game. Worked out from the last move back: what a move led to
 * is already known from the position after it, which sees further than a
 * search from the move itself. `end` is the result, 0 or 1 for the side that
 * won, 2 for a draw, null for a game that was left.
 */
export function judge(turns: Turn[], end: 0 | 1 | 2 | null): Judged[] {
  const out: Judged[] = []
  let after: { by: 0 | 1; chance: number } | null =
    end === null ? null : end === 2 ? { by: 0, chance: 0.5 } : { by: end, chance: 1 }
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const { by, move, rated } = turns[index]
    const own = rated.find((item) => item.move === move)?.chance ?? 0.5
    const played: number = after ? (after.by === by ? after.chance : 1 - after.chance) : own
    const others = rated.filter((item) => item.move !== move)
    const top = others.reduce<Rated | null>((best, item) => (!best || item.chance > best.chance ? item : best), null)
    const lost = top ? Math.max(0, top.chance - played) : 0
    // The rating of the move itself must agree that something better was there; a later slip is not its fault.
    const real = top && lost >= SLIP && top.chance > own + 0.05
    out.unshift({
      move,
      by,
      better: real ? top.move : null,
      lost: real ? lost : 0,
      verdict: !real ? 'good' : lost >= MISTAKE ? 'mistake' : 'slip',
    })
    after = { by, chance: Math.max(played, top?.chance ?? 0) }
  }
  return out
}

/**
 * The move that lost the game: of the loser's moves the one that gave most
 * away, and the later one of equals. -1 when no single move did.
 */
export function losingMove(judged: Judged[], end: 0 | 1 | 2 | null): number {
  if (end !== 0 && end !== 1) return -1
  let at = -1
  judged.forEach((item, index) => {
    if (item.by === end || item.verdict === 'good') return
    if (at < 0 || item.lost >= judged[at].lost - 0.02) at = index
  })
  return at
}
