/** Who the wheel stopped on, newest first. Kept in this browser. */
export const WINNERS_KEY = 'random-winners'
export const MOST_WINNERS = 200

export type Winner = { id: string; name: string; at: number }

export function readWinners(stored: unknown): Winner[] {
  if (!Array.isArray(stored)) return []
  return (stored as unknown[])
    .flatMap((item): Winner[] => {
      const { id, name, at } = (item ?? {}) as Record<string, unknown>
      return typeof id === 'string' && typeof name === 'string' && typeof at === 'number' && Math.abs(at) < 8.6e15
        ? [{ id, name, at }]
        : []
    })
    .slice(0, MOST_WINNERS)
}
