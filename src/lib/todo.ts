import { parseDate, toInput } from './dates'

/** The to-do list: what an item is, reading a saved or pasted list, and the filters. */

export type Todo = {
  id: string
  text: string
  done: boolean
  /** YYYY-MM-DD, or empty for none. */
  due: string
  added: number
  /** When it last changed. A backup that is merged uses the newer version. */
  at: number
}

export const TODO_KEY = 'todo-list'
export const MOST_TODOS = 2000
export const MOST_LETTERS = 500

export type TodoFilter = 'open' | 'today' | 'done' | 'all'
export type TodoOrder = 'mine' | 'due'

const time = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, MOST_LETTERS)

/** Makes a list out of whatever was stored, leaving out what is not a to-do. */
export function readTodos(stored: unknown): Todo[] {
  if (!Array.isArray(stored)) return []
  const seen = new Set<string>()
  return stored.flatMap((entry: Partial<Todo> | null) => {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || typeof entry.text !== 'string') return []
    const text = tidy(entry.text)
    if (!entry.id || !text || seen.has(entry.id)) return []
    seen.add(entry.id)
    const due = typeof entry.due === 'string' && parseDate(entry.due) ? toInput(parseDate(entry.due)!) : ''
    return [{ id: entry.id, text, done: entry.done === true, due, added: time(entry.added), at: time(entry.at) }]
  })
}

/** One to-do for each line. Bullets, numbers and "- [x]" from a pasted list are not part of the words. */
export function todosFromText(text: string, due: string, now: number): Todo[] {
  return text.split(/\r\n|[\r\n]/).flatMap((line) => {
    const mark = /^\s*(?:(?:[-*+•◦▪–]|\d{1,3}[.)])\s+)?(?:\[([ xX])\]\s+|([☐☑✓✔])\s*)?/.exec(line)!
    const words = tidy(line.slice(mark[0].length))
    if (!words) return []
    const done = /x/i.test(mark[1] ?? '') || /[☑✓✔]/.test(mark[2] ?? '')
    return [{ id: crypto.randomUUID(), text: words, done, due, added: now, at: now }]
  })
}

export const isLate = (todo: Todo, today: string): boolean => !todo.done && todo.due !== '' && todo.due < today

export function inFilter(todo: Todo, filter: TodoFilter, today: string): boolean {
  if (filter === 'all') return true
  if (filter === 'done') return todo.done
  if (filter === 'today') return !todo.done && todo.due !== '' && todo.due <= today
  return !todo.done
}

export function countTodos(list: readonly Todo[], today: string): Record<TodoFilter, number> {
  const count = (filter: TodoFilter) => list.filter((todo) => inFilter(todo, filter, today)).length
  return { open: count('open'), today: count('today'), done: count('done'), all: list.length }
}

/**
 * What to show. Finished ones go to the end; by date, those without one come
 * after those with one. The ones in `stay` keep their place although they no
 * longer fit, so that a wrong tap can be taken back.
 */
export function showTodos(
  list: readonly Todo[],
  filter: TodoFilter,
  order: TodoOrder,
  today: string,
  stay: ReadonlySet<string> = new Set(),
): Todo[] {
  const shown = list.filter((todo) => stay.has(todo.id) || inFilter(todo, filter, today))
  const dated = (a: Todo, b: Todo) => (a.due || '9999').localeCompare(b.due || '9999')
  const last = (todo: Todo) => Number(todo.done && !stay.has(todo.id))
  return shown.sort((a, b) => last(a) - last(b) || (order === 'due' ? dated(a, b) : 0))
}

export function changeTodo(list: readonly Todo[], id: string, change: Partial<Todo>, now: number): Todo[] {
  return list.map((todo) => {
    if (todo.id !== id) return todo
    const text = change.text === undefined ? todo.text : tidy(change.text) || todo.text
    return { ...todo, ...change, text, at: now }
  })
}

/** Days from today, or null without a date. Negative when it is late. */
export function daysUntil(due: string, today: string): number | null {
  const [to, from] = [parseDate(due), parseDate(today)]
  return to && from ? Math.round((to.getTime() - from.getTime()) / 86_400_000) : null
}

/** As a checklist that Local notes and most other apps understand. */
export function todosToText(list: readonly Todo[], dueWords: (due: string) => string): string {
  return list
    .map((todo) => `- [${todo.done ? 'x' : ' '}] ${todo.text}${todo.due ? ` (${dueWords(todo.due)})` : ''}`)
    .join('\n')
}
