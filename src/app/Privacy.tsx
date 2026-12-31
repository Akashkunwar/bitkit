import { Link } from 'react-router-dom'
import { Camera, ClipboardPaste, CloudDownload, Database, ShieldCheck, Stamp, UserX } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { getTool } from '../registry'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import type { Language } from '../lib/i18n'
import { OUTSIDE_CONNECTIONS } from '../lib/outsideConnections'
import type { Copy, OutsideConnection } from '../lib/outsideConnections'
import { CONTACT, HOSTING, NEVER_ASKED, PERMISSIONS, PRIVACY_UPDATED } from '../content/privacy'
import { OWNER_FACTS } from '../content/site'
import { PrivacyCheck } from './PrivacyCheck'
import { longDate } from './pages/longDate'
import { RichText } from './pages/RichText'
import './privacy.css'

const POINTS: { icon: LucideIcon; text: Copy }[] = [
  {
    icon: UserX,
    text: {
      en: 'No accounts, no analytics, and no uploads of your files.',
      hi: 'न अकाउंट, न एनालिटिक्स, और आपकी फ़ाइलें अपलोड नहीं होतीं।',
    },
  },
  {
    icon: Database,
    text: {
      en: 'Notes and settings are saved in this browser, on this device. That is not a backup, so export what matters. Text you type in some tools is kept until you close the tab, so a refresh does not lose it. Finished files and text are kept for a day only if you switch on Recent results.',
      hi: 'नोट और सेटिंग इसी डिवाइस के इसी ब्राउज़र में सेव होते हैं। यह बैकअप नहीं है, इसलिए ज़रूरी चीज़ें एक्सपोर्ट कर लें। कुछ टूल में लिखा टेक्स्ट टैब बंद करने तक रहता है, ताकि पेज रीफ़्रेश होने पर वह न खोए। तैयार फ़ाइलें और टेक्स्ट एक दिन के लिए तभी रखे जाते हैं जब आप “हाल के नतीजे” चालू करें।',
    },
  },
  {
    icon: ClipboardPaste,
    text: {
      en: 'Paste works only while this tab is in front. The site cannot write to a folder you have not chosen.',
      hi: 'पेस्ट तभी काम करता है जब यह टैब सामने हो। साइट ऐसे फ़ोल्डर में नहीं लिख सकती जो आपने नहीं चुना।',
    },
  },
  {
    icon: Camera,
    text: {
      en: 'The camera, microphone and screen are used only by the tools listed below, after you press a button and your browser asks you. BitKit does not send the picture or sound anywhere.',
      hi: 'कैमरा, माइक्रोफ़ोन और स्क्रीन सिर्फ़ नीचे लिखे टूल इस्तेमाल करते हैं, और तभी जब आप बटन दबाएँ और ब्राउज़र आपसे पूछ ले। BitKit तस्वीर या आवाज़ कहीं नहीं भेजता।',
    },
  },
  {
    icon: Stamp,
    text: {
      en: 'BitKit does not remove SynthID or other marks that show where a picture came from, and does not claim to beat AI detectors.',
      hi: 'BitKit SynthID या तस्वीर का स्रोत बताने वाले दूसरे निशान नहीं हटाता, और AI पहचानने वाले टूल को चकमा देने का दावा नहीं करता।',
    },
  },
  {
    icon: CloudDownload,
    text: {
      en: 'A few tools connect to other companies, for example to download the model that cuts out a background. Each one is listed below, with what the company can see and when.',
      hi: 'कुछ टूल दूसरी कंपनियों से जुड़ते हैं, जैसे फ़ोटो का बैकग्राउंड हटाने वाला मॉडल डाउनलोड करने के लिए। नीचे हर एक की सूची है: कंपनी क्या देख सकती है और कब।',
    },
  },
]

/** What each tool asks the browser to allow. */
function Permissions({ language }: { language: Language }) {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <section className="privacy-section" aria-labelledby="permissions">
      <header className="privacy-section-head">
        <h2 id="permissions">{L('What tools may ask for', 'टूल क्या माँग सकते हैं')}</h2>
        <p>
          {L(
            'Your browser asks you each time or remembers your answer. Say no and the rest of BitKit still works.',
            'ब्राउज़र हर बार आपसे पूछता है या आपका जवाब याद रखता है। मना करने पर भी बाकी BitKit चलता रहता है।',
          )}{' '}
          {NEVER_ASKED[language]}
        </p>
      </header>
      <ul className="privacy-list">
        {PERMISSIONS.map(({ id, title, tools, also, note }) => (
          <li key={id}>
            <h3>{title[language]}</h3>
            <dl className="privacy-facts">
              <dt>{L('Asked by', 'कौन माँगता है')}</dt>
              <dd>
                {tools.length ? (
                  <ul className="privacy-tools">
                    {tools.map((toolId) => {
                      const tool = getTool(toolId)
                      return tool ? (
                        <li key={toolId}>
                          <Link to={tool.path}>{toolText(language, tool).title}</Link>
                        </li>
                      ) : null
                    })}
                  </ul>
                ) : null}
                {also ? <p>{also[language]}</p> : null}
              </dd>
              <dt>{L('What happens', 'क्या होता है')}</dt>
              <dd>
                <RichText text={note[language]} />
              </dd>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Who sees the web requests, and who to ask. The owner's name and address appear once they are in site.ts. */
function HostingAndContact({ language }: { language: Language }) {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { operator, contactEmail } = OWNER_FACTS
  return (
    <>
      <section className="privacy-section" aria-labelledby="hosting">
        <h2 id="hosting">{L('Where the site is kept', 'साइट कहाँ रखी है')}</h2>
        {HOSTING.map((text) => (
          <p key={text.en}>
            <RichText text={text[language]} />
          </p>
        ))}
      </section>
      <section className="privacy-section" aria-labelledby="contact">
        <h2 id="contact">{L('Questions and contact', 'सवाल और संपर्क')}</h2>
        {operator ? <p>{L(`BitKit is run by ${operator}.`, `BitKit को ${operator} चलाते हैं।`)}</p> : null}
        {contactEmail ? (
          <p>
            {L('Write to ', 'यहाँ लिखें: ')}
            <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
          </p>
        ) : null}
        {CONTACT.map((text) => (
          <p key={text.en}>
            <RichText text={text[language]} />
          </p>
        ))}
      </section>
    </>
  )
}

function ConnectionName({ item, language }: { item: OutsideConnection; language: Language }) {
  const tool = item.toolId ? getTool(item.toolId) : undefined
  if (!tool) return <h4>{item.name?.[language]}</h4>
  return (
    <h4>
      <Link to={tool.path}>{toolText(language, tool).title}</Link>
      {item.name ? `: ${item.name[language]}` : null}
    </h4>
  )
}

function Connection({ item, language }: { item: OutsideConnection; language: Language }) {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <li id={`connection-${item.id}`}>
      <ConnectionName item={item} language={language} />
      <dl className="privacy-facts">
        <dt>{L('Connects to', 'किससे जुड़ता है')}</dt>
        <dd>
          {item.hosts.length ? (
            <ul className="privacy-hosts">
              {item.hosts.map(({ host, owner }) => (
                <li key={host}>
                  <code>{host}</code> ({owner})
                </li>
              ))}
            </ul>
          ) : null}
          {item.who?.[language]}
        </dd>
        <dt>{L('It can see', 'क्या देख सकता है')}</dt>
        <dd>{item.receives[language]}</dd>
        <dt>{L('When', 'कब')}</dt>
        <dd>{item.when[language]}</dd>
      </dl>
      {item.note ? <p className="privacy-note">{item.note[language]}</p> : null}
    </li>
  )
}

export function Privacy() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <article className="privacy-page">
      <header className="privacy-head">
        <span className="hero-badge">
          <ShieldCheck size={15} aria-hidden="true" />
          {L('Privacy', 'निजता')}
        </span>
        <h1>{L('Your files are never uploaded.', 'आपकी फ़ाइलें कभी अपलोड नहीं होतीं।')}</h1>
        <p className="lede">
          {L(
            'BitKit has no server for your content. Pictures, documents and notes are opened and changed inside this browser. Some features do connect to other companies, and this page lists every one.',
            'BitKit के पास आपकी सामग्री के लिए कोई सर्वर नहीं है। तस्वीरें, दस्तावेज़ और नोट इसी ब्राउज़र में खुलते और बदलते हैं। कुछ सुविधाएँ दूसरी कंपनियों से जुड़ती हैं, और यह पेज हर एक की सूची देता है।',
          )}
        </p>
        <p className="privacy-date">
          {L('Last updated ', 'आख़िरी बदलाव: ')}
          <time dateTime={PRIVACY_UPDATED}>{longDate(PRIVACY_UPDATED, language)}</time>
        </p>
      </header>
      <ul className="privacy-points">
        {POINTS.map(({ icon: Icon, text }) => (
          <li key={text.en}>
            <span className="privacy-point-icon" aria-hidden="true">
              <Icon size={17} />
            </span>
            <p>{text[language]}</p>
          </li>
        ))}
      </ul>
      <PrivacyCheck />
      <Permissions language={language} />
      <section className="privacy-connections" aria-labelledby="outside-connections">
        <header className="privacy-section-head">
          <h2 id="outside-connections">{L('Every outside connection', 'बाहर का हर कनेक्शन')}</h2>
          <p>
            {L(
              'Most tools connect to nobody. These are the ones that do. As with any website, a company you connect to can see your IP address and which browser you use.',
              'ज़्यादातर टूल किसी से नहीं जुड़ते। जो जुड़ते हैं वे ये हैं। किसी भी वेबसाइट की तरह, आप जिस कंपनी से जुड़ते हैं वह आपका IP पता और ब्राउज़र देख सकती है।',
            )}
          </p>
        </header>
        {OUTSIDE_CONNECTIONS.map((group) => (
          <section key={group.id} className="privacy-group" aria-labelledby={`outside-${group.id}`}>
            <header className="privacy-section-head">
              <h3 id={`outside-${group.id}`}>{group.title[language]}</h3>
              <p>{group.intro[language]}</p>
            </header>
            <ul className="privacy-list">
              {group.items.map((item) => (
                <Connection key={item.id} item={item} language={language} />
              ))}
            </ul>
          </section>
        ))}
      </section>
      <HostingAndContact language={language} />
      <p className="privacy-foot">
        <Link className="btn" to="/">
          {L('Back to all tools', 'सभी टूल पर वापस')}
        </Link>
      </p>
    </article>
  )
}
