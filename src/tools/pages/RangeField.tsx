import { useEffect, useId, useRef, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'

type Props = {
  label: string
  /** The pages as they are ticked now, written out. */
  value: string
  /** Takes what was typed. Throws a message to show when it cannot be read. */
  onText: (text: string) => void
  /** Told whenever what stands in the box starts or stops being readable. Has to stay the same function. */
  onBad?: (id: string, bad: boolean) => void
  placeholder?: string
  hint?: string
  hideLabel?: boolean
}

/** Page numbers to type. Follows the ticks, except while someone is typing in it. */
export function RangeField({ label, value, onText, onBad, placeholder, hint, hideLabel }: Props) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const box = useRef<HTMLInputElement>(null)
  // Ticked in the grid meanwhile: what was typed is out of date.
  useEffect(() => {
    if (document.activeElement === box.current) return
    setDraft(null)
    setProblem(null)
  }, [value])
  const bad = problem !== null
  useEffect(() => {
    if (!bad) return undefined
    onBad?.(id, true)
    return () => onBad?.(id, false)
  }, [bad, id, onBad])
  return (
    <div className="field pgs-range">
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : 'field-label'}>
        {label}
      </label>
      <input
        ref={box}
        id={id}
        className="text-input"
        value={draft ?? value}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-bad` : hint ? `${id}-hint` : undefined}
        onChange={(event) => {
          const text = event.target.value
          setDraft(text)
          try {
            onText(text)
            setProblem(null)
          } catch (err) {
            setProblem(err instanceof Error ? err.message : String(err))
          }
        }}
        // What cannot be read stays, with the reason under it.
        onBlur={() => {
          if (!problem) setDraft(null)
        }}
      />
      {problem ? (
        <ErrorText id={`${id}-bad`} report={false}>
          {problem}
        </ErrorText>
      ) : hint ? (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  )
}
