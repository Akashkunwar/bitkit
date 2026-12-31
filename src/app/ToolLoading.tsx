import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ToolIcon } from '../components/ToolIcon'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { jobText, type JobPage } from '../lib/jobPages'
import { hasSeenTool } from '../lib/useSeenTool'
import { CATEGORY_META, type ToolMeta } from '../registry'
import './pageWait.css'

type IntroProps = {
  tool: ToolMeta
  /** Set on a page for one exact job, which has its own name. */
  job?: JobPage
  /** The static page is a real page and needs an h1; a loading state should not announce one. */
  as?: 'h1' | 'p'
}

/** A tool's place, icon, name and purpose, laid out as ToolLayout has them once it has loaded. */
export function ToolIntro({ tool, job, as: Title = 'p' }: IntroProps) {
  const { language, t } = useI18n()
  const copy = job ? jobText(language, job) : toolText(language, tool)
  return (
    <div className="page-wait-head">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">{t('nav.home')}</Link>
        <ChevronRight size={14} aria-hidden="true" />
        {tool.category === 'Site' ? (
          <span>{copy.title}</span>
        ) : (
          <Link to={CATEGORY_META[tool.category].path}>{t(`category.${tool.category}`)}</Link>
        )}
      </nav>
      <div className="page-wait-row">
        <ToolIcon icon={tool.icon} category={tool.category} size="lg" />
        <div className="page-wait-text">
          <Title className="page-wait-title">{copy.title}</Title>
          <p className="lede">{copy.blurb}</p>
        </div>
      </div>
    </div>
  )
}

const COPY = {
  en: { tool: 'Loading tool…', page: 'Loading page…' },
  hi: { tool: 'उपकरण खुल रहा है…', page: 'पेज खुल रहा है…' },
}

/** Holds a tool's place while its code loads, so the page does not go blank and then jump. */
export function ToolLoading({ tool, job }: { tool?: ToolMeta; job?: JobPage }) {
  const { language } = useI18n()
  return (
    <div className="page-wait" data-folded={hasSeenTool(job?.path ?? tool?.id)}>
      {tool ? <ToolIntro tool={tool} job={job} /> : null}
      <p className="page-wait-note" role="status">
        <span className="spinner" aria-hidden="true" />
        {tool ? COPY[language].tool : COPY[language].page}
      </p>
    </div>
  )
}
