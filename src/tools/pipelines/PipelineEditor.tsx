import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { toolText } from '../../lib/hiTools'
import { useI18n } from '../../lib/i18n'
import { brokenLinks, nextTools, stepTool } from '../../lib/pipelineFlow'
import { cleanSettings, jobFor, JOBS } from '../../lib/pipelineJobs'
import {
  NAME_LIMIT,
  NOTE_LIMIT,
  runsByItself,
  STEP_LIMIT,
  tidyStep,
  titleForStep,
  type Pipeline,
  type PipelineStep,
} from '../../lib/pipelines'
import { useRemoval } from '../../lib/useRemoval'
import { useUnsavedWork } from '../../lib/unsaved'
import { CATEGORIES, type ToolMeta } from '../../registry'
import { StepProblem } from './StepList'
import { StepSettings } from './StepSettings'

type Props = {
  pipeline: Pipeline
  onSave: (pipeline: Pipeline) => Promise<void>
  onCancel: () => void
}

type Row = { key: string; step: PipelineStep }

const asRow = (step: PipelineStep): Row => ({ key: crypto.randomUUID(), step })

export function PipelineEditor({ pipeline, onSave, onCancel }: Props) {
  const { language, t } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [name, setName] = useState(pipeline.name)
  const [rows, setRows] = useState<Row[]>(() => pipeline.steps.map(asRow))
  const [chosen, setChosen] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const headId = useId()

  const work = useMemo(() => ({ name, rows }), [name, rows])
  const markSaved = useUnsavedWork(work)
  useEffect(() => nameRef.current?.focus(), [])

  const steps = rows.map((row) => row.step)
  const broken = brokenLinks(steps)
  const last = steps.at(-1)
  const choices = useMemo(() => choicesAfter(last?.toolId ?? null), [last?.toolId])
  const full = steps.length >= STEP_LIMIT

  const change = (key: string, part: Partial<PipelineStep>) =>
    setRows((list) => list.map((row) => (row.key === key ? { ...row, step: { ...row.step, ...part } } : row)))

  const move = (index: number, by: -1 | 1) =>
    setRows((list) => {
      const next = [...list]
      ;[next[index], next[index + by]] = [next[index + by], next[index]]
      return next
    })

  const add = () => {
    if (!chosen) return
    const job = jobFor(chosen)
    setRows((list) => [...list, asRow(job ? { toolId: chosen, settings: cleanSettings(job) } : { toolId: chosen })])
    setChosen('')
    setError(null)
  }

  const save = async () => {
    if (!name.trim()) {
      setError(L('Give the pipeline a name first.', 'पहले पाइपलाइन को नाम दें।'))
      nameRef.current?.focus()
      return
    }
    if (!steps.length) {
      setError(L('Add at least one step first.', 'पहले कम से कम एक चरण जोड़ें।'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSave({
        ...pipeline,
        name: name.trim(),
        steps: steps.map(tidyStep).filter((step): step is PipelineStep => !!step),
      })
      markSaved()
    } catch {
      setError(
        L(
          'This browser would not save it. Free some space, or leave private browsing, and try again.',
          'यह ब्राउज़र इसे सेव नहीं कर सका। कुछ जगह खाली करें या प्राइवेट मोड से निकलें, फिर कोशिश करें।',
        ),
      )
      setBusy(false)
    }
  }

  const label = (tool: ToolMeta) => toolText(language, tool).title

  return (
    <section className="panel pl-panel" aria-labelledby={headId}>
      <h2 id={headId}>
        {pipeline.steps.length ? L('Edit pipeline', 'पाइपलाइन बदलें') : L('New pipeline', 'नई पाइपलाइन')}
      </h2>
      <label className="field pl-name">
        <span>{L('Name', 'नाम')}</span>
        <input
          ref={nameRef}
          type="text"
          value={name}
          maxLength={NAME_LIMIT}
          onChange={(event) => setName(event.target.value)}
        />
      </label>

      <h3>{L('Steps', 'चरण')}</h3>
      {rows.length ? (
        <ol className="pl-edit-steps">
          {rows.map(({ key, step }, index) => {
            const job = jobFor(step.toolId)
            const title = titleForStep(step, language)
            return (
              <li key={key} className="pl-edit-step">
                <div className="pl-edit-head">
                  <span className="pl-number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <strong>{title}</strong>
                  <span className="pl-moves">
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={index === 0}
                      aria-label={L(`Move ${title} up`, `${title} को ऊपर ले जाएँ`)}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp size={17} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={index === rows.length - 1}
                      aria-label={L(`Move ${title} down`, `${title} को नीचे ले जाएँ`)}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown size={17} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={L(`Remove ${title}`, `${title} हटाएँ`)}
                      onClick={() =>
                        takeOut(
                          rows,
                          setRows,
                          rows.filter((row) => row.key !== key),
                          { name: title },
                        )
                      }
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </span>
                </div>
                <StepProblem steps={steps} index={index} broken={broken.includes(index)} />
                {job ? (
                  <StepSettings
                    job={job}
                    settings={step.settings ?? cleanSettings(job)}
                    onChange={(settings) => change(key, { settings })}
                  />
                ) : stepTool(step.toolId) ? (
                  <p className="hint">
                    {L(
                      'You do this step yourself. The tool opens with the last result in it.',
                      'यह चरण आप खुद करते हैं। उपकरण पिछले नतीजे के साथ खुलता है।',
                    )}
                  </p>
                ) : null}
                <details className="pl-note" open={step.note ? true : undefined}>
                  <summary>{L('Reminder for yourself', 'अपने लिए याद रखने की बात')}</summary>
                  <label className="field">
                    <span className="visually-hidden">
                      {L(`Reminder for ${title}`, `${title} के लिए याद रखने की बात`)}
                    </span>
                    <textarea
                      rows={2}
                      maxLength={NOTE_LIMIT}
                      value={step.note ?? ''}
                      placeholder={L('Such as: use the blue logo', 'जैसे: नीला लोगो लगाएँ')}
                      onChange={(event) => change(key, { note: event.target.value })}
                    />
                  </label>
                </details>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="muted">
          {L('No steps yet. Choose the first one below.', 'अभी कोई चरण नहीं। नीचे पहला चरण चुनें।')}
        </p>
      )}

      {full ? (
        <p className="hint">
          {L(`A pipeline can have up to ${STEP_LIMIT} steps.`, `एक पाइपलाइन में ${STEP_LIMIT} तक चरण हो सकते हैं।`)}
        </p>
      ) : choices.auto.length || choices.hand.length ? (
        <form
          className="pl-add"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <label className="field">
            <span>{last ? L('Next step', 'अगला चरण') : L('First step', 'पहला चरण')}</span>
            <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
              <option value="">{L('Choose a tool', 'उपकरण चुनें')}</option>
              {choices.auto.length ? (
                <optgroup label={L('Runs by itself', 'अपने आप चलता है')}>
                  {choices.auto.map(({ id, tool }) => (
                    <option key={id} value={id}>
                      {label(tool)}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {CATEGORIES.map((category) => {
                const group = choices.hand.filter((tool) => tool.category === category)
                return group.length ? (
                  <optgroup
                    key={category}
                    label={L(`By hand: ${t(`category.${category}`)}`, `हाथ से: ${t(`category.${category}`)}`)}
                  >
                    {group.map((tool) => (
                      <option key={tool.id} value={tool.id}>
                        {label(tool)}
                      </option>
                    ))}
                  </optgroup>
                ) : null
              })}
            </select>
          </label>
          <button type="submit" className="btn" disabled={!chosen}>
            {L('Add step', 'चरण जोड़ें')}
          </button>
        </form>
      ) : last ? (
        <p className="hint">
          {L(
            `Nothing can follow ${titleForStep(last, language)}, because it does not pass a file or text on.`,
            `${titleForStep(last, language)} के बाद कुछ नहीं आ सकता, क्योंकि यह कोई फ़ाइल या टेक्स्ट आगे नहीं भेजता।`,
          )}
        </p>
      ) : null}
      {last && !full && (choices.auto.length || choices.hand.length) ? (
        <p className="hint">
          {L(
            `The list shows only tools that can open what ${titleForStep(last, language)} makes.`,
            `सूची में सिर्फ़ वे उपकरण हैं जो ${titleForStep(last, language)} की बनाई चीज़ खोल सकते हैं।`,
          )}
        </p>
      ) : null}

      <p className="hint" role="status">
        {!steps.length
          ? ''
          : runsByItself({ steps })
            ? L('This pipeline runs by itself, in one go.', 'यह पाइपलाइन एक ही बार में अपने आप चलती है।')
            : L(
                'This pipeline is done step by step: each tool opens in turn.',
                'यह पाइपलाइन एक-एक चरण करके चलती है: हर उपकरण बारी-बारी से खुलता है।',
              )}
      </p>
      <ErrorText>{error}</ErrorText>
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>
          {L('Save pipeline', 'पाइपलाइन सेव करें')}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {L('Cancel', 'रद्द करें')}
        </button>
      </div>
    </section>
  )
}

/** Steps that run by themselves come first. */
function choicesAfter(previous: string | null): { auto: { id: string; tool: ToolMeta }[]; hand: ToolMeta[] } {
  const open = nextTools(previous)
  const auto = Object.keys(JOBS).flatMap((id) => {
    const tool = stepTool(id)
    return tool && open.includes(tool) ? [{ id, tool }] : []
  })
  return { auto, hand: open.filter((tool) => !jobFor(tool.id)) }
}
