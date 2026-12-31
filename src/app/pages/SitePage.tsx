import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { longDate } from './longDate'
import './pages.css'

type Props = {
  icon: LucideIcon
  /** The page's short name, above its heading. */
  badge: string
  title: string
  lede?: ReactNode
  /** The day the text last changed, as YYYY-MM-DD. */
  updated?: string
  children: ReactNode
}

/** The frame shared by the pages that are for reading: About, Terms, Guides and the like. */
export function SitePage({ icon: Icon, badge, title, lede, updated, children }: Props) {
  const { language } = useI18n()
  return (
    <article className="site-page">
      <header className="site-page-head">
        <p className="site-page-badge">
          <Icon size={15} aria-hidden="true" />
          {badge}
        </p>
        <h1>{title}</h1>
        {lede ? <p className="lede">{lede}</p> : null}
        {updated ? (
          <p className="site-page-date">
            {language === 'hi' ? 'आख़िरी बदलाव: ' : 'Last updated '}
            <time dateTime={updated}>{longDate(updated, language)}</time>
          </p>
        ) : null}
      </header>
      {children}
      <p className="site-page-back">
        <Link className="btn" to="/">
          {language === 'hi' ? 'सभी टूल पर वापस' : 'Back to all tools'}
        </Link>
      </p>
    </article>
  )
}
