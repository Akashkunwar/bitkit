import { Link } from 'react-router-dom'
import { BookOpen } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { GUIDE_PAGES } from '../../lib/sitePages'
import { SitePage } from './SitePage'

/** The titles come with the app; the guides themselves load when one is opened. */
export function Guides() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <SitePage
      icon={BookOpen}
      badge={L('Guides', 'गाइड')}
      title={L('Short guides for common jobs', 'आम कामों के लिए छोटी गाइड')}
      lede={L(
        'Each one takes a couple of minutes to read and ends with the job done.',
        'हर गाइड दो-तीन मिनट में पढ़ी जाती है और अंत तक आपका काम हो जाता है।',
      )}
    >
      <ul className="site-cards">
        {GUIDE_PAGES.map((page) => {
          const copy = language === 'hi' ? page.hi : page
          return (
            <li key={page.path}>
              <Link className="site-card" to={page.path}>
                <strong>{copy.title}</strong>
                <span>{copy.description}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </SitePage>
  )
}
