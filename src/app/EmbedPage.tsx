import { Suspense, useEffect, useRef, type MouseEvent } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { DownloadNameDialog } from '../components/DownloadNameDialog'
import { Disclaimer } from '../components/ToolNotice'
import { EmbedContext } from '../lib/embedContext'
import { EMBEDS, embedForPath, embedTitle, HEIGHT_MESSAGE, type Embed } from '../lib/embeds'
import { useI18n } from '../lib/i18n'
import { localPath } from '../lib/localePath'
import { getTool } from '../registry'
import { Announcer } from './Announcer'
import { Logo } from './Brand'
import { PageHead } from './PageHead'
import { ToolBoundary } from './ToolBoundary'
import './embed.css'

/** A link inside the frame opens beside the other site, which would otherwise lose its calculator. */
function openOutside(event: MouseEvent) {
  const link = (event.target as Element).closest?.('a[href]')
  if (!(link instanceof HTMLAnchorElement) || link.target === '_blank' || link.hasAttribute('download')) return
  if (!/^https?:$/.test(link.protocol)) return
  event.preventDefault()
  window.open(link.href, '_blank', 'noopener')
}

/** Tells the page around the frame how tall the calculator is. The number is all that is sent. */
function useHeightMessage() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = box.current
    if (!element || window.parent === window || typeof ResizeObserver === 'undefined') return
    let sent = 0
    const watch = new ResizeObserver(() => {
      const height = Math.ceil(element.getBoundingClientRect().height)
      if (height === sent) return
      sent = height
      window.parent.postMessage({ type: HEIGHT_MESSAGE, height }, '*')
    })
    watch.observe(element)
    return () => watch.disconnect()
  }, [])
  return box
}

function Calculator({ embed }: { embed: Embed }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pathname } = useLocation()
  const box = useHeightMessage()
  const tool = getTool(embed.toolId)
  if (!tool) return null
  const Tool = tool.component
  const title = embedTitle(embed, language)
  const full = `${localPath(language, tool.path)}${embed.mode ? `?mode=${embed.mode}` : ''}`

  return (
    <EmbedContext.Provider value={embed}>
      <div className="embed" ref={box} onClickCapture={openOutside}>
        <PageHead pathname={pathname} />
        <main>
          <h1 className="embed-title">{title}</h1>
          <ToolBoundary resetKey={embed.slug} toolTitle={embed.title} shownTitle={title}>
            <Suspense
              fallback={
                <p className="embed-wait" role="status">
                  <span className="spinner" aria-hidden="true" />
                  {L('Loading…', 'खुल रहा है…')}
                </p>
              }
            >
              <Tool />
              <Disclaimer toolId={tool.id} />
            </Suspense>
          </ToolBoundary>
        </main>
        <footer className="embed-foot">
          <a href={full} target="_blank" rel="noopener">
            <Logo size={20} />
            <span>{L('Made with BitKit', 'BitKit से बना')}</span>
          </a>
          <span>{L('What you type stays on your device.', 'आप जो लिखते हैं वह आपके डिवाइस पर ही रहता है।')}</span>
        </footer>
        <DownloadNameDialog />
        <Announcer />
      </div>
    </EmbedContext.Provider>
  )
}

/** One calculator without the rest of the site, for a frame on somebody else's page. */
export function EmbedPage() {
  const { language } = useI18n()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const embed = embedForPath(pathname)

  if (!embed) {
    return (
      <main className="embed" onClickCapture={openOutside}>
        <PageHead pathname={pathname} />
        <h1 className="embed-title">
          {language === 'hi' ? 'यह कैलकुलेटर नहीं मिला' : 'This calculator was not found'}
        </h1>
        <p>
          <a href={localPath(language, '/embed')}>
            {language === 'hi'
              ? `लगाए जा सकने वाले सभी ${EMBEDS.length} कैलकुलेटर देखें`
              : `See all ${EMBEDS.length} calculators for websites`}
          </a>
        </p>
      </main>
    )
  }

  if (embed.mode && params.get('mode') !== embed.mode) {
    const search = new URLSearchParams(params)
    search.set('mode', embed.mode)
    return <Navigate replace to={{ pathname, search: search.toString() }} />
  }
  return <Calculator key={embed.slug} embed={embed} />
}
