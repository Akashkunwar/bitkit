import { Link } from 'react-router-dom'
import { Globe, Info } from 'lucide-react'
import { DISCLAIMERS, OUTSIDE_NOTICES } from '../content/toolNotices'
import { useI18n } from '../lib/i18n'
import './toolNotice.css'

/** Under the title of a tool that can reach another site: what it contacts, with the full story one tap away. */
export function OutsideNotice({ toolId }: { toolId: string }) {
  const { language } = useI18n()
  const notice = OUTSIDE_NOTICES[toolId]
  if (!notice) return null
  return (
    <p className="tool-notice no-print">
      <Globe size={16} aria-hidden="true" />
      <span>
        {notice.text[language]}{' '}
        <Link to={`/privacy#connection-${notice.connection}`}>
          {language === 'hi' ? 'क्या भेजा जाता है' : 'What is sent'}
        </Link>
      </span>
    </p>
  )
}

/** Below a tool whose results people act on: money, health and agreements. */
export function Disclaimer({ toolId }: { toolId: string }) {
  const { language } = useI18n()
  const notice = DISCLAIMERS[toolId]
  if (!notice) return null
  return (
    <p className="tool-notice tool-disclaimer no-print">
      <Info size={16} aria-hidden="true" />
      <span>
        {notice.text[language]}{' '}
        <Link to={`/terms#${notice.section}`}>{language === 'hi' ? 'शर्तें पढ़ें' : 'Read the terms'}</Link>
      </span>
    </p>
  )
}
