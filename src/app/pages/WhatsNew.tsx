import { Link } from 'react-router-dom'
import { History } from 'lucide-react'
import { newTools, RELEASES, type Release } from '../../content/changes'
import { toolText } from '../../lib/hiTools'
import { useI18n } from '../../lib/i18n'
import { getTool, tools, type ToolMeta } from '../../registry'
import { longDate } from './longDate'
import { RichText } from './RichText'
import { SitePage } from './SitePage'

/** More new tools than this fold away, so the changes stay easy to scan. */
const SHOWN = 12

function NewTools({ release }: { release: Release }) {
  const { language } = useI18n()
  const known = tools.map((tool) => tool.id)
  const list = newTools(release, known)
    .map((id) => getTool(id))
    .filter((tool): tool is ToolMeta => Boolean(tool))
  if (!list.length) return null
  const links = (
    <ul className="change-tools">
      {list.map((tool) => (
        <li key={tool.id}>
          <Link to={tool.path}>{toolText(language, tool).title}</Link>
        </li>
      ))}
    </ul>
  )
  if (list.length <= SHOWN)
    return (
      <>
        <h3>{language === 'hi' ? 'नए टूल' : 'New tools'}</h3>
        {links}
      </>
    )
  return (
    <details className="change-more">
      <summary>{language === 'hi' ? `सभी ${list.length} नए टूल देखें` : `See all ${list.length} new tools`}</summary>
      {links}
    </details>
  )
}

export function WhatsNew() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <SitePage
      icon={History}
      badge={L('What’s new', 'नया क्या है')}
      title={L('What’s new in BitKit', 'BitKit में नया क्या है')}
      lede={
        <RichText
          text={L(
            'New tools and changes, newest first. What comes next is on the [roadmap](/roadmap).',
            'नए टूल और बदलाव, सबसे नए पहले। आगे क्या आएगा, वह [आगे की योजना](/roadmap) में है।',
          )}
        />
      }
    >
      <ol className="change-list">
        {RELEASES.map((release) => (
          <li key={release.date} className="change site-prose">
            <time dateTime={release.date}>{longDate(release.date, language)}</time>
            <h2>{release.title[language]}</h2>
            {release.intro ? (
              <p>
                <RichText text={release.intro[language]} />
              </p>
            ) : null}
            {release.changes ? (
              <ul>
                {release.changes.map((change) => (
                  <li key={change.en}>
                    <RichText text={change[language]} />
                  </li>
                ))}
              </ul>
            ) : null}
            <NewTools release={release} />
          </li>
        ))}
      </ol>
    </SitePage>
  )
}
