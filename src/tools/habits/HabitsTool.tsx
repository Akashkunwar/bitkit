import { useMemo, useState, type FormEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Dialog } from '../../components/Dialog'
import { KeepFile } from '../../components/KeepFile'
import { KeepNotice } from '../../components/KeepNotice'
import { NotSaved } from '../../components/NotSaved'
import { ToolLayout } from '../../components/ToolLayout'
import {
  doneThisWeek,
  HABITS_KEY,
  MOST_HABITS,
  MOST_NAME,
  readHabits,
  setDay,
  streak,
  tidyName,
  type Habit,
} from '../../lib/habits'
import { useI18n } from '../../lib/i18n'
import { moveBefore, neighbour, putBack } from '../../lib/savedList'
import { useUndo } from '../../lib/undo'
import { useMedia } from '../../lib/useMedia'
import { useSaved } from '../../lib/useSaved'
import { useToday } from '../../lib/useToday'
import { HabitMonth } from './HabitMonth'
import './habits.css'

const GOALS = [7, 6, 5, 4, 3, 2, 1]

export default function HabitsTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const today = useToday()
  const narrow = useMedia('(max-width: 720px)')
  const saved = useSaved(HABITS_KEY, readHabits)
  const { value: habits, change, ready } = saved
  const [name, setName] = useState('')
  const [goal, setGoal] = useState(7)
  const [editing, setEditing] = useState<string | null>(null)
  /** Months that were opened or closed by hand. Otherwise they are open where there is room. */
  const [months, setMonths] = useState<Record<string, boolean>>({})

  const goalWords = (days: number) =>
    days === 7
      ? L('Every day', 'हर दिन')
      : days === 1
        ? L('Once a week', 'हफ़्ते में एक दिन')
        : L(`${days} days a week`, `हफ़्ते में ${days} दिन`)

  const add = (event: FormEvent) => {
    event.preventDefault()
    const tidy = tidyName(name)
    if (!tidy) return
    const habit: Habit = { id: crypto.randomUUID(), name: tidy, goal, days: [], created: Date.now() }
    change((list) => [...list, habit])
    setName('')
  }

  const edit = (id: string, make: (habit: Habit) => Habit) =>
    change((list) => list.map((habit) => (habit.id === id ? make(habit) : habit)))

  const remove = (habit: Habit) => {
    const before = habits
    setEditing(null)
    change((list) => list.filter((item) => item.id !== habit.id))
    push({
      label: L(`Deleted “${habit.name}”`, `“${habit.name}” हटाया गया`),
      undo: () => change((list) => putBack(list, before, new Set([habit.id]))),
    })
  }

  const open = habits.find((habit) => habit.id === editing)
  const done = habits.filter((habit) => habit.days.includes(today)).length
  const goals = GOALS.map((days) => (
    <option key={days} value={days}>
      {goalWords(days)}
    </option>
  ))

  return (
    <ToolLayout
      title="Habit tracker"
      lede={L(
        'Tick each day you did it and watch the streak grow. Your habits stay in this browser.',
        'जिस दिन किया, उस दिन निशान लगाएँ और सिलसिला बढ़ता देखें। आपकी आदतें इसी ब्राउज़र में रहती हैं।',
      )}
    >
      <NotSaved
        failed={saved.failed}
        text={habits.map((habit) => `${habit.name}: ${habit.days.join(', ')}`).join('\n')}
        onRetry={saved.retry}
      />
      <form className="panel habit-add" onSubmit={add}>
        <label className="field">
          <span>{L('New habit', 'नई आदत')}</span>
          <input
            className="text-input"
            dir="auto"
            value={name}
            maxLength={MOST_NAME}
            enterKeyHint="done"
            autoComplete="off"
            placeholder={L('Walk for 30 minutes', '30 मिनट टहलना')}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{L('How often', 'कितनी बार')}</span>
          <select className="text-input" value={goal} onChange={(event) => setGoal(Number(event.target.value))}>
            {goals}
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={!name.trim() || habits.length >= MOST_HABITS}>
          {L('Add', 'जोड़ें')}
        </button>
      </form>
      {habits.length ? (
        <p className="habit-today" role="status">
          {done === habits.length
            ? L('All done for today.', 'आज का सब हो गया।')
            : L(`${done} of ${habits.length} done today`, `आज ${habits.length} में से ${done} हुए`)}
        </p>
      ) : ready ? (
        <p className="muted">
          {L('Add a habit to start. One or two is plenty.', 'शुरू करने के लिए एक आदत जोड़ें। एक या दो काफ़ी हैं।')}
        </p>
      ) : null}
      <ul className="habit-list">
        {habits.map((habit) => (
          <HabitCard
            key={habit.id}
            habit={habit}
            today={today}
            goalWords={goalWords(habit.goal)}
            open={months[habit.id] ?? !narrow}
            onOpen={(isOpen) => setMonths((all) => ({ ...all, [habit.id]: isOpen }))}
            onDay={(day, on) => edit(habit.id, (now) => setDay(now, day, on))}
            onEdit={() => setEditing(habit.id)}
          />
        ))}
      </ul>
      <section className="panel" aria-label={L('Backup', 'बैकअप')}>
        <KeepFile prefKey={HABITS_KEY} name="habits" saved={saved} read={readHabits} />
      </section>
      <KeepNotice saved={saved.wrote} />
      {open ? (
        <EditHabit
          key={open.id}
          habit={open}
          goals={goals}
          onSave={(patch) => {
            setEditing(null)
            edit(open.id, (now) => ({ ...now, ...patch }))
          }}
          onDelete={() => remove(open)}
          onClose={() => setEditing(null)}
        >
          {([-1, 1] as const).map((by) => {
            const before = neighbour(habits, open.id, by)
            return (
              <button
                key={by}
                type="button"
                className="btn"
                disabled={before === undefined}
                onClick={() => change((list) => moveBefore(list, open.id, before ?? null))}
              >
                {by < 0 ? L('Move up', 'ऊपर') : L('Move down', 'नीचे')}
              </button>
            )
          })}
        </EditHabit>
      ) : null}
    </ToolLayout>
  )
}

type CardProps = {
  habit: Habit
  today: string
  goalWords: string
  open: boolean
  onOpen: (open: boolean) => void
  onDay: (day: string, done: boolean) => void
  onEdit: () => void
}

function HabitCard({ habit, today, goalWords, open, onOpen, onDay, onEdit }: CardProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const run = useMemo(() => streak(habit, today), [habit, today])
  const doneToday = habit.days.includes(today)
  const length = (count: number) =>
    run.unit === 'day'
      ? L(`${count} ${count === 1 ? 'day' : 'days'}`, `${count} दिन`)
      : L(`${count} ${count === 1 ? 'week' : 'weeks'}`, `${count} हफ़्ते`)
  const monthId = `habit-month-${habit.id}`

  return (
    <li className="panel habit">
      <div className="habit-head">
        <button
          type="button"
          className="habit-check"
          aria-pressed={doneToday}
          aria-label={L(`${habit.name}, done today`, `${habit.name}, आज किया`)}
          onClick={() => onDay(today, !doneToday)}
        >
          <Check size={24} aria-hidden="true" />
        </button>
        <div className="habit-name">
          <h2 dir="auto">{habit.name}</h2>
          <p className="hint">
            {goalWords}
            {habit.goal < 7
              ? L(`, ${doneThisWeek(habit, today)} this week`, `, इस हफ़्ते ${doneThisWeek(habit, today)}`)
              : null}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          aria-label={L(`Change ${habit.name}`, `${habit.name} बदलें`)}
          onClick={onEdit}
        >
          {L('Change', 'बदलें')}
        </button>
      </div>
      <dl className="habit-numbers">
        <div>
          <dt>{L('Streak now', 'अभी का सिलसिला')}</dt>
          <dd>{length(run.current)}</dd>
        </div>
        <div>
          <dt>{L('Longest', 'सबसे लंबा')}</dt>
          <dd>{length(run.best)}</dd>
        </div>
        <div>
          <dt>{L('In all', 'कुल')}</dt>
          <dd>{L(`${habit.days.length} ${habit.days.length === 1 ? 'day' : 'days'}`, `${habit.days.length} दिन`)}</dd>
        </div>
      </dl>
      <button
        type="button"
        className="habit-toggle"
        aria-expanded={open}
        aria-controls={monthId}
        aria-label={
          open
            ? L(`Hide the month of ${habit.name}`, `${habit.name} का महीना छिपाएँ`)
            : L(`Show the month of ${habit.name}`, `${habit.name} का महीना दिखाएँ`)
        }
        onClick={() => onOpen(!open)}
      >
        {open ? L('Hide the month', 'महीना छिपाएँ') : L('Show the month', 'महीना दिखाएँ')}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div id={monthId} hidden={!open}>
        {open ? <HabitMonth habit={habit} today={today} onDay={onDay} /> : null}
      </div>
    </li>
  )
}

type EditProps = {
  habit: Habit
  goals: React.ReactNode
  children: React.ReactNode
  onSave: (patch: Pick<Habit, 'name' | 'goal'>) => void
  onDelete: () => void
  onClose: () => void
}

function EditHabit({ habit, goals, children, onSave, onDelete, onClose }: EditProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [name, setName] = useState(habit.name)
  const [goal, setGoal] = useState(habit.goal)
  return (
    <Dialog title={L('Change this habit', 'यह आदत बदलें')} onClose={onClose}>
      <form
        className="habit-edit"
        onSubmit={(event) => {
          event.preventDefault()
          onSave({ name: tidyName(name) || habit.name, goal })
        }}
      >
        <label className="field">
          <span>{L('Name', 'नाम')}</span>
          <input
            className="text-input"
            dir="auto"
            data-autofocus
            value={name}
            maxLength={MOST_NAME}
            enterKeyHint="done"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{L('How often', 'कितनी बार')}</span>
          <select className="text-input" value={goal} onChange={(event) => setGoal(Number(event.target.value))}>
            {goals}
          </select>
        </label>
        <div className="row">{children}</div>
        <div className="dialog-actions">
          <button type="submit" className="btn btn-primary">
            {L('Save', 'सेव करें')}
          </button>
          <button type="button" className="btn" onClick={onDelete}>
            {L('Delete this habit', 'यह आदत हटाएँ')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
