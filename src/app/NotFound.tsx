import { useMemo, type CSSProperties } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { House } from 'lucide-react'
import { CATEGORY_META, findTools, tools } from '../registry'
import { useI18n } from '../lib/i18n'
import { toolText } from '../lib/hiTools'
import { suggestSpellings } from '../lib/spelling'
import { ToolIcon } from '../components/ToolIcon'

/** Unknown routes: say so, and offer the tools the URL most likely meant. */
export function NotFound() {
  const { pathname } = useLocation()
  const { t, language } = useI18n()
  const suggestions = useMemo(() => {
    let path = pathname
    try {
      path = decodeURIComponent(pathname)
    } catch {
      /* a malformed escape; use the raw path */
    }
    // Search copes with a stray word, so an old or mistyped link still finds its tool.
    const words = path.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
    if (!words) return []
    const found = findTools(words).tools
    const [meant] = found.length ? [] : suggestSpellings(tools, words)
    return (meant ? findTools(meant).tools : found).slice(0, 6)
  }, [pathname])

  return (
    <section className="not-found">
      <p className="not-found-code" aria-hidden="true">
        404
      </p>
      <h1>{t('notFound.title')}</h1>
      <p className="lede">{t('notFound.body')}</p>
      <p className="not-found-path">
        <code>{pathname}</code>
      </p>
      <div className="row not-found-actions">
        <Link className="btn btn-primary" to="/">
          <House size={16} aria-hidden="true" />
          {t('notFound.home')}
        </Link>
      </div>
      {suggestions.length ? (
        <div className="suggest-grid not-found-list">
          {suggestions.map((tool) => (
            <Link
              key={tool.id}
              className="suggest-item"
              to={tool.path}
              style={{ '--cat': CATEGORY_META[tool.category].color } as CSSProperties}
            >
              <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
              <span>
                <strong>{toolText(language, tool).title}</strong>
                <span>{toolText(language, tool).blurb}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  )
}
