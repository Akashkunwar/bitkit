import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { setHandoff } from '../lib/handoff'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { stepTool } from '../lib/pipelineFlow'
import { describeSettings, jobFor } from '../lib/pipelineJobs'
import {
  continueRun,
  endRun,
  handOver,
  listPipelines,
  readRun,
  stepResult,
  titleForStep,
  type Pipeline,
} from '../lib/pipelines'
import { openAfresh, watchRun, type StepOutput } from '../lib/pipelineRun'
import { toolForPath } from '../registry'
import { ErrorText } from './ErrorText'
import { StatusText } from './StatusText'
import './pipelineStep.css'

type Question = { say: string; go: string; output: StepOutput | null }

export default function PipelineStepPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const navigate = useNavigate()
  const here = toolForPath(useLocation().pathname)
  const [pipeline, setPipeline] = useState<Pipeline | null>(null)
  const [index, setIndex] = useState(0)
  const [question, setQuestion] = useState<Question | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const asked = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    let current = true
    const refresh = () => {
      setQuestion(null)
      setError(null)
      const run = readRun()
      if (!run) {
        setPipeline(null)
        return
      }
      setFinished(null)
      setIndex(run.index)
      void listPipelines().then((list) => {
        const found = list.find((item) => item.id === run.pipelineId)
        if (!current) return
        if (found && found.steps[run.index]) setPipeline(found)
        // Deleted, or made shorter, while it was running.
        else endRun()
      })
    }
    refresh()
    const stop = watchRun(refresh)
    return () => {
      current = false
      stop()
    }
  }, [])

  useEffect(() => {
    if (question) asked.current?.focus()
  }, [question])

  if (!pipeline) return <StatusText>{finished}</StatusText>

  const step = pipeline.steps[index]
  const tool = stepTool(step.toolId)
  const next = pipeline.steps[index + 1]
  const nextTool = next && stepTool(next.toolId)
  const job = jobFor(step.toolId)
  const settings = job && step.settings ? describeSettings(job, step.settings, language) : ''
  const nextName = next ? titleForStep(next, language) : ''

  const goOn = async (output: StepOutput | null) => {
    setBusy(true)
    setError(null)
    try {
      const payload = output && nextTool ? await handOver(output, nextTool) : undefined
      if (payload === null) {
        setError(
          L(
            'The file could not be made. Look at the tool below for the reason, then try again.',
            'फ़ाइल नहीं बन सकी। नीचे उपकरण में कारण देखें, फिर दोबारा कोशिश करें।',
          ),
        )
        return
      }
      const result = await continueRun()
      if (!result) return
      if ('gone' in result) {
        setError(
          L(
            `The next step uses a tool that BitKit no longer has (${result.gone}). Stop here and edit the pipeline.`,
            `अगले चरण का उपकरण अब BitKit में नहीं है (${result.gone})। यहीं रोकें और पाइपलाइन बदलें।`,
          ),
        )
        return
      }
      if ('done' in result) {
        setFinished(L(`“${pipeline.name}” is finished.`, `“${pipeline.name}” पूरी हुई।`))
        return
      }
      if (payload) setHandoff(payload)
      if (result.path === here?.path) openAfresh()
      navigate(result.path, { state: { handoff: Date.now() } })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : L('That did not work. Try again.', 'यह नहीं हो सका। दोबारा कोशिश करें।'),
      )
    } finally {
      setBusy(false)
    }
  }

  const press = () => {
    if (!next || !nextTool) return void goOn(null)
    const result = stepResult(step.toolId, nextTool)
    if (result.state === 'ready') return void goOn(result.output)
    if (result.state === 'original') {
      setQuestion({
        say: L(
          'Nothing has been made in this step yet. Finish it below first, or pass your file on as it is.',
          'इस चरण में अभी कुछ नहीं बना। पहले इसे नीचे पूरा करें, या अपनी फ़ाइल जैसी है वैसी आगे भेजें।',
        ),
        go: L('Pass it on unchanged', 'बिना बदले आगे भेजें'),
        output: result.output,
      })
    } else {
      setQuestion({
        say:
          result.state === 'none'
            ? L(
                `There is nothing to pass on yet. Finish this step below, and download the result if there is a button for it. Or go to ${nextName} and choose a file there.`,
                `अभी आगे भेजने को कुछ नहीं है। इस चरण को नीचे पूरा करें, और डाउनलोड का बटन हो तो नतीजा डाउनलोड करें। या ${nextName} में जाकर वहाँ फ़ाइल चुनें।`,
              )
            : L(
                `${nextName} cannot open what this step made. You can go there and choose another file.`,
                `${nextName} इस चरण की बनाई चीज़ नहीं खोल सकता। आप वहाँ जाकर दूसरी फ़ाइल चुन सकते हैं।`,
              ),
        go: L('Go on without a file', 'बिना फ़ाइल आगे बढ़ें'),
        output: null,
      })
    }
    return undefined
  }

  const away = here?.id !== tool?.id
  return (
    <section
      className="panel pipeline-step no-print"
      aria-label={L(`Pipeline: ${pipeline.name}`, `पाइपलाइन: ${pipeline.name}`)}
    >
      <p className="pipeline-step-at">
        <strong>{pipeline.name}</strong>
        <span>
          {L(`Step ${index + 1} of ${pipeline.steps.length}`, `${pipeline.steps.length} में से चरण ${index + 1}`)}
          {`: ${titleForStep(step, language)}`}
        </span>
      </p>
      {step.note ? <p className="pipeline-step-note">{step.note}</p> : null}
      {settings && !away ? (
        <p className="hint">
          {L('Settings you saved for this step:', 'इस चरण के लिए आपकी सेव की हुई सेटिंग:')} {settings}
        </p>
      ) : null}
      {question && !away ? (
        <p ref={asked} tabIndex={-1} className="pipeline-step-ask">
          {question.say}
        </p>
      ) : null}
      <div className="row">
        {away && tool ? (
          <button type="button" className="btn btn-primary" onClick={() => navigate(tool.path)}>
            {L(`Go to ${toolText('en', tool).title}`, `${toolText('hi', tool).title} पर जाएँ`)}
          </button>
        ) : question ? (
          <>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setQuestion(null)}>
              {L('Stay here', 'यहीं रहें')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void goOn(question.output)}>
              {question.go}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={press}>
            {next ? L(`Continue to ${nextName}`, `${nextName} पर आगे बढ़ें`) : L('Finish', 'पूरा करें')}
          </button>
        )}
        <button type="button" className="btn" onClick={endRun}>
          {L('Stop the pipeline', 'पाइपलाइन रोकें')}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  )
}
