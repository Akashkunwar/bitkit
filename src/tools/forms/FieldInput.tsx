import type { RefObject } from 'react'
import { useI18n } from '../../lib/i18n'
import { chosen, type FormFieldView } from '../../lib/pdfFormField'
import { refusalText } from './words'

type Props = {
  field: FormFieldView
  value: string
  onChange: (value: string) => void
  /** Where the keyboard goes when the field is opened. */
  box?: RefObject<HTMLElement | null>
}

/** One field with its label, for the list and for the bar above the page. */
export function FieldInput({ field, value, onChange, box }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { type, options = [], longest } = field
  const problem = refusalText(field, value, L)
  const label = (
    <span className="frm-label">
      <span>
        {field.label}
        {field.required ? <span className="frm-needed"> {L('(required)', '(ज़रूरी)')}</span> : null}
      </span>
    </span>
  )
  const notes = (
    <>
      {field.locked ? (
        <span className="hint">{L('Closed to changes by its author.', 'बनाने वाले ने इसे बदलने से रोका है।')}</span>
      ) : null}
      {field.sums ? (
        <span className="hint">
          {L(
            'Adobe Reader works this out by itself. Here you have to type it.',
            'Adobe Reader इसे ख़ुद जोड़ता है। यहाँ आपको लिखना होगा।',
          )}
        </span>
      ) : null}
      {longest && type === 'text' && !problem ? (
        <span className="hint">
          {L(`${value.length} of ${longest} letters`, `${longest} में से ${value.length} अक्षर`)}
        </span>
      ) : null}
      {problem ? (
        <span className="status-bad" role="alert">
          {problem}
        </span>
      ) : null}
    </>
  )

  if (type === 'checkbox')
    return (
      <div className="field">
        <label className="frm-tick">
          <input
            ref={box as RefObject<HTMLInputElement>}
            type="checkbox"
            checked={value === 'true'}
            disabled={field.locked}
            onChange={(event) => onChange(event.target.checked ? 'true' : 'false')}
          />
          {label}
        </label>
        {notes}
      </div>
    )

  if (field.several) {
    const picked = chosen(value)
    return (
      <fieldset className="field frm-several" disabled={field.locked}>
        <legend>{label}</legend>
        {options.map((option, i) => (
          <label key={option} className="frm-tick">
            <input
              ref={i ? undefined : (box as RefObject<HTMLInputElement>)}
              type="checkbox"
              checked={picked.includes(option)}
              onChange={(event) =>
                onChange(
                  options.filter((one) => (one === option ? event.target.checked : picked.includes(one))).join('\n'),
                )
              }
            />
            <span>{option}</span>
          </label>
        ))}
        {notes}
      </fieldset>
    )
  }

  const listId = `frm-${field.name}`
  return (
    <label className="field">
      {label}
      {type !== 'text' && !field.open ? (
        <select
          ref={box as RefObject<HTMLSelectElement>}
          value={value}
          disabled={field.locked}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{L('Choose…', 'चुनें…')}</option>
          {value && !options.includes(value) ? <option value={value}>{value}</option> : null}
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : field.lines ? (
        <textarea
          ref={box as RefObject<HTMLTextAreaElement>}
          className="text-input"
          rows={3}
          value={value}
          readOnly={field.locked}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <>
          <input
            ref={box as RefObject<HTMLInputElement>}
            className="text-input"
            type={field.secret ? 'password' : 'text'}
            autoComplete="off"
            list={field.open ? listId : undefined}
            value={value}
            readOnly={field.locked}
            onChange={(event) => onChange(event.target.value)}
          />
          {field.open ? (
            <datalist id={listId}>
              {options.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          ) : null}
        </>
      )}
      {notes}
    </label>
  )
}
