import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, BookOpen } from 'lucide-react'
import { GUIDES } from '../../content/guides'
import { toolText } from '../../lib/hiTools'
import { useI18n } from '../../lib/i18n'
import { GUIDE_PAGES } from '../../lib/sitePages'
import { getTool } from '../../registry'
import { RichText } from './RichText'
import { SitePage } from './SitePage'

const MORE = 3

/** One guide, picked by the address. */
export function GuidePage() {
  const { pathname } = useLocation()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const slug = pathname.replace(/\/+$/, '').split('/').pop()
  const at = GUIDES.findIndex((entry) => entry.slug === slug)
  const guide = GUIDES[at]
  const page = GUIDE_PAGES.find((entry) => entry.path.endsWith(`/${slug}`))
  if (!guide || !page) return null

  const text = guide[language]
  const copy = language === 'hi' ? page.hi : page
  const main = getTool(guide.tools[0])
  const next = Array.from({ length: MORE }, (_, step) => GUIDES[(at + step + 1) % GUIDES.length].slug)
  return (
    <SitePage
      icon={BookOpen}
      badge={L('Guide', 'गाइड')}
      title={copy.title}
      lede={<RichText text={text.intro} />}
      updated={guide.updated}
    >
      {main ? (
        <p className="site-links">
          <Link className="btn btn-primary" to={main.path}>
            {L(`Open ${main.title}`, `${toolText('hi', main).title} खोलें`)}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </p>
      ) : null}
      <section className="site-prose">
        <h2>{L('Step by step', 'एक-एक कदम')}</h2>
        <ol className="guide-steps">
          {text.steps.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>
                <RichText text={step.text} />
              </p>
            </li>
          ))}
        </ol>
      </section>
      <section className="site-prose">
        <h2>{L('Tips', 'काम की बातें')}</h2>
        <ul>
          {text.tips.map((tip) => (
            <li key={tip}>
              <RichText text={tip} />
            </li>
          ))}
        </ul>
      </section>
      <section className="site-prose">
        <h2>{L('Questions', 'सवाल')}</h2>
        {text.questions.map(({ q, a }) => (
          <div key={q} className="site-qa">
            <h3>{q}</h3>
            <p>
              <RichText text={a} />
            </p>
          </div>
        ))}
      </section>
      <nav className="site-prose" aria-labelledby="more-guides">
        <h2 id="more-guides">{L('More guides', 'और गाइड')}</h2>
        <ul className="guide-more">
          {GUIDE_PAGES.filter((entry) => next.some((name) => entry.path.endsWith(`/${name}`))).map((entry) => (
            <li key={entry.path}>
              <Link to={entry.path}>{language === 'hi' ? entry.hi.title : entry.title}</Link>
            </li>
          ))}
          <li>
            <Link to="/guides">{L('All guides', 'सभी गाइड')}</Link>
          </li>
        </ul>
      </nav>
    </SitePage>
  )
}
