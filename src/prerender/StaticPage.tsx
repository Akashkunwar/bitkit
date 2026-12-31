/**
 * The page a visitor, a search engine or a link preview gets before any
 * JavaScript has run. The app replaces all of it when it starts. Build time
 * only: nothing here is part of the app bundle.
 */
import type { ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Logo } from '../app/Brand'
import { SiteFooter } from '../app/SiteFooter'
import { ToolIntro } from '../app/ToolLoading'
import { HelpText } from '../components/HelpText'
import { JobLinks } from '../components/JobLinks'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { JOB_PAGES, jobText, type JobPage } from '../lib/jobPages'
import { localPath } from '../lib/localePath'
import { relatedTools } from '../lib/relatedTools'
import { gameSections } from '../catalog/gameGroups'
import {
  CATEGORIES,
  CATEGORY_META,
  categoryTools,
  GAME_COUNT,
  TOOL_COUNT,
  tools,
  type ToolCategory,
  type ToolMeta,
} from '../registry'
import { pageHelp } from './help'

const RELATED = 8

/** Words in the page's language, and links that stay in it. */
function useStatic() {
  const { language, t } = useI18n()
  return {
    language,
    t,
    L: (en: string, hi: string) => (language === 'hi' ? hi : en),
    to: (path: string) => localPath(language, path),
  }
}

function Brand() {
  const { to } = useStatic()
  return (
    <a className="brand" href={to('/')}>
      <Logo size={28} />
      <span className="brand-name">
        Bit<span>Kit</span>
      </span>
    </a>
  )
}

/** The app's own frame with its columns in place, so nothing moves sideways when the app takes over. */
export function StaticShell({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <div className="sidebar">
        <div className="sidebar-head">
          <Brand />
        </div>
      </div>
      <div className="main-col">
        <header className="topbar">
          <Brand />
        </header>
        <main className="main">{children}</main>
        <SiteFooter />
      </div>
    </div>
  )
}

function NeedsJavaScript() {
  const { L } = useStatic()
  return (
    <noscript>
      <p>
        {L(
          'BitKit runs in your browser, so it needs JavaScript. Turn it on for this site and reload the page.',
          'BitKit आपके ब्राउज़र में चलता है, इसलिए इसे JavaScript चाहिए। इस साइट के लिए उसे चालू करें और पेज फिर से लोड करें।',
        )}
      </p>
    </noscript>
  )
}

function PrivacyLink() {
  const { L, to } = useStatic()
  return <a href={to('/privacy')}>{L('How BitKit protects your privacy', 'BitKit आपकी निजता कैसे बचाता है')}</a>
}

function SiteLinks() {
  const { L, to } = useStatic()
  return (
    <p>
      <a href={to('/')}>{L('See all tools and games', 'सभी उपकरण और गेम देखें')}</a> · <PrivacyLink />
    </p>
  )
}

function ToolLinks({ tools: list }: { tools: ToolMeta[] }) {
  const { language, to } = useStatic()
  return (
    <ul>
      {list.map((tool) => {
        const { title, blurb } = toolText(language, tool)
        return (
          <li key={tool.id}>
            <a href={to(tool.path)}>{title}</a>: {blurb}
          </li>
        )
      })}
    </ul>
  )
}

/** A tool's page, or with `job` the page for one exact thing it does. */
export function StaticTool({ tool, job }: { tool: ToolMeta; job?: JobPage }) {
  const { language, L } = useStatic()
  const { title } = job ? jobText(language, job) : toolText(language, tool)
  return (
    <>
      <div className="page-wait">
        <ToolIntro tool={tool} job={job} as="h1" />
        <p className="page-wait-note static-wait">
          <span className="spinner" aria-hidden="true" />
          {L('Loading tool…', 'उपकरण खुल रहा है…')}
        </p>
        <NeedsJavaScript />
      </div>
      <div className="static-more">
        <JobLinks toolId={tool.id} path={job?.path ?? tool.path} />
        <HelpText title={title} help={pageHelp(tool, language, job)} language={language} />
        <section>
          <h2>{L('Related tools', 'मिलते-जुलते उपकरण')}</h2>
          <ToolLinks tools={[...(job ? [tool] : []), ...relatedTools(tool, RELATED)]} />
        </section>
        <SiteLinks />
      </div>
    </>
  )
}

/** A category's own page: its name, then every tool in it. */
export function StaticCategory({ category }: { category: ToolCategory }) {
  const { t, L } = useStatic()
  const { page } = CATEGORY_META[category]
  const list = categoryTools(category)
  return (
    <>
      <div className="page-wait">
        <h1 className="page-wait-title">{L(page.heading, page.hi.heading)}</h1>
        <p className="lede">{t(`categoryBlurb.${category}`)}</p>
        <NeedsJavaScript />
      </div>
      <div className="static-more">
        {category === 'Games' ? (
          gameSections(list).map(({ id, title, games }) => (
            <section key={id}>
              <h2>{L(title.en, title.hi)}</h2>
              <ToolLinks tools={games} />
            </section>
          ))
        ) : (
          <ToolLinks tools={list} />
        )}
        <SiteLinks />
      </div>
    </>
  )
}

export function StaticHome() {
  const { language, t, L, to } = useStatic()
  return (
    <>
      <div className="page-wait">
        <div className="page-wait-hero">
          <span className="hero-badge">
            <ShieldCheck size={15} aria-hidden="true" />
            {t('home.badge')}
          </span>
          <h1>
            {t('home.title').replace(t('home.titleAccent'), '')}
            <br />
            <span>{t('home.titleAccent')}</span>
          </h1>
          <p>{t('home.lede', { tools: TOOL_COUNT - GAME_COUNT, games: GAME_COUNT })}</p>
        </div>
        <NeedsJavaScript />
      </div>
      <div className="static-more">
        {CATEGORIES.map((category) => (
          <section key={category}>
            <h2>
              <a href={to(CATEGORY_META[category].path)}>{t(`category.${category}`)}</a>
            </h2>
            <p>{t(`categoryBlurb.${category}`)}</p>
            <ToolLinks tools={tools.filter((tool) => tool.category === category)} />
          </section>
        ))}
        <section>
          <h2>BitKit</h2>
          <ToolLinks tools={tools.filter((tool) => tool.category === 'Site')} />
        </section>
        <section>
          <h2>{L('Straight to one job', 'सीधे एक काम')}</h2>
          <ul>
            {JOB_PAGES.map((job) => (
              <li key={job.path}>
                <a href={to(job.path)}>{jobText(language, job).title}</a>
              </li>
            ))}
          </ul>
        </section>
        <p>
          <PrivacyLink />
        </p>
      </div>
    </>
  )
}

/** A calculator in a frame on another website, before it has started. */
export function StaticEmbed({ title, toolPath }: { title: string; toolPath: string }) {
  const { L, to } = useStatic()
  return (
    <main className="embed">
      <h1 className="embed-title">{title}</h1>
      <p className="embed-wait static-wait">
        <span className="spinner" aria-hidden="true" />
        {L('Loading…', 'खुल रहा है…')}
      </p>
      <NeedsJavaScript />
      <p>
        <a href={to(toolPath)} target="_blank" rel="noopener">
          {L('Open it on BitKit', 'BitKit पर खोलें')}
        </a>
      </p>
    </main>
  )
}

export function StaticNotFound() {
  const { t, L, to } = useStatic()
  return (
    <div className="page-wait">
      <h1 className="page-wait-title">{t('notFound.title')}</h1>
      <p className="lede">
        {L('The link may be old, or the page may have moved.', 'लिंक पुराना हो सकता है, या पेज कहीं और चला गया है।')}
      </p>
      <p>
        <a href={to('/')}>{t('notFound.home')}</a>
      </p>
    </div>
  )
}
