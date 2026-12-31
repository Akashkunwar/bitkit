/** An animated picture taken apart: stills, and how each one goes over the last. */
export type AnimatedPart = {
  /** A picture file of its own that a browser can open. */
  still: Blob
  left: number
  top: number
  width: number
  height: number
  ms: number
  /** Lay it over what is there. Otherwise it takes the place of it. */
  over: boolean
  /** What happens to its area before the next frame. */
  after: 'keep' | 'clear' | 'back'
}

export type AnimatedParts = {
  type: string
  width: number
  height: number
  /** How many times it plays. 0 is forever. */
  plays: number
  frames: AnimatedPart[]
}
