import { lazy, Suspense, useId, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Check, ChevronRight, Info, Link2, ShieldCheck, Star, X } from 'lucide-react'
import { DraftNotice } from './DraftNotice'
import { PageHelp } from './PageHelp'
import { PipelineBanner } from './PipelineBanner'
import { ToolIcon } from './ToolIcon'
import { Disclaimer, OutsideNotice } from './ToolNotice'
import { OUTSIDE_NOTICES } from '../content/toolNotices'
import { CATEGORY_META, toolForPath } from '../registry'
import { relatedTools } from '../lib/relatedTools'
import { usePins } from '../lib/usePins'
import { useCopied } from '../lib/useCopied'
import { useSeenTool } from '../lib/useSeenTool'
import { useEmbed } from '../lib/embedContext'
import { useTouchWords } from '../lib/touchWords'
import { useI18n } from '../lib/i18n'
import { toolText } from '../lib/hiTools'
import { jobForPath, jobText } from '../lib/jobPages'
import { dismissShareArrival, useCanShareInput, useShareArrival } from '../lib/shareLink'
import { WIDE_TOOLS } from '../lib/wideTools'
import './toolLayout.css'

const ShareLinkDialog = lazy(() => import('./ShareLinkDialog'))

type Props = {
  title: string
  lede?: string
  actions?: ReactNode
  children: ReactNode
}

/**
 * The frame every tool renders inside: breadcrumb, title, actions, the
 * pipeline banner when a pipeline is running, and related tools at the foot.
 *
 * On a phone the introduction folds away once a tool has been opened before,
 * so the tool itself starts higher up. The info button brings it back.
 *
 * The tool's registry entry is looked up from the route, so tools only pass
 * the copy they own and pick up icon, category, and shortcut for free.
 */
export function ToolLayout({ title, lede, actions, children }: Props) {
  const { pathname } = useLocation()
  const tool = toolForPath(pathname)
  const { isPinned, toggle } = usePins()
  const { copied, copy } = useCopied(1600)
  const { t, language } = useI18n()
  const pinned = tool ? isPinned(tool.id) : false
  const related = tool ? relatedTools(tool) : []
  const job = jobForPath(pathname)
  const heading = job ? jobText(language, job) : tool ? toolText(language, tool) : null
  const shownTitle = heading?.title ?? title
  const words = useTouchWords()
  const plainLede = (language === 'hi' || job) && heading ? heading.blurb : lede
  const shownLede = plainLede && words(plainLede)
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const ledeId = useId()
  const seen = useSeenTool(job ? pathname : tool?.id)
  const [ledeOpen, setLedeOpen] = useState(!seen)

  const canShareInput = useCanShareInput()
  const [sharing, setSharing] = useState(false)

  const embedded = useEmbed() !== null

  // In a frame on another site, src/app/EmbedPage.tsx draws the title and the foot.
  if (embedded) return <article className="tool-layout">{children}</article>

  return (
    <article className="tool-layout" data-wide={(tool && WIDE_TOOLS.has(tool.id)) || undefined}>
      <header className="tool-hero no-print" data-folded={!ledeOpen}>
        {tool ? (
          <nav className="crumbs" aria-label={L('Breadcrumb', 'आप यहाँ हैं')}>
            <Link to="/">{t('nav.home')}</Link>
            <ChevronRight size={14} aria-hidden="true" />
            {tool.category === 'Site' ? (
              <span>{shownTitle}</span>
            ) : (
              <Link to={CATEGORY_META[tool.category].path}>{t(`category.${tool.category}`)}</Link>
            )}
            {tool.category === 'Games' || OUTSIDE_NOTICES[tool.id] ? null : (
              <Link className="tool-private" to="/privacy">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>{L('Nothing is uploaded', 'कुछ अपलोड नहीं होता')}</span>
              </Link>
            )}
          </nav>
        ) : null}
        <div className="tool-hero-row">
          {tool ? <ToolIcon icon={tool.icon} category={tool.category} size="lg" /> : null}
          <div className="tool-hero-text">
            <h1>{shownTitle}</h1>
            {shownLede ? (
              <p className="lede" id={ledeId}>
                {shownLede}
              </p>
            ) : null}
          </div>
          {tool ? (
            <div className="tool-hero-actions">
              {tool.shortcut ? <kbd title={L('Keyboard shortcut', 'कीबोर्ड शॉर्टकट')}>{tool.shortcut}</kbd> : null}
              {seen && shownLede ? (
                <button
                  type="button"
                  className="icon-btn tool-hero-about"
                  aria-expanded={ledeOpen}
                  aria-controls={ledeId}
                  aria-label={L('What this does', 'यह क्या करता है')}
                  title={L('What this does', 'यह क्या करता है')}
                  onClick={() => setLedeOpen(!ledeOpen)}
                >
                  <Info size={17} aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                className="icon-btn"
                aria-pressed={pinned}
                aria-label={pinned ? `${t('nav.unpin')} ${shownTitle}` : `${t('nav.pin')} ${shownTitle}`}
                title={pinned ? t('nav.unpin') : t('nav.pin')}
                onClick={() => toggle(tool.id)}
              >
                <Star size={17} fill={pinned ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={copied ? t('nav.linkCopied') : t('nav.copyLink')}
                title={copied ? t('nav.linkCopied') : t('nav.copyLink')}
                aria-haspopup={canShareInput ? 'dialog' : undefined}
                onClick={() => (canShareInput ? setSharing(true) : void copy(window.location.href))}
              >
                {copied ? <Check size={17} aria-hidden="true" /> : <Link2 size={17} aria-hidden="true" />}
              </button>
            </div>
          ) : null}
        </div>
        {actions ? <div className="row">{actions}</div> : null}
      </header>
      {tool ? <OutsideNotice toolId={tool.id} /> : null}
      <PipelineBanner />
      <ShareArrivalNote path={pathname} />
      <DraftNotice />
      {children}
      {tool ? <Disclaimer toolId={tool.id} /> : null}
      {tool ? <PageHelp toolId={tool.id} path={job?.path ?? tool.path} title={shownTitle} /> : null}
      {related.length ? (
        <section className="related no-print" aria-labelledby="related-heading">
          <h2 id="related-heading">{t('tool.related', { tools: t(`categoryMany.${tool!.category}`) })}</h2>
          <div className="grid-tools">
            {related.map((other) => (
              <div key={other.id} className="tool-card">
                <Link className="tool-card-link" to={other.path}>
                  <ToolIcon icon={other.icon} category={other.category} />
                  <span className="tool-card-text">
                    <h3>{toolText(language, other).title}</h3>
                    <p>{toolText(language, other).blurb}</p>
                  </span>
                </Link>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {sharing ? (
        <Suspense fallback={null}>
          <ShareLinkDialog onClose={() => setSharing(false)} />
        </Suspense>
      ) : null}
    </article>
  )
}

/** Says that the text in the tool came with the link, or that the link was cut short on its way. */
function ShareArrivalNote({ path }: { path: string }) {
  const { language } = useI18n()
  const arrival = useShareArrival()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const here = arrival?.path === path ? arrival.state : null
  return (
    <div role="status" className="share-arrival no-print">
      {here ? (
        <p className={here === 'broken' ? 'banner warn' : 'banner'}>
          <span>
            {here === 'opened'
              ? L(
                  'The text and settings below came with the link you opened.',
                  'नीचे का टेक्स्ट और सेटिंग उसी लिंक के साथ आए हैं जो आपने खोला।',
                )
              : L(
                  'The link was damaged or cut short, so its text could not be read. Ask for it again.',
                  'लिंक अधूरा है या ख़राब है, इसलिए उसका टेक्स्ट नहीं खुला। इसे दोबारा मँगाएँ।',
                )}
          </span>
          <button
            type="button"
            className="icon-btn btn-ghost"
            aria-label={L('Close', 'बंद करें')}
            onClick={dismissShareArrival}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </p>
      ) : null}
    </div>
  )
}
