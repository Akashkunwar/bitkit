import { useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { GripVertical, Trash2 } from 'lucide-react'
import { DateField } from '../../components/DateField'
import { DragGhost } from '../../components/DragGhost'
import { KeepFile } from '../../components/KeepFile'
import { KeepNotice } from '../../components/KeepNotice'
import { NotSaved } from '../../components/NotSaved'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import type { HandoffPayload } from '../../lib/handoff'
import { useI18n } from '../../lib/i18n'
import { showDate } from '../../lib/numberStyle'
import { parseDate } from '../../lib/dates'
import { oneOf, useToolSettings } from '../../lib/prefs'
import { moveBefore, neighbour, putBack } from '../../lib/savedList'
import {
  changeTodo,
  countTodos,
  daysUntil,
  isLate,
  MOST_LETTERS,
  MOST_TODOS,
  readTodos,
  showTodos,
  TODO_KEY,
  todosFromText,
  todosToText,
  type Todo,
  type TodoFilter,
  type TodoOrder,
} from '../../lib/todo'
import { useUndo } from '../../lib/undo'
import { useCardDrag } from '../../lib/useCardDrag'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useSaved } from '../../lib/useSaved'
import { useToday } from '../../lib/useToday'
import './todo.css'

/** Text sent from another tool can be handed over again when this page reopens. It is one list, not two. */
const taken = new WeakSet<HandoffPayload>()

export default function TodoTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const today = useToday()
  const saved = useSaved(TODO_KEY, readTodos)
  const { value: list, change, ready } = saved
  const { settings, update } = useToolSettings<{ filter: TodoFilter; order: TodoOrder }>(
    'todo',
    { filter: 'open', order: 'mine' },
    { filter: oneOf<TodoFilter>({ open: 1, today: 1, done: 1, all: 1 }), order: oneOf<TodoOrder>({ mine: 1, due: 1 }) },
  )
  const { filter, order } = settings
  const { copied, copy } = useCopied(1600)
  const [text, setText] = useState('')
  const [due, setDue] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  /** Ticked or unticked just now. They stay where they are until another list is chosen. */
  const [stay, setStay] = useState<ReadonlySet<string>>(new Set())
  const field = useRef<HTMLInputElement>(null)
  const rows = useRef<HTMLUListElement>(null)

  const counts = useMemo(() => countTodos(list, today), [list, today])
  const shown = useMemo(() => showTodos(list, filter, order, today, stay), [list, filter, order, today, stay])

  const add = (words: string) => {
    // In the list for today a new one without a date would vanish at once.
    const made = todosFromText(words, due || (filter === 'today' ? today : ''), Date.now())
    if (!made.length) return
    if (list.length + made.length > MOST_TODOS) {
      setSaid(L(`The list is full. It holds ${MOST_TODOS}.`, `सूची भर गई है। इसमें ${MOST_TODOS} काम आते हैं।`))
      return
    }
    change((now) => [...now, ...made])
    setText('')
    setDue('')
    setSaid(made.length > 1 ? L(`Added ${made.length}.`, `${made.length} जोड़े।`) : null)
    if (filter === 'done') choose('open')
  }
  useHandoff((payload) => {
    if (!payload.text || taken.has(payload)) return
    taken.add(payload)
    add(payload.text)
  })

  const choose = (next: TodoFilter) => {
    setStay(new Set())
    setEditing(null)
    update({ filter: next })
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    add(text)
    field.current?.focus()
  }
  /** A list pasted from a message or a note becomes one to-do for each line. */
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text')
    if (!/\S[ \t]*[\r\n]+\s*\S/.test(pasted)) return
    event.preventDefault()
    const box = event.currentTarget
    add(text.slice(0, box.selectionStart ?? text.length) + pasted + text.slice(box.selectionEnd ?? text.length))
  }

  const edit = (id: string, patch: Partial<Todo>) => {
    const now = Date.now()
    change((items) => changeTodo(items, id, patch, now))
  }

  const tick = (todo: Todo) => {
    setStay((ids) => new Set(ids).add(todo.id))
    setSaid(null)
    edit(todo.id, { done: !todo.done })
  }

  const remove = (gone: readonly Todo[], label: string) => {
    setSaid(null)
    const before = list
    const ids = new Set(gone.map((todo) => todo.id))
    change((now) => now.filter((todo) => !ids.has(todo.id)))
    setEditing(null)
    push({ label, undo: () => change((now) => putBack(now, before, ids)) })
  }

  const removeOne = (todo: Todo) => {
    const at = shown.findIndex((entry) => entry.id === todo.id)
    remove([todo], L(`Deleted “${todo.text}”`, `“${todo.text}” हटाया गया`))
    // Keeps a keyboard in the list instead of throwing it back to the top of the page.
    requestAnimationFrame(() => {
      const left = rows.current?.querySelectorAll<HTMLElement>('.todo-tick input')
      const next = left?.[Math.min(at, left.length - 1)] ?? field.current
      next?.focus()
    })
  }

  const { drag, grip } = useCardDrag((id, { before }) => change((now) => moveBefore(now, id, before)))
  /** Finished ones stay at the end, so a to-do can only pass others that are where it is. */
  const isLast = (todo: Todo) => todo.done && !stay.has(todo.id)
  const place = (todo: Todo, by: -1 | 1) =>
    neighbour(
      shown.filter((entry) => isLast(entry) === isLast(todo)),
      todo.id,
      by,
    )
  const step = (todo: Todo, by: -1 | 1) => {
    const before = place(todo, by)
    if (before === undefined) return
    change((now) => moveBefore(now, todo.id, before))
    const at = shown.findIndex((entry) => entry.id === todo.id) + by + 1
    setSaid(L(`${todo.text}, now ${at} of ${shown.length}.`, `${todo.text}, अब ${shown.length} में से ${at} पर।`))
  }
  const onGripKey = (event: KeyboardEvent, todo: Todo) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key] as -1 | 1 | undefined
    if (!by) return
    event.preventDefault()
    step(todo, by)
    const button = event.currentTarget as HTMLElement
    requestAnimationFrame(() => button.focus())
  }

  const date = (iso: string) => {
    const at = parseDate(iso)!
    const year = at.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
    return showDate(at, { weekday: 'short', day: 'numeric', month: 'short', year }, language)
  }
  const dueWords = (todo: Todo) => {
    const days = daysUntil(todo.due, today)!
    if (days === 0) return L('Today', 'आज')
    if (days === 1) return L('Tomorrow', 'कल')
    if (days > 0 || todo.done) return date(todo.due)
    return L(`${-days} ${days === -1 ? 'day' : 'days'} late`, `${-days} दिन की देर`)
  }
  const asText = todosToText(shown, (iso) => L(`due ${date(iso)}`, `${date(iso)} तक`))
  const dragged = drag ? list.find((todo) => todo.id === drag.id) : undefined
  const canMove = order === 'mine' && shown.length > 1

  return (
    <ToolLayout
      title="To-do list"
      lede={L(
        'Write down what has to be done, with a date if there is one. The list stays in this browser.',
        'जो करना है वह लिखें, तारीख़ हो तो वह भी। सूची इसी ब्राउज़र में रहती है।',
      )}
    >
      <NotSaved failed={saved.failed} text={todosToText(list, date)} onRetry={saved.retry} />
      <section className="panel todo">
        <form className="todo-add" onSubmit={onSubmit}>
          <label className="field todo-words">
            <span>{L('What has to be done?', 'क्या करना है?')}</span>
            <input
              ref={field}
              className="text-input"
              dir="auto"
              value={text}
              maxLength={MOST_LETTERS}
              enterKeyHint="done"
              autoComplete="off"
              placeholder={L('Pay the electricity bill', 'बिजली का बिल भरना')}
              onChange={(event) => setText(event.target.value)}
              onPaste={onPaste}
            />
          </label>
          <div className="field todo-due">
            <span id="todo-due">{L('Due (optional)', 'कब तक (ज़रूरी नहीं)')}</span>
            <DateField value={due} onChange={setDue} labelId="todo-due" />
          </div>
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
            {L('Add', 'जोड़ें')}
          </button>
        </form>
        {list.length ? (
          <div className="todo-views">
            <Segmented
              label={L('Show', 'दिखाएँ')}
              hideLabel
              value={filter}
              onChange={choose}
              options={[
                { value: 'open', label: `${L('To do', 'बाकी')} ${counts.open}` },
                { value: 'today', label: `${L('Today', 'आज')} ${counts.today}` },
                { value: 'done', label: `${L('Done', 'पूरे')} ${counts.done}` },
                { value: 'all', label: `${L('All', 'सब')} ${counts.all}` },
              ]}
            />
            <label className="todo-order">
              <span>{L('Order', 'क्रम')}</span>
              <select
                className="text-input"
                value={order}
                onChange={(event) => update({ order: event.target.value as TodoOrder })}
              >
                <option value="mine">{L('My own', 'मेरा अपना')}</option>
                <option value="due">{L('Due date', 'तारीख़ से')}</option>
              </select>
            </label>
          </div>
        ) : null}
        <StatusText tone="quiet">{said}</StatusText>
        <ul
          ref={rows}
          className="todo-list"
          data-drop-list="todos"
          aria-label={L('To-do list', 'काम की सूची')}
          hidden={!shown.length}
        >
          {shown.map((todo, index) => (
            <li
              key={todo.id}
              data-drop-item={todo.id}
              data-dragged={drag?.id === todo.id || undefined}
              data-drop-here={(drag?.over && drag.over.before === todo.id) || undefined}
              data-drop-end={(drag?.over && drag.over.before === null && index === shown.length - 1) || undefined}
            >
              {editing === todo.id ? (
                <EditTodo
                  todo={todo}
                  first={place(todo, -1) === undefined}
                  last={place(todo, 1) === undefined}
                  canMove={canMove}
                  onMove={(by) => step(todo, by)}
                  onSave={(patch) => {
                    edit(todo.id, patch)
                    setEditing(null)
                  }}
                  onClose={() => setEditing(null)}
                />
              ) : (
                <>
                  <label className="todo-tick">
                    <input type="checkbox" checked={todo.done} aria-label={todo.text} onChange={() => tick(todo)} />
                  </label>
                  <button
                    type="button"
                    className="todo-text"
                    data-done={todo.done || undefined}
                    title={L('Change', 'बदलें')}
                    onClick={() => setEditing(todo.id)}
                  >
                    <span dir="auto">{todo.text}</span>
                    {todo.due ? (
                      <span className="todo-date" data-late={isLate(todo, today) || undefined}>
                        <time dateTime={todo.due} title={date(todo.due)}>
                          {dueWords(todo)}
                        </time>
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="todo-delete"
                    aria-label={L(`Delete ${todo.text}`, `${todo.text} हटाएँ`)}
                    onClick={() => removeOne(todo)}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                  {canMove ? (
                    <button
                      type="button"
                      className="drag-grip"
                      aria-label={L(
                        `Move ${todo.text}. Use the up and down arrow keys.`,
                        `${todo.text} को खिसकाएँ। ऊपर और नीचे तीर की कुंजियाँ दबाएँ।`,
                      )}
                      onKeyDown={(event) => onGripKey(event, todo)}
                      {...grip(todo.id)}
                    >
                      <GripVertical size={18} aria-hidden="true" />
                    </button>
                  ) : null}
                </>
              )}
            </li>
          ))}
        </ul>
        {ready && !shown.length ? (
          <p className="muted">
            {!list.length
              ? L(
                  'Nothing to do yet. Paste a whole list, and every line becomes one to-do.',
                  'अभी कोई काम नहीं है। पूरी सूची पेस्ट करें, तो हर लाइन एक काम बन जाती है।',
                )
              : filter === 'today'
                ? L('Nothing is due today.', 'आज के लिए कुछ नहीं है।')
                : filter === 'done'
                  ? L('Nothing is done yet.', 'अभी कुछ पूरा नहीं हुआ है।')
                  : L('All done.', 'सब हो गया।')}
          </p>
        ) : null}
        {list.length ? (
          <div className="row">
            <button type="button" className="btn" disabled={!shown.length} onClick={() => void copy(asText)}>
              {copied ? L('Copied', 'कॉपी हो गया') : L('Copy this list', 'यह सूची कॉपी करें')}
            </button>
            {counts.done ? (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  remove(
                    list.filter((todo) => todo.done),
                    L(`Deleted ${counts.done} done`, `${counts.done} पूरे काम हटाए गए`),
                  )
                }
              >
                {L('Delete what is done', 'पूरे हुए हटाएँ')}
              </button>
            ) : null}
          </div>
        ) : null}
        {shown.length ? <SendTo from="todo" text={asText} /> : null}
      </section>
      <section className="panel" aria-label={L('Backup', 'बैकअप')}>
        <KeepFile prefKey={TODO_KEY} name="to-do" saved={saved} read={readTodos} />
      </section>
      <KeepNotice saved={saved.wrote} />
      <DragGhost drag={drag}>{dragged?.text}</DragGhost>
    </ToolLayout>
  )
}

type EditProps = {
  todo: Todo
  first: boolean
  last: boolean
  canMove: boolean
  onMove: (by: -1 | 1) => void
  onSave: (patch: Partial<Todo>) => void
  onClose: () => void
}

function EditTodo({ todo, first, last, canMove, onMove, onSave, onClose }: EditProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [text, setText] = useState(todo.text)
  const [due, setDue] = useState(todo.due)
  const dateId = `todo-date-${todo.id}`
  return (
    <form
      className="todo-edit"
      onSubmit={(event) => {
        event.preventDefault()
        onSave({ text, due })
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      <label className="field todo-words">
        <span>{L('To do', 'काम')}</span>
        <input
          className="text-input"
          dir="auto"
          autoFocus
          value={text}
          maxLength={MOST_LETTERS}
          enterKeyHint="done"
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="field">
        <span id={dateId}>{L('Due', 'कब तक')}</span>
        <DateField value={due} onChange={setDue} labelId={dateId} />
      </div>
      <div className="row">
        <button type="submit" className="btn btn-primary">
          {L('Save', 'सेव करें')}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          {L('Cancel', 'रद्द करें')}
        </button>
        {canMove ? (
          <>
            <button type="button" className="btn" disabled={first} onClick={() => onMove(-1)}>
              {L('Move up', 'ऊपर')}
            </button>
            <button type="button" className="btn" disabled={last} onClick={() => onMove(1)}>
              {L('Move down', 'नीचे')}
            </button>
          </>
        ) : null}
      </div>
    </form>
  )
}
