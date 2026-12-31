/** How much contrast is asked for: words, large words and icons, or the strict level. */
export const GOALS = ['text', 'large', 'strict'] as const
export type Goal = (typeof GOALS)[number]
export const NEED: Record<Goal, number> = { text: 4.5, large: 3, strict: 7 }
