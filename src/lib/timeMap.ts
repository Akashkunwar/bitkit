/**
 * Where each moment of a recording ends up after an edit. A map is a list of stretches that keep their order inside:
 * `from`..`to` before the edit is `at`..`until` after it. A reversed stretch has `until` before `at`, and a stretch
 * that was cut out is simply missing.
 */

export type Stretch = { from: number; to: number; at: number; until: number }
export type TimeMap = Stretch[]

const SLACK = 1e-6

export const sameTimes = (duration: number): TimeMap => [{ from: 0, to: duration, at: 0, until: duration }]

/** The moment after the edit, or null when it was cut out. */
export function timeAfter(map: TimeMap, time: number): number | null {
  for (const { from, to, at, until } of map) {
    if (time < from - SLACK || time > to + SLACK) continue
    const share = to > from ? Math.max(0, Math.min(1, (time - from) / (to - from))) : 0
    return at + (until - at) * share
  }
  return null
}

/** The moment before the edit. Something the edit put in, or a time past the end, gives the nearest one. */
export function timeBefore(map: TimeMap, time: number): number {
  let nearest = 0
  let distance = Infinity
  for (const { from, to, at, until } of map) {
    const low = Math.min(at, until)
    const high = Math.max(at, until)
    const inside = Math.max(low, Math.min(high, time))
    const away = Math.abs(time - inside)
    if (away >= distance) continue
    distance = away
    nearest = until === at ? from : from + ((inside - at) / (until - at)) * (to - from)
    if (!away) break
  }
  return nearest
}

/** Like `timeAfter`, but a moment that was cut out gives the place where the cut now is. */
export const timeAfterNear = (map: TimeMap, time: number): number =>
  timeBefore(
    map.map(({ from, to, at, until }) => ({ from: at, to: until, at: from, until: to })),
    time,
  )

export function timeThrough(maps: TimeMap[], time: number): number | null {
  let now: number | null = time
  for (const map of maps) {
    if (now === null) return null
    now = timeAfter(map, now)
  }
  return now
}

export const timeBackThrough = (maps: TimeMap[], time: number): number =>
  maps.reduceRight((now, map) => timeBefore(map, now), time)

/** Puts the map of one part into the whole: before it nothing moves, after it everything shifts. */
export function withinPart(inner: TimeMap, start: number, end: number, newLength: number, duration: number): TimeMap {
  const shift = newLength - (end - start)
  const map: TimeMap = []
  if (start > 0) map.push({ from: 0, to: start, at: 0, until: start })
  for (const s of inner) map.push({ from: s.from + start, to: s.to + start, at: s.at + start, until: s.until + start })
  if (end < duration) map.push({ from: end, to: duration, at: end + shift, until: duration + shift })
  return map
}
