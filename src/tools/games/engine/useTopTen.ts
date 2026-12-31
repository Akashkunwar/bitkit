import { useCallback, useState } from 'react'
import { lowerIsBetter } from '../../../lib/gameMerge'
import {
  addScore,
  addWin,
  countsWins,
  placeOf,
  readNames,
  readTop,
  rememberName,
  sameName,
  takeBack,
  type TopEntry,
} from '../../../lib/games/topTen'
import { read, write } from './store'

/** A result that earned a line in the list and waits for a name. `score` is null where the list counts wins. */
export type TopTicket = {
  id: string
  score: number | null
  place: number | null
  at: number
  name?: string
  /** Lines the saved one took the place of. */
  out?: TopEntry[]
}

export const topOf = (id: string): TopEntry[] =>
  readTop(read<unknown>(`${id}.top`, null), !countsWins(id) && lowerIsBetter(id))

export const usedNames = (): string[] => readNames(read<unknown>('names', null))

/** Does this result reach the list? `score` is ignored where the list counts wins. */
export function topTicket(id: string, score: number | null): TopTicket | null {
  if (countsWins(id)) return { id, score: null, place: null, at: Date.now() }
  if (score === null) return null
  const place = placeOf(topOf(id), score, lowerIsBetter(id))
  return place === null ? null : { id, score, place, at: Date.now() }
}

export type TopTen = {
  ticket: TopTicket | null
  offer: (ticket: TopTicket | null) => void
  /** Writes the waiting result down under a name. */
  save: (name: string) => void
  /** Takes the name just given back, so another one can be picked. */
  rename: () => void
}

export function useTopTen(): TopTen {
  const [ticket, offer] = useState<TopTicket | null>(null)
  const save = useCallback(
    (name: string) => {
      if (!ticket || !name || ticket.name) return
      // Read again first: another tab may have added to the list.
      const list = topOf(ticket.id)
      const next =
        ticket.score === null
          ? addWin(list, name, ticket.at)
          : addScore(list, { name, score: ticket.score, at: ticket.at }, lowerIsBetter(ticket.id))
      write(`${ticket.id}.top`, next)
      write('names', rememberName(usedNames(), name))
      const place = next.findIndex((entry) => entry.at === ticket.at && sameName(entry.name, name)) + 1
      offer({ ...ticket, name, place: place || ticket.place, out: list.filter((entry) => !next.includes(entry)) })
    },
    [ticket],
  )
  const rename = useCallback(() => {
    if (!ticket?.name) return
    const { id, name, at, out = [], score } = ticket
    write(`${id}.top`, takeBack(topOf(id), { name, at }, out, score !== null && lowerIsBetter(id)))
    offer(topTicket(id, score))
  }, [ticket])
  return { ticket, offer, save, rename }
}
