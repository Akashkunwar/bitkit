import { moveBefore } from './savedList'

/** Boards with columns of cards. Every change gives a new board, so undo can keep the old one. */

export type Card = { id: string; text: string }
export type Column = { id: string; name: string; cards: Card[] }
export type Board = { id: string; name: string; updatedAt: number; columns: Column[] }

export const KANBAN_KEY = 'kanban-boards'
export const MOST_BOARDS = 40
export const MOST_COLUMNS = 20
export const MOST_CARDS = 1000
export const MOST_CARD_LETTERS = 2000
export const MOST_NAME = 60

export const tidyName = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, MOST_NAME)
/** The lines of a card stay as they were typed. */
export const tidyCard = (text: string): string =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MOST_CARD_LETTERS)

type Raw = Record<string, unknown>
const objects = (value: unknown): Raw[] =>
  Array.isArray(value) ? value.filter((entry) => entry && typeof entry === 'object') : []
const words = (value: unknown): string => (typeof value === 'string' ? value : '')

export function readBoards(stored: unknown): Board[] {
  /** Ids are used to find a card, so the second one with the same id gets a new one. */
  const seen = new Set<string>()
  const ownId = (value: unknown): string => {
    const id = words(value) && !seen.has(words(value)) ? words(value) : crypto.randomUUID()
    seen.add(id)
    return id
  }
  return objects(stored).flatMap((entry) => {
    if (!words(entry.id) || seen.has(words(entry.id)) || !Array.isArray(entry.columns)) return []
    const id = ownId(entry.id)
    const columns = objects(entry.columns).map((column) => ({
      id: ownId(column.id),
      name: tidyName(words(column.name)) || '-',
      cards: objects(column.cards).flatMap((card) => {
        const text = tidyCard(words(card.text))
        return text ? [{ id: ownId(card.id), text }] : []
      }),
    }))
    const updatedAt = typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0
    return [{ id, name: tidyName(words(entry.name)) || '-', updatedAt, columns }]
  })
}

export function newBoard(name: string, columns: readonly string[]): Board {
  return {
    id: crypto.randomUUID(),
    name: tidyName(name),
    updatedAt: Date.now(),
    columns: columns.map((column) => ({ id: crypto.randomUUID(), name: column, cards: [] })),
  }
}

export const cardCount = (board: Board): number => board.columns.reduce((sum, column) => sum + column.cards.length, 0)

const inColumn = (board: Board, id: string, change: (column: Column) => Column): Board => ({
  ...board,
  columns: board.columns.map((column) => (column.id === id ? change(column) : column)),
})

export const addCard = (board: Board, columnId: string, card: Card): Board =>
  inColumn(board, columnId, (column) => ({ ...column, cards: [...column.cards, card] }))

export const editCard = (board: Board, cardId: string, text: string): Board => ({
  ...board,
  columns: board.columns.map((column) => ({
    ...column,
    cards: column.cards.map((card) => (card.id === cardId ? { ...card, text } : card)),
  })),
})

export const removeCard = (board: Board, cardId: string): Board => ({
  ...board,
  columns: board.columns.map((column) => ({ ...column, cards: column.cards.filter((card) => card.id !== cardId) })),
})

export function findCard(board: Board, cardId: string): { card: Card; column: Column; at: number } | null {
  for (const column of board.columns) {
    const at = column.cards.findIndex((card) => card.id === cardId)
    if (at >= 0) return { card: column.cards[at], column, at }
  }
  return null
}

/** Puts a card in a column, before another card or at the end. Nothing changes when the column is gone. */
export function moveCard(board: Board, cardId: string, columnId: string, before: string | null): Board {
  const found = findCard(board, cardId)
  if (!found || !board.columns.some((column) => column.id === columnId)) return board
  if (found.column.id === columnId) {
    return inColumn(board, columnId, (column) => ({ ...column, cards: moveBefore(column.cards, cardId, before) }))
  }
  return inColumn(removeCard(board, cardId), columnId, (column) => ({
    ...column,
    cards: moveBefore([...column.cards, found.card], cardId, before),
  }))
}

/** Undo for a deleted card: its old column and place, or the first column when that one is gone. */
export function returnCard(board: Board, card: Card, columnId: string, before: string | null): Board {
  if (findCard(board, card.id) || !board.columns.length) return board
  const column = board.columns.some((entry) => entry.id === columnId) ? columnId : board.columns[0].id
  return moveCard(addCard(board, column, card), card.id, column, before)
}

export const addColumn = (board: Board, column: Column): Board => ({ ...board, columns: [...board.columns, column] })

export const renameColumn = (board: Board, id: string, name: string): Board =>
  inColumn(board, id, (column) => ({ ...column, name: tidyName(name) || column.name }))

export const removeColumn = (board: Board, id: string): Board => ({
  ...board,
  columns: board.columns.filter((column) => column.id !== id),
})

export const moveColumn = (board: Board, id: string, before: string | null): Board => ({
  ...board,
  columns: moveBefore(board.columns, id, before),
})
