/**
 * Unfinished games kept in localStorage. What comes back was written by an
 * older version, another tab or a hand edit, so a game describes the shape it
 * can carry on from and anything else is treated as "nothing saved".
 */

export type Test<T = unknown> = (value: unknown) => value is T

export const isInt =
  (min = -Infinity, max = Infinity): Test<number> =>
  (value): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

export const isBool: Test<boolean> = (value): value is boolean => typeof value === 'boolean'

export const isText =
  (max = 200): Test<string> =>
  (value): value is string =>
    typeof value === 'string' && value.length <= max

export const isOneOf =
  <T extends string | number | boolean | null>(...options: T[]): Test<T> =>
  (value): value is T =>
    (options as unknown[]).includes(value)

export const isNullOr =
  <T>(test: Test<T>): Test<T | null> =>
  (value): value is T | null =>
    value === null || test(value)

/** For an optional field: missing, or passing the test. */
export const isMaybe =
  <T>(test: Test<T>): Test<T | undefined> =>
  (value): value is T | undefined =>
    value === undefined || test(value)

/** A list whose length is between `min` and `max`, every entry passing `test`. */
export const isList =
  <T>(test: Test<T>, min = 0, max = 5000): Test<T[]> =>
  (value): value is T[] =>
    Array.isArray(value) && value.length >= min && value.length <= max && value.every((entry) => test(entry))

/** An object with at least these fields. Extra ones are ignored. */
export const isShape =
  <T extends object>(fields: { [K in keyof T]: Test<T[K]> }): Test<T> =>
  (value): value is T => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
    const record = value as Record<string, unknown>
    return (Object.keys(fields) as (keyof T & string)[]).every((key) => fields[key](record[key]))
  }

const VERSION = 1

export type Saved<T> = { at: number; state: T }

export function packSaved<T>(state: T, at: number) {
  return { v: VERSION, at, state }
}

/** The saved game, or null when there is none or it cannot be trusted. */
export function unpackSaved<T>(raw: unknown, valid: (state: unknown) => state is T): Saved<T> | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { v, at, state } = raw as { v?: unknown; at?: unknown; state?: unknown }
  if (v !== VERSION || typeof at !== 'number' || !Number.isFinite(at)) return null
  try {
    return valid(state) ? { at, state } : null
  } catch {
    // A check that trips over nonsense means the same as one that says no.
    return null
  }
}
