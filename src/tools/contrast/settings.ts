export const GOALS = ['text', 'large', 'strict'] as const
export type Goal = (typeof GOALS)[number]
export const GOAL_RATIO: Record<Goal, number> = { text: 4.5, large: 3, strict: 7 }

export const CONTRAST_DEFAULTS = {
  fg: '#f4f7f7',
  bg: '#10201f',
  apca: false,
  goal: 'text' as Goal,
  list: 'White: #ffffff\nPaper: #f4f3ee\nLine: #c9c6ba\nMuted: #6b6a61\nGreen: #1c5e41\nInk: #161613',
}
export type ContrastSettings = typeof CONTRAST_DEFAULTS
export type ContrastUpdate = (patch: Partial<ContrastSettings>) => void

/** How much an APCA figure is good for, from the draft's own reading guide. */
export function apcaUse(lc: number): 'body' | 'content' | 'large' | 'shape' | 'none' {
  const size = Math.abs(lc)
  return size >= 75 ? 'body' : size >= 60 ? 'content' : size >= 45 ? 'large' : size >= 30 ? 'shape' : 'none'
}
