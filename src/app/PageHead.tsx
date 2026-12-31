import { useEffect, useMemo, useRef } from 'react'
import { useI18n } from '../lib/i18n'
import { pageMeta } from '../lib/pageMeta'
import { writeHead } from '../lib/writeHead'

/**
 * Keeps the tab title, description and canonical address in step with the page
 * on screen. Render it before the page itself.
 */
export function PageHead({ pathname }: { pathname: string }) {
  const { language } = useI18n()
  const meta = useMemo(() => pageMeta(pathname, language), [pathname, language])
  const key = `${language} ${pathname}`
  const shown = useRef('')

  // The title is set twice on purpose. Timers and Live clock remember the title
  // they find when they open and put it back when they close. Setting it while
  // rendering means they remember their own page's title. Setting it again in an
  // effect, which runs after the old page has closed, undoes what they put back.
  if (shown.current !== key) {
    shown.current = key
    document.title = meta.title
  }

  useEffect(() => {
    document.title = meta.title
    writeHead(meta, language)
  }, [meta, language])

  return null
}
