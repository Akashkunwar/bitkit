import { useEffect, useId, useState } from 'react'
import {
  readNumber,
  shownFields,
  type Field,
  type StepJob,
  type StepSettings as Settings,
} from '../../lib/pipelineJobs'
import { useI18n } from '../../lib/i18n'

type Props = {
  job: StepJob
  settings: Settings
  onChange: (settings: Settings) => void
}

/** The saved settings of one step. */
export function StepSettings({ job, settings, onChange }: Props) {
  const fields = shownFields(job, settings)
  if (!fields.length) return null
  return (
    <div className="pl-fields">
      {fields.map((field) => (
        <SettingField
          key={field.key}
          field={field}
          value={settings[field.key]}
          onChange={(value) => onChange({ ...settings, [field.key]: value })}
        />
      ))}
    </div>
  )
}

type FieldProps<T> = { field: T; value: Settings[string] | undefined; onChange: (value: Settings[string]) => void }

function SettingField({ field, value, onChange }: FieldProps<Field>) {
  const { language } = useI18n()
  const hintId = useId()
  const hint = field.hint ? (
    <span className="hint" id={hintId}>
      {field.hint[language]}
    </span>
  ) : null
  if (field.kind === 'secret') return <p className="hint pl-wide">{field.hint?.[language]}</p>
  if (field.kind === 'number') return <NumberField field={field} value={value} onChange={onChange} />
  if (field.kind === 'switch') {
    return (
      <label className="pl-check pl-wide">
        <input type="checkbox" checked={value === true} onChange={(event) => onChange(event.target.checked)} />
        <span>{field.label[language]}</span>
      </label>
    )
  }
  return (
    <label className="field">
      <span>{field.label[language]}</span>
      {field.kind === 'choice' ? (
        <select value={String(value)} onChange={(event) => onChange(event.target.value)}>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label[language]}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          value={String(value ?? '')}
          maxLength={field.limit}
          placeholder={field.placeholder}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {hint}
    </label>
  )
}

/** Keeps what is typed until it is a number the step can use, and goes back to the last good one when left. */
function NumberField({ field, value, onChange }: FieldProps<Extract<Field, { kind: 'number' }>>) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const noteId = useId()
  const [text, setText] = useState(String(value ?? ''))
  useEffect(() => {
    setText((before) => (readNumber(field, before) === value ? before : String(value ?? '')))
  }, [field, value])
  const wrong = readNumber(field, text) === null
  return (
    <label className="field">
      <span>{field.label[language]}</span>
      <input
        type="text"
        inputMode={field.decimals ? 'decimal' : 'numeric'}
        value={text}
        aria-invalid={wrong || undefined}
        aria-describedby={noteId}
        onChange={(event) => {
          setText(event.target.value)
          const next = readNumber(field, event.target.value)
          if (next !== null) onChange(next)
        }}
        onBlur={() => setText(String(value ?? ''))}
      />
      <span className={wrong ? 'hint pl-wrong' : 'hint'} id={noteId}>
        {wrong
          ? L(`Type a number from ${field.min} to ${field.max}.`, `${field.min} से ${field.max} तक की संख्या लिखें।`)
          : field.hint?.[language]}
      </span>
    </label>
  )
}
