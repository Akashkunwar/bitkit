import { canMove, freshMaze, MAZE_STEP } from '../maze'
import { isInt, isList, isShape, type Test } from '../saved'

/** An unfinished maze. The walls come back from the seed; cells are row times width plus column. */
export type MazeKeep = {
  seed: number
  at: number
  frames: number
  hints: number
  trail: number[]
  visited: number[]
}

export const isMazeKeep =
  (w: number, h: number): Test<MazeKeep> =>
  (value): value is MazeKeep => {
    const cell = isInt(0, w * h - 1)
    const shaped = isShape<MazeKeep>({
      seed: isInt(0),
      at: cell,
      frames: isInt(0, 1e8),
      hints: isInt(0, 1e5),
      trail: isList(cell, 1, w * h),
      visited: isList(cell, 1, w * h),
    })
    if (!shaped(value)) return false
    // The trail runs from the start through open passages and never reaches the exit.
    const maze = freshMaze(value.seed, w, h)
    return (
      value.at !== w * h - 1 &&
      value.trail[0] === 0 &&
      value.trail[value.trail.length - 1] === value.at &&
      value.trail.every((to, index) => {
        if (index === 0) return true
        const from = value.trail[index - 1]
        const r = Math.floor(from / w)
        const c = from % w
        return [1, 2, 4, 8].some(
          (dir) => canMove(maze, r, c, dir) && (r + MAZE_STEP.dr[dir]) * w + c + MAZE_STEP.dc[dir] === to,
        )
      })
    )
  }
