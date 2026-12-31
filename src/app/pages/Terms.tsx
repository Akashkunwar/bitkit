import { Scale } from 'lucide-react'
import { OWNER_FACTS, SOURCE_URL } from '../../content/site'
import { TERMS_SECTIONS, TERMS_UPDATED } from '../../content/terms'
import { useI18n } from '../../lib/i18n'
import { RichText } from './RichText'
import { SitePage } from './SitePage'

export function Terms() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { operator, contactEmail, country } = OWNER_FACTS
  return (
    <SitePage
      icon={Scale}
      badge={L('Terms', 'शर्तें')}
      title={L('Terms of use', 'इस्तेमाल की शर्तें')}
      lede={L(
        'In short: BitKit is free, your files stay yours, results are estimates, and you should check anything that matters.',
        'थोड़े में: BitKit मुफ़्त है, आपकी फ़ाइलें आपकी हैं, नतीजे अनुमान हैं, और जो ज़रूरी हो उसे जाँच लें।',
      )}
      updated={TERMS_UPDATED}
    >
      {TERMS_SECTIONS.map((section) => (
        <section key={section.id} className="site-prose">
          <h2 id={section.id}>{section.title[language]}</h2>
          {section.body.map((text) => (
            <p key={text.en}>
              <RichText text={text[language]} />
            </p>
          ))}
          {section.list ? (
            <ul>
              {section.list.map((text) => (
                <li key={text.en}>{text[language]}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
      <section className="site-prose">
        <h2 id="contact">{L('Contact', 'संपर्क')}</h2>
        {operator ? <p>{L(`This site is run by ${operator}.`, `यह साइट ${operator} चलाते हैं।`)}</p> : null}
        {country ? (
          <p>{L(`These terms follow the law of ${country}.`, `इन शर्तों पर ${country} का क़ानून लागू होता है।`)}</p>
        ) : null}
        {contactEmail ? (
          <p>
            {L('Questions about these terms: ', 'इन शर्तों के बारे में सवाल: ')}
            <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
          </p>
        ) : (
          <p>
            <RichText
              text={L(
                `Ask a question about these terms [on GitHub](${SOURCE_URL}/issues). What you write there is public.`,
                `इन शर्तों के बारे में सवाल [GitHub पर](${SOURCE_URL}/issues) पूछें। वहाँ लिखी बात सब देख सकते हैं।`,
              )}
            />
          </p>
        )}
      </section>
    </SitePage>
  )
}
