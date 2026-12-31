import { Heart, Info } from 'lucide-react'
import { OWNER_FACTS, SOURCE_URL, isWebAddress } from '../../content/site'
import { useI18n } from '../../lib/i18n'
import { GAME_COUNT, TOOL_COUNT } from '../../registry'
import { RichText } from './RichText'
import { SitePage } from './SitePage'

export function About() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { operator, contactEmail, supportUrl } = OWNER_FACTS
  return (
    <SitePage
      icon={Info}
      badge={L('About', 'परिचय')}
      title={L('Small tools that work in your browser', 'छोटे टूल, जो आपके ब्राउज़र में चलते हैं')}
      lede={L(
        `BitKit is a free set of ${TOOL_COUNT - GAME_COUNT} tools and ${GAME_COUNT} games. Your files are never uploaded, because there is no server to upload them to.`,
        `BitKit ${TOOL_COUNT - GAME_COUNT} टूल और ${GAME_COUNT} गेम का मुफ़्त सेट है। आपकी फ़ाइलें कभी अपलोड नहीं होतीं, क्योंकि अपलोड करने के लिए कोई सर्वर है ही नहीं।`,
      )}
    >
      <section className="site-prose">
        <h2>{L('Why it exists', 'यह क्यों बना')}</h2>
        <p>
          {L(
            'Most small jobs, such as joining two PDFs or making a photo fit a form, mean handing your file to a website you know nothing about. A modern browser can do these jobs itself. BitKit puts them in one place, with no account and no ads.',
            'दो PDF जोड़ना हो या फ़ॉर्म के लिए फ़ोटो छोटी करनी हो, ज़्यादातर छोटे कामों में अपनी फ़ाइल किसी अनजान वेबसाइट को देनी पड़ती है। आज का ब्राउज़र ये काम खुद कर सकता है। BitKit ने इन्हें एक जगह रखा है, बिना अकाउंट और बिना विज्ञापन के।',
          )}
        </p>
        <p>
          <RichText
            text={L(
              'A few tools do contact another company, for example to download the model that cuts out a background. The [privacy page](/privacy) lists every one, and what that company can see.',
              'कुछ टूल दूसरी कंपनी से जुड़ते हैं, जैसे फ़ोटो का बैकग्राउंड हटाने वाला मॉडल डाउनलोड करने के लिए। [निजता पेज](/privacy) पर हर एक की सूची है, और यह भी कि वह कंपनी क्या देख सकती है।',
            )}
          />
        </p>
      </section>

      <section className="site-prose">
        <h2>{L('Who makes it', 'इसे कौन बनाता है')}</h2>
        {operator ? <p>{L(`BitKit is run by ${operator}.`, `BitKit को ${operator} चलाते हैं।`)}</p> : null}
        <p>
          <RichText
            text={L(
              `BitKit is made in the open. Anyone can read the [source code](${SOURCE_URL}) on GitHub, check what it does, and suggest a change.`,
              `BitKit खुले में बनता है। कोई भी GitHub पर इसका [सोर्स कोड](${SOURCE_URL}) पढ़ सकता है, देख सकता है कि यह क्या करता है, और बदलाव सुझा सकता है।`,
            )}
          />
        </p>
        <p>
          <RichText
            text={L(
              `The code is under the [MIT licence](${SOURCE_URL}/blob/main/LICENSE), so you may copy it, change it and run your own. It is built on work by many other people, who are all named on the [licences page](/licences).`,
              `कोड [MIT लाइसेंस](${SOURCE_URL}/blob/main/LICENSE) के तहत है, इसलिए आप इसे कॉपी कर सकते हैं, बदल सकते हैं और अपना चला सकते हैं। यह बहुत से दूसरे लोगों के काम पर बना है, और उन सबके नाम [लाइसेंस पेज](/licences) पर हैं।`,
            )}
          />
        </p>
      </section>

      <section className="site-prose">
        <h2>{L('Get in touch', 'संपर्क करें')}</h2>
        {contactEmail ? (
          <p>
            {L('Write to ', 'यहाँ लिखें: ')}
            <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
          </p>
        ) : null}
        <p>
          {L(
            'Use “Report a problem” or “Suggest a tool” at the foot of any page. You write a message, then send it on GitHub. That needs a free account, and what you send there is public, so leave out anything private.',
            'किसी भी पेज के नीचे “गड़बड़ी बताएँ” या “नया उपकरण सुझाएँ” दबाएँ। अपना संदेश लिखें, फिर उसे GitHub पर भेजें। उसके लिए मुफ़्त अकाउंट चाहिए। वहाँ भेजी बात सब देख सकते हैं, इसलिए कोई निजी बात न लिखें।',
          )}
        </p>
      </section>

      <section className="site-prose">
        <h2>{L('Help BitKit along', 'BitKit की मदद करें')}</h2>
        {isWebAddress(supportUrl) ? (
          <>
            <p>
              {L(
                'There are no ads and nothing is for sale. If BitKit saved you some time, you can chip in. Every tool stays free either way.',
                'यहाँ न विज्ञापन हैं, न कुछ बिकता है। अगर BitKit ने आपका समय बचाया हो, तो आप थोड़ा सहयोग कर सकते हैं। न करें, तब भी हर टूल मुफ़्त रहेगा।',
              )}
            </p>
            <p className="site-links">
              <a className="btn" href={supportUrl} target="_blank" rel="noreferrer noopener">
                <Heart size={16} aria-hidden="true" />
                {L('Support BitKit', 'BitKit को सहयोग दें')}
              </a>
            </p>
          </>
        ) : null}
        <ul>
          <li>
            {L(
              'Tell someone who still uploads their files to strangers.',
              'किसी ऐसे को बताएँ जो अब भी अपनी फ़ाइलें अनजान साइटों पर अपलोड करता है।',
            )}
          </li>
          <li>
            {L(
              'Report what is broken or confusing. A short note about what you tried is enough.',
              'जो खराब या उलझाने वाला लगे, बताएँ। आपने क्या करने की कोशिश की, इतना लिखना काफ़ी है।',
            )}
          </li>
          <li>
            <RichText
              text={L(
                'See what is planned on the [roadmap](/roadmap) and say what matters to you.',
                '[आगे की योजना](/roadmap) देखें और बताएँ कि आपके लिए क्या ज़रूरी है।',
              )}
            />
          </li>
        </ul>
      </section>
    </SitePage>
  )
}
