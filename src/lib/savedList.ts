/** Lists of things with an id: moving one, and putting one back. */

type Item = { id: string }

/** Moves one item to stand before another, or to the end when `before` is null or gone. */
export function moveBefore<T extends Item>(list: readonly T[], id: string, before: string | null): T[] {
  const item = list.find((entry) => entry.id === id)
  if (!item || before === id) return [...list]
  const rest = list.filter((entry) => entry.id !== id)
  const at = rest.findIndex((entry) => entry.id === before)
  return at < 0 ? [...rest, item] : [...rest.slice(0, at), item, ...rest.slice(at)]
}

/** The id that the item has to stand before to move one place up or down. Undefined at the end of the list. */
export function neighbour(list: readonly Item[], id: string, step: -1 | 1): string | null | undefined {
  const at = list.findIndex((entry) => entry.id === id)
  if (at < 0) return undefined
  if (step === -1) return at === 0 ? undefined : list[at - 1].id
  return at === list.length - 1 ? undefined : (list[at + 2]?.id ?? null)
}

/** Puts items that were taken out back between the neighbours they had. Items that are there again stay as they are. */
export function putBack<T extends Item>(now: readonly T[], before: readonly T[], ids: ReadonlySet<string>): T[] {
  const list = [...now]
  before.forEach((item, index) => {
    if (!ids.has(item.id) || list.some((entry) => entry.id === item.id)) return
    // The nearest item before it that is still here.
    for (let at = index - 1; at >= 0; at -= 1) {
      const place = list.findIndex((entry) => entry.id === before[at].id)
      if (place >= 0) {
        list.splice(place + 1, 0, item)
        return
      }
    }
    list.unshift(item)
  })
  return list
}
