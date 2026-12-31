import { useSyncExternalStore } from 'react'
import { Globe, ShieldCheck } from 'lucide-react'
import { CHECK_NOTE, CHECK_STEPS, COUNT_NOTE, EXPERT_NOTE } from '../content/privacy'
import { useI18n } from '../lib/i18n'
import { onOutsideRequest, outsideRequests, type RequestCount } from '../lib/outsideRequests'
import { RichText } from './pages/RichText'
import { showNumber } from '../lib/numberStyle'

const NOTHING_YET = (): RequestCount | null => null

function Count() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const count = useSyncExternalStore<RequestCount | null>(onOutsideRequest, outsideRequests, NOTHING_YET)
  const quiet = count?.known && count.outside === 0
  return (
    <div className="privacy-count" data-quiet={quiet ? 'true' : undefined}>
      {/* The whole line is read out again when the number changes. */}
      <p className="privacy-count-line" role="status" aria-atomic="true">
        {quiet ? <ShieldCheck size={22} aria-hidden="true" /> : <Globe size={22} aria-hidden="true" />}
        {count && !count.known ? (
          <span>
            {L(
              'This browser does not keep a list of requests, so there is no count to show.',
              'यह ब्राउज़र अनुरोधों की सूची नहीं रखता, इसलिए यहाँ गिनती नहीं दिख सकती।',
            )}
          </span>
        ) : (
          <>
            <strong>{count ? showNumber(count.outside) : '…'}</strong>
            <span>
              {count?.outside === 1
                ? L('request to another site in this visit', 'अनुरोध इस बार दूसरी साइट को गया')
                : L('requests to other sites in this visit', 'अनुरोध इस बार दूसरी साइटों को गए')}
            </span>
          </>
        )}
      </p>
      {count?.hosts.length ? (
        <ul className="privacy-hosts">
          {count.hosts.map(({ host, count: times }) => (
            <li key={host}>
              <code>{host}</code> × {times}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="privacy-note">{COUNT_NOTE[language]}</p>
    </div>
  )
}

/** How anyone can check the promise without taking our word for it. */
export function PrivacyCheck() {
  const { language } = useI18n()
  return (
    <section className="privacy-section" aria-labelledby="check">
      <header className="privacy-section-head">
        <h2 id="check">{language === 'hi' ? 'खुद जाँचें' : 'Check it yourself'}</h2>
        <p>
          {language === 'hi'
            ? 'हमारी बात पर भरोसा करने की ज़रूरत नहीं। इसमें एक मिनट लगता है।'
            : 'You do not have to take our word for it. This takes a minute.'}
        </p>
      </header>
      <ol className="privacy-steps">
        {CHECK_STEPS.map((step) => (
          <li key={step.en}>
            <RichText text={step[language]} />
          </li>
        ))}
      </ol>
      <p className="privacy-note">{CHECK_NOTE[language]}</p>
      <Count />
      <p className="privacy-note">
        <RichText text={EXPERT_NOTE[language]} />
      </p>
    </section>
  )
}
