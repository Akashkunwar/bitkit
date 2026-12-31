import { isInt, isShape, isText, type Test } from '../saved'

/** An unfinished minefield. Masks are one character a square, row by row, 1 for yes. */
export type MinesKeep = {
  cols: number
  rows: number
  mines: string
  opened: string
  flags: string
  seconds: number
}

export const packMask = (mask: boolean[][]) => mask.map((row) => row.map((on) => (on ? '1' : '0')).join('')).join('')
export const unpackMask = (text: string, cols: number): boolean[][] =>
  Array.from({ length: text.length / cols }, (_, row) =>
    [...text.slice(row * cols, (row + 1) * cols)].map((char) => char === '1'),
  )

/** `size` is the level's own board; a phone may hold it turned on its side. */
export const isMinesKeep =
  (size: { cols: number; rows: number; mines: number }): Test<MinesKeep> =>
  (value): value is MinesKeep => {
    const cells = size.cols * size.rows
    const mask: Test<string> = (text): text is string =>
      isText(cells)(text) && text.length === cells && /^[01]*$/.test(text)
    const shaped = isShape<MinesKeep>({
      cols: isInt(1, 60),
      rows: isInt(1, 60),
      mines: mask,
      opened: mask,
      flags: mask,
      seconds: isInt(0, 1e7),
    })
    if (!shaped(value)) return false
    const upright = value.cols === size.cols && value.rows === size.rows
    const turned = value.cols === size.rows && value.rows === size.cols
    const squares = [...value.mines]
    const safeLeft = squares.some((mine, at) => mine === '0' && value.opened[at] === '0')
    return (
      (upright || turned) &&
      squares.filter((mine) => mine === '1').length === size.mines &&
      // An open mine is a lost game, and nothing left to open is a won one.
      squares.every((mine, at) => mine === '0' || value.opened[at] === '0') &&
      safeLeft
    )
  }
