/** Numbers behind the screen test pictures. */

export const GAMMAS = [1.8, 2, 2.2, 2.4, 2.6] as const

/**
 * The grey that gives off half the light of white on a screen with this gamma.
 * Black and white lines side by side also give off half, so the two match only
 * where the screen really has that gamma.
 */
export function halfLight(gamma: number): number {
  return Math.round(255 * 0.5 ** (1 / gamma))
}

/** Left edge of each of the 256 shades across a width, ending with the width itself. */
export function shadeEdges(width: number): number[] {
  return Array.from({ length: 257 }, (_, shade) => Math.round((shade / 256) * width))
}

/** Percent of full white. Dark greys show glow at the edges, light ones show tint. */
export const EVEN_LEVELS = [5, 20, 50, 80, 100] as const

export function levelColour(percent: number): string {
  const value = Math.round((percent / 100) * 255)
  return `rgb(${value} ${value} ${value})`
}

export const MOTION_SPEEDS = [240, 480, 960] as const

/** Left edge of a shape that slides in from the left, out on the right, and starts over. */
export function slideX(elapsedMs: number, speed: number, width: number, size: number): number {
  const travel = width + size
  return (((elapsedMs / 1000) * speed) % travel) - size
}
