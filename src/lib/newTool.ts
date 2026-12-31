const DAY = 86_400_000
/** How long a tool stays new. */
export const NEW_FOR_DAYS = 30

/** True for the first 30 days after a tool was added. */
export function isNewTool({ added }: { added?: string }, now = Date.now()): boolean {
  if (!added) return false
  const age = now - Date.parse(added)
  // A clock set in the past, or a day that has not begun here yet, still counts as new.
  return age < NEW_FOR_DAYS * DAY
}
