import { useState } from 'react'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { KeepNotice } from '../../components/KeepNotice'
import { NotSaved } from '../../components/NotSaved'
import { MOST_TASKS, TASK_LENGTH, type FocusTask } from '../../lib/focusLog'
import { useI18n } from '../../lib/i18n'
import { putBack } from '../../lib/savedList'
import { useUndo } from '../../lib/undo'
import type { Saved } from '../../lib/useSaved'

type Props = {
  saved: Saved<FocusTask[]>
  /** The task that finished rounds count for. */
  active: string | null
  onPick: (id: string | null) => void
}

export function FocusTasks({ saved, active, onPick }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const [text, setText] = useState('')
  const [estimate, setEstimate] = useState(1)
  const tasks = saved.value
  const full = tasks.length >= MOST_TASKS

  const add = () => {
    const words = text.trim()
    if (!words || full) return
    const task: FocusTask = { id: crypto.randomUUID(), text: words, estimate, rounds: 0, done: false }
    saved.change((list) => [...list, task])
    if (!tasks.some(({ id, done }) => id === active && !done)) onPick(task.id)
    setText('')
    setEstimate(1)
  }

  const change = (id: string, edit: Partial<FocusTask>) =>
    saved.change((list) => list.map((task) => (task.id === id ? { ...task, ...edit } : task)))

  const finish = (task: FocusTask, done: boolean) => {
    change(task.id, { done })
    // The next round is for whatever is still to do.
    if (done && task.id === active) onPick(tasks.find((other) => !other.done && other.id !== task.id)?.id ?? null)
  }

  const remove = (gone: FocusTask[], label: string) => {
    const ids = new Set(gone.map(({ id }) => id))
    saved.change((list) => list.filter(({ id }) => !ids.has(id)))
    if (active && ids.has(active)) onPick(null)
    push({ label, undo: () => saved.change((list) => putBack(list, tasks, ids)) })
  }

  const finished = tasks.filter(({ done }) => done)
  return (
    <section className="panel focus-tasks" aria-labelledby="focus-tasks">
      <h2 id="focus-tasks">{L('Tasks', 'काम')}</h2>
      <form
        className="focus-new"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <label className="field">
          <span>{L('What will you work on?', 'किस पर काम करेंगे?')}</span>
          <input
            className="text-input"
            value={text}
            maxLength={TASK_LENGTH}
            placeholder={L('Chapter 4', 'अध्याय 4')}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="field" role="group" aria-labelledby="focus-estimate">
          <span id="focus-estimate">{L('Rounds', 'राउंड')}</span>
          <div className="focus-stepper">
            <button
              type="button"
              className="icon-btn"
              aria-label={L('One round less', 'एक राउंड कम')}
              disabled={estimate <= 1}
              onClick={() => setEstimate(estimate - 1)}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <output>{estimate}</output>
            <button
              type="button"
              className="icon-btn"
              aria-label={L('One round more', 'एक राउंड ज़्यादा')}
              disabled={estimate >= 99}
              onClick={() => setEstimate(estimate + 1)}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        <button type="submit" className="btn btn-primary" disabled={!text.trim() || full}>
          {L('Add', 'जोड़ें')}
        </button>
      </form>
      {full ? (
        <p className="hint">
          {L(
            `The list is full at ${MOST_TASKS}. Remove finished tasks.`,
            `सूची ${MOST_TASKS} पर भर गई है। पूरे हुए काम हटाएँ।`,
          )}
        </p>
      ) : null}

      {tasks.length ? (
        <>
          <ul className="focus-list">
            {tasks.map((task) => (
              <li key={task.id} data-active={task.id === active} data-done={task.done}>
                <input
                  type="checkbox"
                  checked={task.done}
                  aria-label={L(`${task.text}: done`, `${task.text}: पूरा`)}
                  onChange={(event) => finish(task, event.target.checked)}
                />
                <button
                  type="button"
                  className="focus-pick"
                  aria-pressed={task.id === active}
                  disabled={task.done}
                  onClick={() => onPick(task.id === active ? null : task.id)}
                >
                  <span dir="auto">{task.text}</span>
                  <small>
                    {L(
                      `${task.rounds} of ${task.estimate} ${task.estimate === 1 ? 'round' : 'rounds'}`,
                      `${task.estimate} में से ${task.rounds} राउंड`,
                    )}
                    {task.id === active ? L(' · working on this', ' · अभी इसी पर') : ''}
                  </small>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={L(`Remove ${task.text}`, `${task.text} हटाएँ`)}
                  onClick={() => remove([task], L('Task removed', 'काम हटाया गया'))}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">
            {L('Press a task to count the finished rounds for it.', 'जिस काम पर पूरे हुए राउंड गिनने हैं, उसे दबाएँ।')}
          </p>
          {finished.length ? (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => remove(finished, L('Finished tasks removed', 'पूरे हुए काम हटाए गए'))}
            >
              {L('Remove finished tasks', 'पूरे हुए काम हटाएँ')}
            </button>
          ) : null}
        </>
      ) : null}
      <NotSaved
        failed={saved.failed}
        text={tasks
          .map((task) => `${task.done ? '[x]' : '[ ]'} ${task.text} (${task.rounds}/${task.estimate})`)
          .join('\n')}
        onRetry={saved.retry}
      />
      <KeepNotice saved={saved.wrote} />
    </section>
  )
}
