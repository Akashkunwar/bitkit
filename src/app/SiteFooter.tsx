import { Link } from 'react-router-dom'
import { SOURCE_URL } from '../content/site'
import { useI18n } from '../lib/i18n'
import './siteFooter.css'

const LINKS: { to: string; en: string; hi: string }[] = [
  { to: '/about', en: 'About', hi: 'परिचय' },
  { to: '/guides', en: 'Guides', hi: 'गाइड' },
  { to: '/whats-new', en: 'What’s new', hi: 'नया क्या है' },
  { to: '/roadmap', en: 'Roadmap', hi: 'आगे की योजना' },
  { to: '/embed', en: 'For your website', hi: 'आपकी वेबसाइट के लिए' },
  { to: '/privacy', en: 'Privacy', hi: 'निजता' },
  { to: '/terms', en: 'Terms', hi: 'शर्तें' },
  { to: '/licences', en: 'Licences', hi: 'लाइसेंस' },
]

/** The links at the foot of every page. */
export function SiteFooter() {
  const { language } = useI18n()
  const hi = language === 'hi'
  return (
    <footer className="site-foot no-print">
      <nav aria-label={hi ? 'BitKit के बारे में' : 'About BitKit'}>
        <ul>
          {LINKS.map((link) => (
            <li key={link.to}>
              <Link to={link.to}>{hi ? link.hi : link.en}</Link>
            </li>
          ))}
          <li>
            <a href={SOURCE_URL} target="_blank" rel="noreferrer noopener">
              {hi ? 'सोर्स कोड' : 'Source code'}
            </a>
          </li>
        </ul>
      </nav>
      <p>
        {hi
          ? 'मुफ़्त और ओपन सोर्स। आपकी फ़ाइलें कभी अपलोड नहीं होतीं।'
          : 'Free and open source. Your files are never uploaded.'}
      </p>
    </footer>
  )
}
