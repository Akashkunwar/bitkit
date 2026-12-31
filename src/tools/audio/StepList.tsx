import { useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2 } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import type { EditKind, Range } from '../../lib/audioSteps'
import { showClock } from '../../lib/captions'
import type { Translate } from './messages'
import { StepEditor } from './StepEditor'
import { stepGroups, stepName, type Step } from './steps'
import type { EditHistory } from './useEdits'

type Props = {
  edits: EditHistory
  onAdd: (kind: EditKind) => void
  selection: Range | null
  /** Length of the sound each step receives, by step id. */
  lengths: Map<number, number>
  length: number
  now: () => number
  problem: { id: number; text: string } | null
  L: Translate
}

const QUICK: EditKind[] = ['denoise', 'loudness', 'tone', 'fade']

export function StepList({ edits, onAdd, selection, lengths, length, now, problem, L }: Props) {
  const { steps, change } = edits
  const [kind, setKind] = useState<EditKind>('compress')

  const update = (id: number, next: Partial<Step>, key: string | null) =>
    change((old) => ({ steps: old.steps.map((step) => (step.id === id ? { ...step, ...next } : step)) }), key)

  const move = (index: number, by: number) =>
    change((old) => {
      const list = [...old.steps]
      const [step] = list.splice(index, 1)
      list.splice(index + by, 0, step)
      return { steps: list }
    })

  return (
    <section className="panel" aria-labelledby="aud-steps">
      <h2 id="aud-steps">{L('Effects', 'इफ़ेक्ट')}</h2>
      <div className="row aud-quick">
        {QUICK.map((quick) => (
          <button key={quick} type="button" className="btn" onClick={() => onAdd(quick)}>
            {quick === 'loudness' ? L('Match podcast loudness', 'पॉडकास्ट जैसा स्तर') : stepName(quick, L)}
          </button>
        ))}
      </div>
      <div className="row aud-add">
        <label className="field">
          <span>{L('Or choose another', 'या कोई और चुनें')}</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as EditKind)}>
            {stepGroups(L).map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.kinds.map((item) => (
                  <option key={item} value={item}>
                    {stepName(item, L)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-primary" onClick={() => onAdd(kind)}>
          {L('Add', 'जोड़ें')}
        </button>
      </div>
      {steps.length ? (
        <>
          <ol className="aud-steps">
            {steps.map((item, index) => {
              const name = stepName(item.step.kind, L)
              const label = `${index + 1}. ${name}`
              return (
                <li key={item.id} className="aud-step" data-off={Boolean(item.off)}>
                  <div className="aud-step-head">
                    <h3>
                      {label}
                      {item.step.range ? (
                        <span className="hint">
                          {' '}
                          {showClock(item.step.range.start, 1)} – {showClock(item.step.range.end, 1)}
                        </span>
                      ) : null}
                    </h3>
                    <div className="row">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-pressed={!item.off}
                        aria-label={L(`${label}: on`, `${label}: चालू`)}
                        title={item.off ? L('Turn on', 'चालू करें') : L('Turn off', 'बंद करें')}
                        onClick={() => update(item.id, { off: !item.off }, null)}
                      >
                        {item.off ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`${label}: move up`, `${label}: ऊपर ले जाएँ`)}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`${label}: move down`, `${label}: नीचे ले जाएँ`)}
                        disabled={index === steps.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`${label}: remove`, `${label}: हटाएँ`)}
                        onClick={() => change((old) => ({ steps: old.steps.filter(({ id }) => id !== item.id) }))}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <StepEditor
                    step={item.step}
                    onChange={(step) => update(item.id, { step }, `step:${item.id}`)}
                    selection={selection}
                    length={lengths.get(item.id) ?? length}
                    now={now}
                    L={L}
                  />
                  <ErrorText>{problem?.id === item.id ? problem.text : null}</ErrorText>
                </li>
              )
            })}
          </ol>
          <p className="hint">
            {L(
              'They run from top to bottom. Your file itself is never changed.',
              'ये ऊपर से नीचे चलते हैं। आपकी असली फ़ाइल कभी नहीं बदलती।',
            )}
          </p>
        </>
      ) : null}
    </section>
  )
}
