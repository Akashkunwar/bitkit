import { useEffect, useRef, useState } from 'react'
import { Check, CodeXml, Copy } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { embedAddress, embedCode, EMBEDS, embedTitle, HEIGHT_MESSAGE, type EmbedTheme } from '../../lib/embeds'
import { useI18n, type Language } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import { getTool } from '../../registry'
import { RichText } from './RichText'
import { SitePage } from './SitePage'
import './embedHelp.css'

const SLUGS = EMBEDS.map(({ slug }) => slug)

export function EmbedHelp() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [slug, setSlug] = useQueryMode(SLUGS, SLUGS[0], 'calculator')
  const [frameLanguage, setFrameLanguage] = useState<Language>(language)
  const [theme, setTheme] = useState<EmbedTheme>('light')
  const [fit, setFit] = useState(true)
  const { copied, copy } = useCopied(2000)
  const [failed, setFailed] = useState(false)

  // The static page is written before anyone knows which address it will be read at.
  const [site, setSite] = useState<string | null>(null)
  useEffect(() => setSite(window.location.origin), [])

  const embed = EMBEDS.find((item) => item.slug === slug) ?? EMBEDS[0]
  const choice = { embed, language: frameLanguage, theme, fit }
  const code = site ? embedCode(choice, site, getTool(embed.toolId)?.path ?? '/') : ''

  // The preview follows its own height the way the pasted code does.
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(embed.height)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data?.type !== HEIGHT_MESSAGE) return
      const next = Number(event.data.height)
      if (next > 0) setHeight(next)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  return (
    <SitePage
      icon={CodeXml}
      badge={L('For your website', 'आपकी वेबसाइट के लिए')}
      title={L('Put a calculator on your own site', 'कैलकुलेटर अपनी साइट पर लगाएँ')}
      lede={L(
        'Pick a calculator, copy the code and paste it into your page. It is free for any site, and needs no account.',
        'कैलकुलेटर चुनें, कोड कॉपी करें और अपने पेज में चिपकाएँ। हर साइट के लिए मुफ़्त है, और अकाउंट नहीं चाहिए।',
      )}
    >
      <section className="site-prose embed-help" aria-label={L('Make the code', 'कोड बनाएँ')}>
        <label className="field">
          <span>{L('Calculator', 'कैलकुलेटर')}</span>
          <select className="text-input" value={embed.slug} onChange={(event) => setSlug(event.target.value)}>
            {EMBEDS.map((item) => (
              <option key={item.slug} value={item.slug}>
                {embedTitle(item, language)}
              </option>
            ))}
          </select>
        </label>
        <div className="embed-help-row">
          <Segmented
            label={L('Language', 'भाषा')}
            value={frameLanguage}
            options={[
              { value: 'en', label: 'English' },
              { value: 'hi', label: 'हिन्दी' },
            ]}
            onChange={setFrameLanguage}
          />
          <Segmented
            label={L('Colours', 'रंग')}
            value={theme}
            options={[
              { value: 'light', label: L('Light', 'हल्का') },
              { value: 'dark', label: L('Dark', 'गहरा') },
              { value: 'auto', label: L('Match the visitor', 'विज़िटर के अनुसार') },
            ]}
            onChange={setTheme}
          />
        </div>
        <label className="embed-help-fit">
          <input type="checkbox" checked={fit} onChange={(event) => setFit(event.target.checked)} />
          <span>
            {L(
              'Fit the height by itself. This adds a short script. Turn it off if your site does not allow scripts.',
              'ऊँचाई अपने आप ठीक करें। इससे एक छोटी स्क्रिप्ट जुड़ती है। आपकी साइट पर स्क्रिप्ट की इजाज़त न हो तो इसे बंद करें।',
            )}
          </span>
        </label>
        <label className="field">
          <span>{L('Code for your page', 'आपके पेज के लिए कोड')}</span>
          <textarea
            className="text-input embed-help-code"
            readOnly
            rows={fit ? 9 : 4}
            spellCheck={false}
            value={code}
            onFocus={(event) => event.target.select()}
          />
        </label>
        <p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!code}
            onClick={() => void copy(code).then((ok) => setFailed(!ok))}
          >
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copied ? L('Copied', 'कॉपी हो गया') : L('Copy the code', 'कोड कॉपी करें')}
          </button>
        </p>
        <p className="visually-hidden" role="status">
          {copied ? L('Copied', 'कॉपी हो गया') : ''}
        </p>
        {failed ? (
          <p className="status-bad" role="alert">
            {L(
              'The browser did not allow copying. Select the code and copy it yourself.',
              'ब्राउज़र ने कॉपी नहीं करने दिया। कोड चुनकर खुद कॉपी करें।',
            )}
          </p>
        ) : null}
      </section>

      <section className="site-prose">
        <h2>{L('How it will look', 'यह ऐसा दिखेगा')}</h2>
        {site ? (
          <iframe
            ref={frame}
            key={embedAddress(choice, site)}
            className="embed-help-frame"
            src={embedAddress(choice, site)}
            title={embedTitle(embed, frameLanguage)}
            height={fit ? height : embed.height}
          />
        ) : null}
      </section>

      <section className="site-prose">
        <h2>{L('Good to know', 'जान लें')}</h2>
        <ul>
          <li>
            {L(
              'Please keep the line that says where the calculator comes from. The link is how BitKit is found, and all we ask in return.',
              'कैलकुलेटर कहाँ से आया, यह बताने वाली लाइन कृपया रहने दें। लोग BitKit तक उसी लिंक से पहुँचते हैं, और बदले में हम बस इतना चाहते हैं।',
            )}
          </li>
          <li>
            {L(
              'The sums are done in your visitor’s browser. BitKit does not see what they type, and neither do you. There are no ads and no trackers in the frame.',
              'हिसाब आपके विज़िटर के ब्राउज़र में होता है। वह क्या लिखता है, यह न BitKit देखता है, न आप। फ़्रेम में न विज्ञापन हैं, न ट्रैकर।',
            )}
          </li>
          <li>
            <RichText
              text={L(
                'The frame loads from this site, so our host sees a normal web request from your visitor, with the address of your site. The [privacy page](/privacy#connection-embed) says what that contains. You may want to mention it in your own privacy notes.',
                'फ़्रेम इस साइट से लोड होता है, इसलिए हमारे होस्ट को आपके विज़िटर का एक सामान्य वेब अनुरोध दिखता है, जिसमें आपकी साइट का पता होता है। उसमें क्या होता है, यह [निजता पेज](/privacy#connection-embed) पर लिखा है। चाहें तो अपनी निजता नीति में इसका ज़िक्र करें।',
              )}
            />
          </li>
          <li>
            {L(
              'Calculators get better without any work from you, because the frame always shows the newest version.',
              'कैलकुलेटर अपने आप बेहतर होते रहते हैं, क्योंकि फ़्रेम हमेशा सबसे नया रूप दिखाता है।',
            )}
          </li>
          <li>
            <RichText
              text={L(
                'Results are estimates. The [terms](/terms#estimates) apply on your site too.',
                'नतीजे अनुमान हैं। [शर्तें](/terms#estimates) आपकी साइट पर भी लागू हैं।',
              )}
            />
          </li>
          <li>
            {L(
              'Only these calculators can be shown on other sites. The rest of BitKit refuses to open in a frame, to keep people’s files safe.',
              'दूसरी साइटों पर सिर्फ़ यही कैलकुलेटर दिख सकते हैं। लोगों की फ़ाइलें सुरक्षित रखने के लिए बाकी BitKit फ़्रेम में नहीं खुलता।',
            )}
          </li>
        </ul>
      </section>
    </SitePage>
  )
}
