import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { brokenLinks, stepTool } from '../../lib/pipelineFlow'
import { describeSettings, jobFor } from '../../lib/pipelineJobs'
import { titleForStep, type PipelineStep } from '../../lib/pipelines'

type Props = {
  steps: PipelineStep[]
  /** The step being worked on, while the pipeline runs. */
  at?: number | null
}

/** The steps in words, with anything wrong said beside the step it is about. */
export function StepList({ steps, at = null }: Props) {
  const { language } = useI18n()
  const broken = brokenLinks(steps)
  return (
    <ol className="pl-steps">
      {steps.map((step, index) => {
        const job = jobFor(step.toolId)
        const words = job && step.settings ? describeSettings(job, step.settings, language) : ''
        const state = at === null ? undefined : index < at ? 'done' : index === at ? 'now' : 'next'
        return (
          <li key={index} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="pl-step-name">{titleForStep(step, language)}</span>
            {words ? <span className="hint">{words}</span> : null}
            {step.note ? <span className="pl-step-note">{step.note}</span> : null}
            <StepProblem steps={steps} index={index} broken={broken.includes(index)} />
          </li>
        )
      })}
    </ol>
  )
}

export function StepProblem({ steps, index, broken }: { steps: PipelineStep[]; index: number; broken: boolean }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (!stepTool(steps[index].toolId)) {
    return (
      <ErrorText>
        {L(
          'BitKit no longer has this tool. Take this step out or choose another.',
          'यह उपकरण अब BitKit में नहीं है। यह चरण हटाएँ या दूसरा चुनें।',
        )}
      </ErrorText>
    )
  }
  if (!broken) return null
  const before = titleForStep(steps[index - 1], language)
  const name = titleForStep(steps[index], language)
  return (
    <ErrorText>
      {L(
        `${name} cannot open what ${before} makes. Change one of the two steps.`,
        `${before} जो बनाता है, उसे ${name} नहीं खोल सकता। दोनों में से एक चरण बदलें।`,
      )}
    </ErrorText>
  )
}
