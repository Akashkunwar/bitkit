import {
  BADGES,
  freshBadges,
  freshOverall,
  OVERALL,
  readBadges,
  type Badge,
  type BadgeRun,
  type OverallBadge,
} from '../../../lib/games/badges'
import { gameRoot } from '../../../lib/games/roster'
import { read, storedKeys, write } from './store'

const raw = (key: string) => read<unknown>(key, null)

function keep(name: string, badges: { id: string }[]) {
  if (!badges.length) return
  const now = Date.now()
  write(`${name}.badges`, {
    ...readBadges(raw(`${name}.badges`)),
    ...Object.fromEntries(badges.map((badge) => [badge.id, now])),
  })
}

/**
 * Hands out the badges a game has reached, and returns the new ones. Call it
 * with the run that just ended, or with null to catch up on scores from
 * before badges existed.
 */
export function award(id: string, run: BadgeRun | null): (Badge | OverallBadge)[] {
  const root = gameRoot(id)
  if (!BADGES[root]) return []
  const mine = freshBadges(id, storedKeys(), raw, run)
  keep(root, mine)
  const overall = freshOverall(storedKeys(), raw)
  keep(OVERALL, overall)
  return [...mine, ...overall]
}

/** Catches up on every game at once, for the statistics page. */
export function awardAll() {
  const keys = storedKeys()
  for (const root of Object.keys(BADGES)) keep(root, freshBadges(root, keys, raw, null))
  keep(OVERALL, freshOverall(keys, raw))
}

export const earnedBadges = (name: string): Record<string, number> => readBadges(raw(`${name}.badges`))
