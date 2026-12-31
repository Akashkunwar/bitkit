import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { loadPageHelp, type PageHelp as Help } from '../lib/pageHelp'
import { tapWords, useTouchWords } from '../lib/touchWords'
import { useTouch } from '../lib/useMedia'
import { HelpText } from './HelpText'
import { JobLinks } from './JobLinks'
import './pageHelp.css'

/**
 * The help at the foot of every tool page. It is fetched as it is about to come
 * into view, so opening a tool never waits for it. The words come from
 * src/content; the static page (src/prerender) shows the same ones.
 */
export function PageHelp({ toolId, path, title }: { toolId: string; path: string; title: string }) {
  const { language } = useI18n()
  const words = useTouchWords()
  const touch = useTouch()
  const place = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [shown, setShown] = useState<{ key: string; help: Help } | null>(null)
  const key = `${language} ${path}`

  useEffect(() => {
    const node = place.current
    if (!node || near) return undefined
    if (!('IntersectionObserver' in window)) {
      setNear(true)
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setNear(true),
      {
        rootMargin: '600px',
      },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [near])

  useEffect(() => {
    if (!near) return undefined
    let live = true
    void loadPageHelp(path, language).then((help) => {
      if (live && help) setShown({ key, help })
    })
    return () => {
      live = false
    }
  }, [near, path, language, key])

  // A game names keys as well as taps, so there only the clicks change.
  const say = (line: string) => (!shown?.help.game ? words(line) : touch ? tapWords(line, language) : line)

  return (
    <div ref={place} className="page-help no-print">
      <JobLinks toolId={toolId} path={path} />
      {shown?.key === key ? (
        <HelpText
          title={title}
          help={{
            ...shown.help,
            steps: shown.help.steps.map(say),
            rules: shown.help.rules?.map(say),
            tips: shown.help.tips?.map(say),
          }}
          language={language}
        />
      ) : null}
    </div>
  )
}
