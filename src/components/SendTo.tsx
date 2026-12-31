import { useEffect, useId, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fileKind, SEND_TARGETS, setHandoff, type HandoffKind } from '../lib/handoff'
import { followSend, reportPipelineOutput } from '../lib/pipelineRun'
import { orderTargets } from '../lib/sendOrder'
import { useEmbed } from '../lib/embedContext'
import { offerResult } from '../lib/resultKeeper'
import { useI18n } from '../lib/i18n'
import { toolText } from '../lib/hiTools'
import { ShareButton } from './ShareButton'

type Props = {
  from: string
  files?: File[]
  text?: string
  /** Makes the finished files when a target is pressed; `files` then only decides which tools are offered. */
  prepare?: () => Promise<File[] | null>
  /**
   * What the Share button on phones sends. Set it to false while `files` or
   * `text` is still what the visitor put in and not a result.
   */
  share?: boolean | 'text' | 'files'
}

function payloadKinds(files: File[] | undefined, text: string | undefined): HandoffKind[] {
  const kinds = new Set<HandoffKind>()
  for (const file of files ?? []) {
    const kind = fileKind(file)
    if (kind) kinds.add(kind)
  }
  if (text?.trim()) kinds.add('text')
  return [...kinds]
}

/** The rest wait behind "more". */
const SHOWN = 4

export function SendTo({ from, files, text, prepare, share = true }: Props) {
  const navigate = useNavigate()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const embedded = useEmbed() !== null
  const labelId = useId()
  const moreId = useId()
  const [open, setOpen] = useState(false)

  // What is still the visitor's own file is told apart from a result, so that a
  // pipeline never passes on an untouched file as if it were finished.
  const filesMade = share === true || share === 'files' || !!prepare
  const textMade = share === true || share === 'text'
  useEffect(() => {
    const made = { from, files: filesMade ? files : undefined, text: textMade ? text : undefined }
    const given = { from, files: filesMade ? undefined : files, text: textMade ? undefined : text, original: true }
    reportPipelineOutput(labelId, prepare && filesMade ? { ...made, prepare } : made)
    reportPipelineOutput(moreId, given)
  }, [from, files, text, prepare, filesMade, textMade, labelId, moreId])
  useEffect(
    () => () => {
      reportPipelineOutput(labelId, null)
      reportPipelineOutput(moreId, null)
    },
    [labelId, moreId],
  )

  // With `prepare`, the files here only stand in for the ones that would be made.
  const finished = filesMade && !prepare ? files : undefined
  const finishedText = textMade ? text : undefined
  useEffect(() => {
    if (!embedded) offerResult(from, finished, finishedText)
  }, [embedded, from, finished, finishedText])

  const targets = useMemo(() => {
    const kinds = payloadKinds(files, text)
    const fits = (endings: string[] | undefined) =>
      !endings || !!files?.every((file) => endings.some((ending) => file.name.toLowerCase().endsWith(`.${ending}`)))
    const able = SEND_TARGETS.filter(
      (tool) => tool.id !== from && tool.accepts.some((kind) => kinds.includes(kind)) && fits(tool.endings),
    )
    return orderTargets(able, { kinds, files: files?.length ?? 0, text })
  }, [files, text, from])

  const send = async (tool: { id: string; path: string }) => {
    const ready = prepare ? await prepare() : files
    if (ready === null) return
    setHandoff({ files: ready, text, from })
    followSend(from, tool.id)
    navigate(tool.path, { state: { handoff: Date.now() } })
  }

  // On another site there are no other tools to send to.
  if (embedded) return null

  const shareFiles = share === true || share === 'files' ? files : undefined
  const shareText = share === true || share === 'text' ? text : undefined
  const shareButton =
    share && (shareFiles?.length || shareText?.trim()) ? (
      <ShareButton files={shareFiles} text={shareText} prepare={shareFiles?.length ? prepare : undefined} />
    ) : null

  if (!targets.length) return shareButton
  const extra = targets.length - SHOWN
  const button = (tool: (typeof targets)[number]) => (
    <button key={tool.id} type="button" className="btn" onClick={() => void send(tool)}>
      {toolText(language, { ...tool, blurb: '' }).title}
    </button>
  )

  return (
    <div className="send-to">
      {shareButton}
      <div className="send-to-tools" role="group" aria-labelledby={labelId}>
        <span className="field-label" id={labelId}>
          {L('Send to', 'यहाँ भेजें')}
        </span>
        <div className="row">
          {targets.slice(0, SHOWN).map(button)}
          {extra > 0 ? (
            <button
              type="button"
              className="btn btn-ghost send-more"
              aria-expanded={open}
              aria-controls={moreId}
              onClick={() => setOpen(!open)}
            >
              {open ? L('Fewer', 'कम दिखाएँ') : L(`${extra} more`, `${extra} और`)}
            </button>
          ) : null}
        </div>
        {extra > 0 ? (
          <div id={moreId} className="row" hidden={!open}>
            {open ? targets.slice(SHOWN).map(button) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
