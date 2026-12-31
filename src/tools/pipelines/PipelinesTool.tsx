import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Play, Plus, Share2, Trash2 } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { sameContent } from '../../lib/backupMerge'
import { useI18n } from '../../lib/i18n'
import type { Copy } from '../../lib/outsideConnections'
import { isPipelineLink, PipelineFileError, readPipelineFile, readPipelineLink } from '../../lib/pipelineShare'
import { fromStarter, STARTERS } from '../../lib/pipelineStarters'
import {
  changePipelines,
  deletePipeline,
  missingSteps,
  newPipeline,
  runsByItself,
  savePipelines,
  titleForStep,
  upsertPipeline,
  watchPipelines,
  type Pipeline,
} from '../../lib/pipelines'
import { useUndo } from '../../lib/undo'
import { hasUnsavedWork } from '../../lib/unsaved'
import { PipelineEditor } from './PipelineEditor'
import { PipelineRunner } from './PipelineRunner'
import { SharePipeline } from './SharePipeline'
import { StepList } from './StepList'
import './pipelines.css'

const NOT_SAVED: Copy = {
  en: 'This browser would not save it. Free some space, or leave private browsing, and try again.',
  hi: 'यह ब्राउज़र इसे सेव नहीं कर सका। कुछ जगह खाली करें या प्राइवेट मोड से निकलें, फिर कोशिश करें।',
}

export default function PipelinesTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const navigate = useNavigate()
  const { hash } = useLocation()
  const [params] = useSearchParams()
  const undo = useUndo()
  /** Null until the list has been read. */
  const [list, setList] = useState<Pipeline[] | null>(null)
  const [editing, setEditing] = useState<Pipeline | null>(null)
  const [sharing, setSharing] = useState<Pipeline | null>(null)
  const [incoming, setIncoming] = useState<Pipeline | null>(null)
  const [status, setStatus] = useState<Copy | null>(null)
  const [error, setError] = useState<Copy | null>(null)
  const incomingHead = useRef<HTMLHeadingElement>(null)

  useEffect(
    () =>
      watchPipelines(setList, () => {
        setList([])
        setError({
          en: 'Your saved pipelines could not be read. This browser may be blocking storage for this site.',
          hi: 'आपकी सेव की हुई पाइपलाइन पढ़ी नहीं जा सकीं। हो सकता है ब्राउज़र इस साइट को स्टोरेज न दे रहा हो।',
        })
      }),
    [],
  )

  const say = (copy: Copy | null, wrong = false) => {
    setStatus(wrong ? null : copy)
    setError(wrong ? copy : null)
  }

  const offer = (read: () => Pipeline | Promise<Pipeline>) =>
    Promise.resolve()
      .then(read)
      .then(
        (found) => {
          say(null)
          setIncoming(found)
        },
        (err: unknown) => {
          setIncoming(null)
          say(
            err instanceof PipelineFileError
              ? err.copy
              : { en: 'That file could not be read.', hi: 'यह फ़ाइल पढ़ी नहीं जा सकी।' },
            true,
          )
        },
      )
  const offerLatest = useRef(offer)
  offerLatest.current = offer

  useEffect(() => {
    if (!isPipelineLink(hash)) return
    void offerLatest.current(() => readPipelineLink(hash))
    // Taken out once read, so that it does not stay in the history or come back with a reload.
    void navigate({ search: window.location.search, hash: '' }, { replace: true })
  }, [hash, navigate])

  useEffect(() => {
    if (incoming) incomingHead.current?.focus()
  }, [incoming])

  const open = (id: string) => navigate(`/pipelines?run=${encodeURIComponent(id)}`)

  const keep = async (pipeline: Pipeline) => {
    // Pressing it twice should not leave two of the same.
    const twin = list?.find((item) => item.name === pipeline.name && sameContent(item.steps, pipeline.steps))
    try {
      if (!twin) await upsertPipeline(pipeline)
    } catch {
      say(NOT_SAVED, true)
      return
    }
    setIncoming(null)
    say({
      en: `“${pipeline.name}” is in your pipelines.`,
      hi: `“${pipeline.name}” आपकी पाइपलाइनों में है।`,
    })
    open((twin ?? pipeline).id)
  }

  const remove = async (pipeline: Pipeline) => {
    const at = list?.indexOf(pipeline) ?? 0
    try {
      await deletePipeline(pipeline.id)
    } catch {
      say(NOT_SAVED, true)
      return
    }
    say(null)
    undo.push({
      label: L(`Deleted “${pipeline.name}”`, `“${pipeline.name}” हटाई गई`),
      undo: async () => {
        await upsertPipeline(pipeline, at)
      },
    })
  }

  const removeAll = async () => {
    const old = list ?? []
    try {
      await savePipelines([])
    } catch {
      say(NOT_SAVED, true)
      return
    }
    say(null)
    undo.push({
      label: L(`Deleted all ${old.length} pipelines`, `सभी ${old.length} पाइपलाइन हटाई गईं`),
      // Anything added since stays.
      undo: async () => {
        await changePipelines((now) => [...old, ...now.filter((item) => !old.some(({ id }) => id === item.id))])
      },
    })
  }

  /** The page stays the same, so the question asked on leaving a page does not come up here. */
  const mayDropResult = () =>
    !hasUnsavedWork() ||
    window.confirm(
      L('You have not saved the result of this run. Leave it?', 'आपने इस बार का नतीजा सेव नहीं किया है। इसे छोड़ दें?'),
    )

  const wanted = params.get('run')
  const running = wanted ? list?.find((item) => item.id === wanted) : undefined
  const goBack = () => {
    if (!mayDropResult()) return
    say(null)
    void navigate('/pipelines')
  }
  const back = (
    <button type="button" className="btn btn-sm pl-back" onClick={goBack}>
      <ArrowLeft size={16} aria-hidden="true" />
      {L('All pipelines', 'सभी पाइपलाइन')}
    </button>
  )

  return (
    <ToolLayout
      title="Pipelines"
      lede="Put the steps you repeat in a row, with their settings, and run them on your files in one go."
    >
      <StatusText>{status?.[language]}</StatusText>
      <ErrorText>{error?.[language]}</ErrorText>

      {incoming ? (
        <section className="panel pl-panel pl-incoming">
          <h2 ref={incomingHead} tabIndex={-1}>
            {L(`Add “${incoming.name}”?`, `“${incoming.name}” जोड़ें?`)}
          </h2>
          <p>
            {L(
              'Someone made this pipeline. Look through its steps before you add it.',
              'यह पाइपलाइन किसी और ने बनाई है। जोड़ने से पहले इसके चरण देख लें।',
            )}
          </p>
          <StepList steps={incoming.steps} />
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void keep(incoming)}>
              {L('Add to my pipelines', 'मेरी पाइपलाइनों में जोड़ें')}
            </button>
            <button type="button" className="btn" onClick={() => setIncoming(null)}>
              {L('No, thanks', 'नहीं')}
            </button>
          </div>
        </section>
      ) : null}

      {editing ? (
        <PipelineEditor
          key={editing.id}
          pipeline={editing}
          onCancel={() => setEditing(null)}
          onSave={async (next) => {
            await upsertPipeline(next)
            setEditing(null)
            say({ en: `Saved “${next.name}”.`, hi: `“${next.name}” सेव हुई।` })
          }}
        />
      ) : running ? (
        <>
          {back}
          <PipelineRunner key={running.id} pipeline={running} onEdit={() => mayDropResult() && setEditing(running)} />
        </>
      ) : wanted && list ? (
        <section className="panel pl-panel">
          <p>
            {L(
              'This pipeline is not in this browser. It may have been deleted, or made on another device.',
              'यह पाइपलाइन इस ब्राउज़र में नहीं है। हो सकता है इसे हटा दिया गया हो, या यह किसी और डिवाइस पर बनी हो।',
            )}
          </p>
          {back}
        </section>
      ) : list ? (
        <>
          <div className="pl-top">
            <h2>{L('Your pipelines', 'आपकी पाइपलाइन')}</h2>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                say(null)
                setEditing(newPipeline(''))
              }}
            >
              <Plus size={17} aria-hidden="true" />
              {L('New pipeline', 'नई पाइपलाइन')}
            </button>
          </div>
          {list.length ? (
            <ul className="pl-cards">
              {list.map((pipeline) => {
                const missing = missingSteps(pipeline).length > 0
                return (
                  <li key={pipeline.id} className="panel pl-card">
                    <h3>{pipeline.name}</h3>
                    <StepList steps={pipeline.steps} />
                    <p className="hint">
                      {runsByItself(pipeline)
                        ? L('Runs by itself', 'अपने आप चलती है')
                        : L('Done step by step', 'एक-एक चरण करके होती है')}
                      {pipeline.runs
                        ? ` · ${L(`used ${pipeline.runs} ${pipeline.runs === 1 ? 'time' : 'times'}`, `${pipeline.runs} बार चली`)}`
                        : ''}
                    </p>
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={missing || !pipeline.steps.length}
                        aria-label={L(`Run ${pipeline.name}`, `${pipeline.name} चलाएँ`)}
                        onClick={() => {
                          say(null)
                          open(pipeline.id)
                        }}
                      >
                        <Play size={16} aria-hidden="true" />
                        {L('Run', 'चलाएँ')}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`Edit ${pipeline.name}`, `${pipeline.name} बदलें`)}
                        title={L('Edit', 'बदलें')}
                        onClick={() => {
                          say(null)
                          setEditing(pipeline)
                        }}
                      >
                        <Pencil size={17} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`Share ${pipeline.name}`, `${pipeline.name} शेयर करें`)}
                        title={L('Share', 'शेयर करें')}
                        onClick={() => setSharing(pipeline)}
                      >
                        <Share2 size={17} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`Delete ${pipeline.name}`, `${pipeline.name} हटाएँ`)}
                        title={L('Delete', 'हटाएँ')}
                        onClick={() => void remove(pipeline)}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="muted">
              {L(
                'None yet. Take a ready-made one below, or make your own.',
                'अभी कोई नहीं। नीचे से कोई तैयार पाइपलाइन लें, या अपनी बनाएँ।',
              )}
            </p>
          )}

          <h2 className="pl-section">{L('Ready-made', 'तैयार पाइपलाइन')}</h2>
          <ul className="pl-cards">
            {STARTERS.map((starter) => (
              <li key={starter.id} className="panel pl-card">
                <h3>{starter.name[language]}</h3>
                <p>{starter.about[language]}</p>
                <p className="hint">{starter.steps.map((step) => titleForStep(step, language)).join(' → ')}</p>
                <div className="row">
                  <button
                    type="button"
                    className="btn"
                    aria-label={L(`Add ${starter.name.en}`, `${starter.name.hi} जोड़ें`)}
                    onClick={() => void keep(fromStarter(starter, language))}
                  >
                    <Plus size={16} aria-hidden="true" />
                    {L('Add', 'जोड़ें')}
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <h2 className="pl-section">{L('From someone else', 'किसी और से मिली')}</h2>
          <DropZone
            accept="application/json,.json"
            sample={false}
            compact
            label={L('Open a pipeline file someone sent you.', 'किसी की भेजी पाइपलाइन फ़ाइल खोलें।')}
            onFiles={([file]) => void offer(async () => readPipelineFile(await file.text()))}
          />
          <p className="hint">
            {L(
              'A pipeline keeps the steps and settings, not your files. Pipelines are saved in this browser and are part of a backup.',
              'पाइपलाइन में चरण और सेटिंग रहती हैं, आपकी फ़ाइलें नहीं। ये इसी ब्राउज़र में सेव होती हैं और बैकअप में भी रहती हैं।',
            )}
          </p>
          {list.length > 1 ? (
            <button type="button" className="btn btn-ghost" onClick={() => void removeAll()}>
              {L('Delete all my pipelines', 'मेरी सभी पाइपलाइन हटाएँ')}
            </button>
          ) : null}
        </>
      ) : null}

      {sharing ? <SharePipeline pipeline={sharing} onClose={() => setSharing(null)} /> : null}
    </ToolLayout>
  )
}
