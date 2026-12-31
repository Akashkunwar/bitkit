/** Measuring rules for the frame around a game, kept apart so they can be tested without a browser. */

export type Span = { left: number; right: number }

/**
 * What a canvas stage is like on a phone. 'wide' ones are a thin strip on a
 * phone held upright. 'tall' ones leave the sides of a phone held sideways
 * empty, so the score and buttons go there. 'even' ones do too on longer phones.
 */
export type StageShape = 'tall' | 'even' | 'near' | 'wide'

export function stageShape(width?: number, height?: number): StageShape | undefined {
  if (!width || !height) return undefined
  const ratio = width / height
  if (ratio <= 0.86) return 'tall'
  if (ratio <= 1.06) return 'even'
  return ratio < 1.4 ? 'near' : 'wide'
}

/**
 * Room to leave on each side of the stage when the touch controls sit beside
 * it (landscape phones). Every control reaches in from its nearer edge; the
 * deepest reach wins. A control that spans the middle, such as a row of
 * buttons or a line of text across the whole pad, cannot sit beside anything,
 * so it is left out: counting it once shrank a stage to a thumbnail.
 */
export function padSide(pad: Span, controls: Span[]): number {
  const width = pad.right - pad.left
  if (width <= 0) return 0
  let side = 0
  for (const { left, right } of controls) {
    if (right <= left) continue
    const fromLeft = right - pad.left
    const fromRight = pad.right - left
    const reach = Math.min(fromLeft, fromRight)
    if (reach > width / 2) continue
    side = Math.max(side, reach)
  }
  return Math.ceil(side)
}

/** The narrowest column beside a stage that still holds a score or three buttons across. */
const HUD_SIDE = 132
const GAP = 12

export type Room = {
  width: number
  height: number
  /** Width over height of the stage. */
  ratio: number
  max: number
  /** What the touch buttons take at each edge. */
  padSide: number
}

/**
 * Where the score and buttons go on a phone held sideways. 'side' when the
 * stage leaves room at its edges anyway, because it is narrow or because the
 * touch buttons are there; the stage then has the full height. Otherwise one
 * low line above the stage.
 */
export function hudPlace(room: Room): 'side' | 'line' {
  const stage = Math.min(room.height * room.ratio, room.max, room.width - 2 * (room.padSide + GAP))
  return (room.width - stage) / 2 - GAP >= HUD_SIDE ? 'side' : 'line'
}
