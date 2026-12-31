import { describe, expect, it } from 'vitest'
import { doneInMonth, doneThisWeek, readHabits, setDay, streak, type Habit } from '../lib/habits'
import {
  addCard,
  addColumn,
  cardCount,
  findCard,
  moveCard,
  moveColumn,
  newBoard,
  readBoards,
  removeCard,
  removeColumn,
  returnCard,
} from '../lib/kanban'
import { moveBefore, neighbour, putBack } from '../lib/savedList'
import { listFile, mergeLists, readListFile, undoMerge } from '../lib/savedListFile'
import {
  changeTodo,
  countTodos,
  daysUntil,
  readTodos,
  showTodos,
  todosFromText,
  todosToText,
  type Todo,
} from '../lib/todo'

const ids = (list: readonly { id: string }[]) => list.map((item) => item.id).join('')
const items = (letters: string) => [...letters].map((id) => ({ id }))

describe('lists of saved things', () => {
  it('moves an item before another or to the end', () => {
    expect(ids(moveBefore(items('abcd'), 'd', 'b'))).toBe('adbc')
    expect(ids(moveBefore(items('abcd'), 'a', null))).toBe('bcda')
    expect(ids(moveBefore(items('abcd'), 'a', 'a'))).toBe('abcd')
    expect(ids(moveBefore(items('abcd'), 'x', 'a'))).toBe('abcd')
  })

  it('knows what one step up or down means', () => {
    const list = items('abc')
    expect(neighbour(list, 'a', -1)).toBeUndefined()
    expect(neighbour(list, 'c', 1)).toBeUndefined()
    expect(ids(moveBefore(list, 'a', neighbour(list, 'a', 1)!))).toBe('bac')
    expect(ids(moveBefore(list, 'b', neighbour(list, 'b', 1)!))).toBe('acb')
    expect(ids(moveBefore(list, 'c', neighbour(list, 'c', -1)!))).toBe('acb')
  })

  it('puts deleted items back in their places, also after the list changed', () => {
    expect(ids(putBack(items('ad'), items('abcd'), new Set(['b', 'c'])))).toBe('abcd')
    expect(ids(putBack(items('xd'), items('abcd'), new Set(['a'])))).toBe('axd')
    expect(ids(putBack(items('abcd'), items('abcd'), new Set(['b'])))).toBe('abcd')
  })

  it('reads its own file and a full backup, and nothing else', () => {
    const file = listFile('habits', items('a'))
    expect(readListFile('habits', file)).toEqual([{ id: 'a' }])
    expect(readListFile('todo-list', file)).toBeNull()
    const full = JSON.stringify({ app: 'bitkit', version: 2, prefs: [null, { key: 'habits', value: [{ id: 'b' }] }] })
    expect(readListFile('habits', full)).toEqual([{ id: 'b' }])
    expect(readListFile('habits', '{oops')).toBeNull()
    expect(readListFile('habits', '[]')).toBeNull()
  })
})

const todo = (id: string, change: Partial<Todo> = {}): Todo => ({
  id,
  text: `Item ${id}`,
  done: false,
  due: '',
  added: 1,
  at: 1,
  ...change,
})

describe('the to-do list', () => {
  const today = '2026-12-31'

  it('makes one to-do for each pasted line and drops the list marks', () => {
    const made = todosFromText(
      '- [ ] milk\n* [x] eggs\r\n2) दूध लाना\n\n   \n☑ paid\n1984 is a book\n-5 degrees',
      today,
      7,
    )
    expect(made.map((item) => item.text)).toEqual(['milk', 'eggs', 'दूध लाना', 'paid', '1984 is a book', '-5 degrees'])
    expect(made.map((item) => item.done)).toEqual([false, true, false, true, false, false])
    expect(new Set(made.map((item) => item.id)).size).toBe(6)
    expect(made[0].due).toBe(today)
  })

  it('filters, counts and sorts by date', () => {
    const list = [
      todo('a'),
      todo('b', { due: '2027-01-02' }),
      todo('c', { due: '2026-12-30' }),
      todo('d', { due: today }),
      todo('e', { done: true, due: '2026-12-01' }),
    ]
    expect(countTodos(list, today)).toEqual({ open: 4, today: 2, done: 1, all: 5 })
    expect(ids(showTodos(list, 'today', 'due', today))).toBe('cd')
    expect(ids(showTodos(list, 'open', 'mine', today))).toBe('abcd')
    expect(ids(showTodos(list, 'all', 'due', today))).toBe('cdbae')
  })

  it('counts days to a date over a change of the clock', () => {
    expect(daysUntil('2026-04-01', '2026-03-28')).toBe(4)
    expect(daysUntil('2026-12-30', today)).toBe(-1)
    expect(daysUntil('', today)).toBeNull()
  })

  it('keeps the old words when an edit leaves none', () => {
    expect(changeTodo([todo('a')], 'a', { text: '   ' }, 5)[0]).toMatchObject({ text: 'Item a', at: 5 })
  })

  it('drops damaged entries from a stored list', () => {
    const list = readTodos([null, 3, { id: 'a' }, todo('b', { due: '2026-02-31' }), todo('b'), { id: 'c', text: 'x' }])
    expect(list.map(({ id, due, done }) => ({ id, due, done }))).toEqual([
      { id: 'b', due: '', done: false },
      { id: 'c', due: '', done: false },
    ])
    expect(readTodos({})).toEqual([])
  })

  it('writes a checklist', () => {
    expect(todosToText([todo('a', { due: today }), todo('b', { done: true })], (due) => `due ${due}`)).toBe(
      '- [ ] Item a (due 2026-12-31)\n- [x] Item b',
    )
  })

  it('joins two lists, the newer version of an item wins, and undo takes back only that', () => {
    const mine = [todo('a', { at: 5 }), todo('b', { at: 5 })]
    const theirs = [todo('a', { at: 9, done: true }), todo('b', { at: 2, text: 'old' }), todo('c')]
    const { list, counts } = mergeLists('todo-list', mine, theirs, readTodos)
    expect(counts).toEqual({ updated: 1, kept: 1, added: 1 })
    expect(list.map((item) => [item.id, item.done, item.text])).toEqual([
      ['a', true, 'Item a'],
      ['b', false, 'Item b'],
      ['c', false, 'Item c'],
    ])
    const since = [...list.map((item) => (item.id === 'c' ? { ...item, done: true } : item)), todo('d')]
    expect(undoMerge(since, mine, list).map((item) => [item.id, item.done])).toEqual([
      ['a', false],
      ['b', false],
      ['c', true],
      ['d', false],
    ])
  })
})

describe('habits', () => {
  const habit = (days: string[], goal = 7): Habit => ({ id: 'h', name: 'Walk', goal, days, created: 0 })

  it('counts a daily streak that today has not broken yet', () => {
    const days = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-29', '2026-12-30']
    expect(streak(habit(days), '2026-12-31')).toEqual({ unit: 'day', current: 2, best: 3 })
    expect(streak(habit([...days, '2026-12-31']), '2026-12-31').current).toBe(3)
    expect(streak(habit(days), '2027-01-01').current).toBe(0)
    expect(streak(habit([]), '2026-12-31')).toEqual({ unit: 'day', current: 0, best: 0 })
  })

  it('goes over the end of a month, a leap day and a change of the clock', () => {
    expect(streak(habit(['2028-02-28', '2028-02-29', '2028-03-01']), '2028-03-01').current).toBe(3)
    const spring = ['2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30']
    expect(streak(habit(spring), '2026-03-30').current).toBe(4)
  })

  it('counts weeks that reached a smaller goal', () => {
    // Weeks from Sunday: 6 to 12, 13 to 19, 20 to 26 and 27 December.
    const days = ['2026-12-07', '2026-12-09', '2026-12-14', '2026-12-19', '2026-12-20', '2026-12-26', '2026-12-28']
    expect(streak(habit(days, 2), '2026-12-31')).toEqual({ unit: 'week', current: 3, best: 3 })
    expect(streak(habit([...days, '2026-12-30'], 2), '2026-12-31').current).toBe(4)
    expect(streak(habit(days, 3), '2026-12-31')).toEqual({ unit: 'week', current: 0, best: 0 })
    expect(doneThisWeek(habit(days, 2), '2026-12-31')).toBe(1)
    expect(doneInMonth(habit(days), '2026-12')).toBe(7)
  })

  it('ticks and unticks a day, in order', () => {
    const ticked = setDay(habit(['2026-12-30']), '2026-12-29', true)
    expect(ticked.days).toEqual(['2026-12-29', '2026-12-30'])
    expect(setDay(ticked, '2026-12-29', true).days).toHaveLength(2)
    expect(setDay(ticked, '2026-12-30', false).days).toEqual(['2026-12-29'])
  })

  it('reads damaged data and adds up the days from two devices', () => {
    const [read] = readHabits([
      { id: 'h', name: ' Walk ', goal: 9, days: ['2026-02-30', 'x', '2026-01-02', '2026-01-02'] },
    ])
    expect(read).toEqual({ id: 'h', name: 'Walk', goal: 7, days: ['2026-01-02'], created: 0 })
    const { list } = mergeLists('habits', [read], [{ ...read, name: 'Run', days: ['2026-01-01'] }], readHabits)
    expect(list).toEqual([{ ...read, days: ['2026-01-01', '2026-01-02'] }])
  })
})

describe('a kanban board', () => {
  const board = () => {
    const empty = newBoard('Work', ['To do', 'Doing', 'Done'])
    const first = empty.columns[0].id
    return ['a', 'b', 'c'].reduce((now, id) => addCard(now, first, { id, text: id }), empty)
  }
  const shape = (value: ReturnType<typeof board>) => value.columns.map((column) => ids(column.cards)).join('|')

  it('moves cards inside a column and to another one', () => {
    const start = board()
    const [todoColumn, doing] = start.columns
    expect(shape(moveCard(start, 'c', todoColumn.id, 'a'))).toBe('cab||')
    const moved = moveCard(start, 'b', doing.id, null)
    expect(shape(moved)).toBe('ac|b|')
    expect(shape(moveCard(moved, 'a', doing.id, 'b'))).toBe('c|ab|')
    expect(moveCard(start, 'a', 'gone', null)).toBe(start)
  })

  it('brings a deleted card back to its place, even when its column is gone', () => {
    const start = board()
    const { card, column } = findCard(start, 'b')!
    const without = removeCard(start, 'b')
    expect(shape(returnCard(without, card, column.id, 'c'))).toBe('abc||')
    const fewer = removeColumn(without, column.id)
    expect(shape(returnCard(fewer, card, column.id, 'c'))).toBe('b|')
    expect(cardCount(fewer)).toBe(0)
  })

  it('moves and adds columns', () => {
    const start = board()
    const [first, , last] = start.columns
    expect(moveColumn(start, last.id, first.id).columns.map((column) => column.name)).toEqual([
      'Done',
      'To do',
      'Doing',
    ])
    expect(addColumn(start, { id: 'n', name: 'Later', cards: [] }).columns).toHaveLength(4)
  })

  it('reads damaged data, and gives a repeated card an id of its own', () => {
    const boards = readBoards([
      null,
      { id: 'x' },
      {
        id: 'b',
        name: '',
        columns: [{ name: 'One', cards: [{ id: 'c', text: 'hi\r\nthere' }, { id: 'c', text: 'two' }, {}] }],
      },
      { id: 'b', name: 'again', columns: [] },
    ])
    expect(boards).toHaveLength(1)
    const cards = boards[0].columns[0].cards
    expect(cards.map((card) => card.text)).toEqual(['hi\nthere', 'two'])
    expect(cards[0].id).toBe('c')
    expect(cards[1].id).not.toBe('c')
  })
})
