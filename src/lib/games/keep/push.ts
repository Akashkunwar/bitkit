import { isInt, isList, isShape, isText, type Test } from '../saved'

/** An unfinished level of the crate puzzle, with the steps Undo can take back. */
export type PushKeep = { level: number; rows: string[]; moves: number; pushes: number; history: PushStepKeep[] }
export type PushStepKeep = { rows: string[]; moves: number; pushes: number }
export const PUSH_UNDO_KEPT = 200

/** A warehouse with the walls and marks of its level, and nothing added or lost. */
export const isPushKeep =
  (levels: string[][]): Test<PushKeep> =>
  (value): value is PushKeep => {
    if (typeof value !== 'object' || value === null) return false
    const level = levels[(value as PushKeep).level]
    if (!level) return false
    const floor = (row: string) => row.replace(/[@$]/g, ' ').replace(/[+*]/g, '.')
    const count = (rows: string[], marks: string) => [...rows.join('')].filter((char) => marks.includes(char)).length
    const rows: Test<string[]> = (raw): raw is string[] =>
      isList(isText(60), level.length, level.length)(raw) &&
      raw.every((row, at) => floor(row) === floor(level[at])) &&
      count(raw, '@+') === 1 &&
      count(raw, '$*') === count(level, '$*')
    const step = { rows, moves: isInt(0, 1e6), pushes: isInt(0, 1e6) }
    return isShape<PushKeep>({
      level: isInt(0, levels.length - 1),
      ...step,
      history: isList(isShape<PushStepKeep>(step), 0, PUSH_UNDO_KEPT),
    })(value)
  }
