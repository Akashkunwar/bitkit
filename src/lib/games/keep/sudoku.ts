import { isInt, isList, isShape, isText, type Test } from '../saved'
import { sudokuSolved } from '../sudoku'

/** An unfinished Sudoku. Grids are 81 digits, 0 for empty; notes are two base-36 characters a cell. */
export type SudokuKeep = {
  solution: string
  /** 1 where the number was given. */
  given: string
  grid: string
  notes: string
  /** Earlier grids and notes, oldest first. */
  history: [string, string][]
  mistakes: number
  hints: number
  seconds: number
}

export const SUDOKU_UNDO_KEPT = 120

export const packGrid = (grid: number[]) => grid.join('')
export const unpackGrid = (text: string) => [...text].map(Number)
export const packNotes = (notes: number[]) => notes.map((mask) => mask.toString(36).padStart(2, '0')).join('')
export const unpackNotes = (text: string) =>
  Array.from({ length: 81 }, (_, at) => parseInt(text.slice(at * 2, at * 2 + 2), 36))

const isGrid: Test<string> = (value): value is string => isText(81)(value) && /^[0-9]{81}$/.test(value)
const isNotes: Test<string> = (value): value is string =>
  isText(162)(value) && /^[0-9a-z]{162}$/.test(value) && unpackNotes(value).every((mask) => mask < 512)

const isShaped = isShape<SudokuKeep>({
  solution: isGrid,
  given: isGrid,
  grid: isGrid,
  notes: isNotes,
  history: isList(
    (entry): entry is [string, string] =>
      Array.isArray(entry) && entry.length === 2 && isGrid(entry[0]) && isNotes(entry[1]),
    0,
    SUDOKU_UNDO_KEPT,
  ),
  mistakes: isInt(0, 1e6),
  hints: isInt(0, 81 * 10),
  seconds: isInt(0, 1e7),
})

export const isSudokuKeep: Test<SudokuKeep> = (value): value is SudokuKeep =>
  isShaped(value) &&
  sudokuSolved(unpackGrid(value.solution)) &&
  value.grid !== value.solution &&
  /^[01]+$/.test(value.given) &&
  [...value.given].every((given, at) => given === '0' || value.grid[at] === value.solution[at])
