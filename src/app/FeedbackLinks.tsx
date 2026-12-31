import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { CodeXml, Lightbulb, MessageCircleWarning } from 'lucide-react'
import type { FeedbackKind } from '../lib/feedback'
import { EMBEDS } from '../lib/embeds'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import type { ToolMeta } from '../registry'
import './feedback.css'

const FeedbackDialog = lazy(() => import('./FeedbackDialog'))

/** At the foot of every page, already knowing which tool is open. */
export function FeedbackLinks({ tool }: { tool?: ToolMeta }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [open, setOpen] = useState<FeedbackKind | null>(null)
  const embed = tool && EMBEDS.find(({ toolId }) => toolId === tool.id)
  const about = tool ? { en: tool.title, shown: toolText(language, tool).title } : { en: 'BitKit', shown: 'BitKit' }

  return (
    <div className="feedback-links no-print">
      <button type="button" className="btn-ghost" onClick={() => setOpen('problem')}>
        <MessageCircleWarning size={16} aria-hidden="true" />
        {L('Report a problem', 'गड़बड़ी बताएँ')}
      </button>
      <button type="button" className="btn-ghost" onClick={() => setOpen('idea')}>
        <Lightbulb size={16} aria-hidden="true" />
        {L('Suggest a tool', 'नया उपकरण सुझाएँ')}
      </button>
      {embed ? (
        <Link className="btn-ghost" to={`/embed?calculator=${embed.slug}`}>
          <CodeXml size={16} aria-hidden="true" />
          {L('Put this on your website', 'इसे अपनी वेबसाइट पर लगाएँ')}
        </Link>
      ) : null}
      {open ? (
        <Suspense fallback={null}>
          <FeedbackDialog kind={open} about={about} onClose={() => setOpen(null)} />
        </Suspense>
      ) : null}
    </div>
  )
}
