import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ClipboardPaste, X } from 'lucide-react'
import { MOVED_IDS } from '../catalog/moved'
import { DropZone } from '../components/DropZone'
import { ErrorText } from '../components/ErrorText'
import { ToolIcon } from '../components/ToolIcon'
import { announce } from '../lib/announce'
import { payloadFor, photoJobs, toolsForFiles } from '../lib/fileRoutes'
import { setHandoff } from '../lib/handoff'
import { toolText } from '../lib/hiTools'
import { clearHomeInput, peekHomeInput, stageHomeInput, subscribeHomeInput, type HomeStage } from '../lib/homeStage'
import { useI18n } from '../lib/i18n'
import { PASTE_KINDS } from '../lib/pasteKind'
import { CATEGORY_META, getTool, type ToolMeta } from '../registry'
import { useSessionTray } from './useSessionTray'
import { dateLocale } from '../lib/numberStyle'
import './smartDrop.css'

/** More than this is a wall of buttons on a phone. */
const SHOWN = 8

/** One thing to choose: a tool, or a job it does under the job's own name. */
type Choice = { tool: ToolMeta; title?: string; blurb?: string }

function toolsFor({ files, pasted }: HomeStage): ToolMeta[] {
  if (!pasted) return toolsForFiles(files)
  const named = PASTE_KINDS[pasted.kind].tools
    .map((id) => getTool(MOVED_IDS[id] ?? id))
    .filter((tool): tool is ToolMeta => !!tool)
  return pasted.kind === 'image' ? [...toolsForFiles(files), ...named] : named
}

function useStage(): HomeStage | null {
  return useSyncExternalStore(subscribeHomeInput, peekHomeInput, () => null)
}

/** The first line of a paste, so it is clear what was picked up. */
const glimpse = (text: string) => {
  const line = text.trim().split(/\r?\n/, 1)[0]
  return line.length > 80 ? `${line.slice(0, 80)}…` : line
}

/** Drop or paste anything on Home and get the tools that can open it. */
export function SmartDrop() {
  const { t, language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const navigate = useNavigate()
  const tray = useSessionTray()
  const stage = useStage()
  const suggestions = useMemo(() => (stage ? toolsFor(stage) : []), [stage])
  const jobs = useMemo(() => (stage ? photoJobs(stage.files) : []), [stage])
  const [allFor, setAllFor] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const box = useRef<HTMLElement>(null)

  const pasted = stage?.pasted ?? null
  const kind = pasted ? PASTE_KINDS[pasted.kind] : null
  const heading = kind
    ? L(`This looks like ${kind.en}`, `यह ${kind.hi} लगता है`)
    : stage?.files.length === 1
      ? t('home.openWith', { name: stage.files[0].name })
      : t('home.openWithMany', { count: stage?.files.length ?? 0 })

  // Someone who pasted from the middle of the page has to be shown the answer.
  const seen = useRef(stage?.id ?? 0)
  const howMany =
    suggestions.length === 1
      ? L('1 tool can use it.', '1 उपकरण इसे इस्तेमाल कर सकता है।')
      : L(`${suggestions.length} tools can use it.`, `${suggestions.length} उपकरण इसे इस्तेमाल कर सकते हैं।`)
  const message = `${heading}. ${howMany}`
  useEffect(() => {
    if (!stage || stage.id === seen.current) return
    seen.current = stage.id
    setProblem(null)
    box.current?.scrollIntoView({ block: 'nearest' })
    announce(message)
  }, [stage, message])

  const take = (files: File[], text = '') => tray.add(stageHomeInput(files, text))

  /** For phones, where nothing on the page takes a long press. */
  const paste = async () => {
    setProblem(null)
    try {
      const files: File[] = []
      if ('read' in navigator.clipboard) {
        for (const item of await navigator.clipboard.read()) {
          const type = item.types.find((name) => name.startsWith('image/'))
          if (type) files.push(new File([await item.getType(type)], `pasted.${type.split('/')[1]}`, { type }))
        }
      }
      const text = files.length ? '' : await navigator.clipboard.readText()
      if (files.length || text.trim()) take(files, text)
      else
        setProblem(
          L('There is nothing to paste yet. Copy something first.', 'पेस्ट करने को कुछ नहीं है। पहले कुछ कॉपी करें।'),
        )
    } catch {
      setProblem(
        L(
          'The browser did not let this page read what you copied. Allow it, or press Ctrl or ⌘ and V.',
          'ब्राउज़र ने कॉपी की हुई चीज़ पढ़ने नहीं दी। अनुमति दें, या Ctrl या ⌘ के साथ V दबाएँ।',
        ),
      )
    }
  }

  const open = async (tool: ToolMeta) => {
    if (!stage) return
    setHandoff({ ...(await payloadFor(tool, stage.files, pasted?.text)), from: 'home' })
    navigate(tool.path, { state: { handoff: Date.now() } })
  }

  if (!stage) {
    return (
      <section className="smart-drop" aria-label={t('home.drop')}>
        <DropZone
          accept="*/*"
          multiple
          compact
          sample={false}
          label={t('home.drop')}
          hint={t('home.dropHint')}
          onFiles={(incoming) => take(incoming)}
          actions={
            'clipboard' in navigator ? (
              <button type="button" className="btn" onClick={() => void paste()}>
                <ClipboardPaste size={16} aria-hidden="true" />
                {L('Paste', 'पेस्ट करें')}
              </button>
            ) : null
          }
        />
        <ErrorText>{problem}</ErrorText>
      </section>
    )
  }

  const inJobs = new Set(jobs.map((job) => job.tool))
  const choices: Choice[] = [
    ...jobs.flatMap((job) => {
      const tool = getTool(job.tool)
      return tool ? [{ tool, title: job.title[language], blurb: job.hint[language] }] : []
    }),
    ...suggestions.filter((tool) => !inJobs.has(tool.id)).map((tool) => ({ tool })),
  ]
  const shown = allFor === stage.id ? choices : choices.slice(0, jobs.length || SHOWN)
  return (
    <section ref={box} className="smart-drop" aria-label={heading}>
      <div className="suggest">
        <div className="suggest-head">
          <h2>{heading}</h2>
          <button type="button" className="btn btn-sm" onClick={clearHomeInput}>
            <X size={14} aria-hidden="true" />
            {t('home.clear')}
          </button>
        </div>
        {pasted ? (
          <p className="suggest-paste">
            {pasted.hex ? (
              <span className="suggest-swatch" style={{ background: pasted.hex }} aria-hidden="true" />
            ) : null}
            <code dir="auto">{glimpse(pasted.text)}</code>
            {pasted.ms ? (
              <span>
                {new Intl.DateTimeFormat(dateLocale(language), {
                  dateStyle: 'long',
                  timeStyle: 'medium',
                }).format(pasted.ms)}
              </span>
            ) : null}
          </p>
        ) : null}
        {suggestions.length ? (
          <div className="suggest-grid" id="home-suggestions">
            {shown.map(({ tool, title, blurb }) => (
              <button
                key={tool.id}
                type="button"
                className="suggest-item"
                style={{ '--cat': CATEGORY_META[tool.category].color } as CSSProperties}
                onClick={() => void open(tool)}
              >
                <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
                <span>
                  <strong>{title ?? toolText(language, tool).title}</strong>
                  <span>{blurb ?? toolText(language, tool).blurb}</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="muted">{t('home.noSuggestion')}</p>
        )}
        {shown.length < choices.length ? (
          <div className="home-more">
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={false}
              aria-controls="home-suggestions"
              onClick={() => setAllFor(stage.id)}
            >
              {t('home.showAll', { count: choices.length })}
              <ChevronDown size={15} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  )
}
