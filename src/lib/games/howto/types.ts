export type HowTo = {
  /** The aim, in one or two sentences. */
  goal: string
  rules: string[]
  /** What fingers do, for phones and tablets. */
  touch: string[]
  /** One situation worked through, step by step. */
  example: string
}

/**
 * A small picture of the board for the example, one string per cell. `.` is an
 * empty cell. A first character of `*` marks the cell the example is about,
 * `!` one to avoid, `?` one still unknown, and `~` a quiet one.
 */
export type HowToGrid = { rows: string[][]; look?: 'tiles' | 'round' }
