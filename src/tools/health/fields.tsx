import { useId } from 'react'
import { Segmented } from '../../components/Segmented'
import type { Sex } from '../../lib/health'
import type { Body, FieldId, Units } from './useBody'
import { NAMES, problemText, unitFor, type Words } from './words'

type BoxProps = {
  label: string
  unit?: string
  value: string
  onChange: (text: string) => void
  /** Shown under the box. */
  error?: string
  /** The box is wrong, and the element with this id says why. */
  errorId?: string
}

function Box({ label, unit, value, onChange, error, errorId }: BoxProps) {
  const id = useId()
  return (
    <div className="field health-box">
      <label className="field-label" htmlFor={id}>
        {label}
        {unit ? <span className="health-unit"> ({unit})</span> : null}
      </label>
      <input
        id={id}
        className="text-input"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        aria-invalid={error || errorId ? true : undefined}
        aria-describedby={error ? `${id}-error` : errorId}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <span className="health-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  )
}

export function BodyField({ id, body, units, L }: { id: FieldId; body: Body; units: Units; L: Words }) {
  const heightError = useId()
  const { problem } = body.read(id)
  const error = problem ? problemText(id, problem, units, L) : undefined
  if (id === 'height' && units === 'imperial') {
    return (
      <div className="health-feet" role="group" aria-label={L('Height', 'ऊँचाई')}>
        <Box
          label={L('Height', 'ऊँचाई')}
          unit={L('feet', 'फ़ुट')}
          value={body.texts.feet ?? ''}
          onChange={(text) => body.type('feet', text)}
          errorId={error ? heightError : undefined}
        />
        <Box
          label={L('and', 'और')}
          unit={L('inches', 'इंच')}
          value={body.texts.inches ?? ''}
          onChange={(text) => body.type('inches', text)}
          errorId={error ? heightError : undefined}
        />
        {error ? (
          <span className="health-error" id={heightError} role="alert">
            {error}
          </span>
        ) : null}
      </div>
    )
  }
  return (
    <Box
      label={L(...NAMES[id].label)}
      unit={unitFor(id, units, L)}
      value={body.texts[id] ?? ''}
      onChange={(text) => body.type(id, text)}
      error={error}
    />
  )
}

export function SexField({ body, L }: { body: Body; L: Words }) {
  return (
    <Segmented
      block
      label={L('Sex', 'लिंग')}
      value={body.sex}
      options={[
        { value: 'female' as Sex, label: L('Female', 'महिला') },
        { value: 'male' as Sex, label: L('Male', 'पुरुष') },
      ]}
      onChange={body.setSex}
    />
  )
}
