import { useEffect, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useI18n } from '../../lib/i18n'
import { enterInTask, findTasks, toggleTask } from '../../lib/noteText'
import { typeInto } from './typeInto'

type Props = {
  value: string
  onChange: (value: string) => void
  /** Handed out so that a button outside can work on the chosen lines. */
  area: React.RefObject<HTMLTextAreaElement | null>
}

/** Longer texts are not drawn a second time, so a box as tall as the text and its checkboxes are left out. */
const MOST_DRAWN = 200_000
/** Every letter typed lays all of them out again, and with thousands of them typing starts to lag. */
const MOST_BOXES = 1500

/**
 * The text of a note, with a real checkbox over every "- [ ]".
 *
 * A text box cannot hold checkboxes. So the same words are laid out again,
 * unseen, exactly on top of it, and the checkboxes sit in that copy. Typing,
 * selecting and dictation still happen in an ordinary text box.
 */
export function NoteBody({ value, onChange, area }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const drawn = value.length <= MOST_DRAWN
  const found = useMemo(() => (drawn ? findTasks(value) : []), [drawn, value])
  const tasks = found.slice(0, MOST_BOXES)

  const change = useRef(onChange)
  change.current = onChange

  const enter = (box: HTMLTextAreaElement): boolean => {
    const next = enterInTask(box.value, box.selectionStart, box.selectionEnd)
    if (next) typeInto(box, next, change.current)
    return !!next
  }
  const onEnter = useRef(enter)
  onEnter.current = enter

  // Phone keyboards say what they are about to do here and not in a key press.
  useEffect(() => {
    const box = area.current
    if (!box) return undefined
    const listen = (event: InputEvent) => {
      if (event.inputType === 'insertLineBreak' && !event.isComposing && event.cancelable && onEnter.current(box))
        event.preventDefault()
    }
    box.addEventListener('beforeinput', listen)
    return () => box.removeEventListener('beforeinput', listen)
  }, [area])

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return
    if (!event.nativeEvent.isComposing && enter(event.currentTarget)) event.preventDefault()
  }

  const copy: ReactNode[] = []
  let from = 0
  tasks.forEach((task, index) => {
    // The line through a ticked item starts at its first letter.
    const words = task.end - value.slice(task.after, task.end).trimStart().length
    copy.push(value.slice(from, task.box))
    copy.push(
      <span key={index} className="note-tick">
        {value.slice(task.box, task.after)}
        <input
          type="checkbox"
          checked={task.done}
          aria-label={task.text || L('Empty line', 'ख़ाली लाइन')}
          onChange={() => onChange(toggleTask(value, index))}
        />
      </span>,
      value.slice(task.after, words),
      <span key={`${index} words`} className={task.done ? 'note-done' : undefined}>
        {value.slice(words, task.end)}
      </span>,
    )
    from = task.end
  })
  copy.push(value.slice(from))

  // One shape in both cases: another one would make a new text box, and the keyboard would go.
  return (
    <>
      <div className="note-write" data-tasks={tasks.length > 0 || undefined} data-long={!drawn || undefined}>
        <textarea
          ref={area}
          className="text-input note-body note-words"
          dir="auto"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={L('Write anything. Markdown works too.', 'कुछ भी लिखें। Markdown भी चलता है।')}
          aria-label={L('Note text', 'नोट का टेक्स्ट')}
        />
        {drawn ? (
          <div
            className="note-words note-copy"
            role={tasks.length ? 'group' : undefined}
            aria-label={tasks.length ? L('Checklist', 'चेकलिस्ट') : undefined}
            aria-hidden={tasks.length ? undefined : true}
          >
            {copy}
            {/* An empty last line takes up room only when something stands on it. */}
            {'\u200b'}
          </div>
        ) : null}
      </div>
      {found.length > MOST_BOXES ? (
        <p className="hint" role="status">
          {L(
            `Only the first ${MOST_BOXES} lines have a checkbox here. For the others, type an x between the brackets.`,
            `यहाँ सिर्फ़ पहली ${MOST_BOXES} लाइनों में चेकबॉक्स है। बाकी के लिए ब्रैकेट के बीच x लिखें।`,
          )}
        </p>
      ) : null}
    </>
  )
}
