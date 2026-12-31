import { useId, useMemo, useState, type ReactNode } from 'react'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import {
  COLLECTED,
  OFFERS,
  emptyPrivacy,
  emptySite,
  emptyTerms,
  privacyDraft,
  termsDraft,
  type Collected,
  type DraftLanguage,
  type Offer,
  type PrivacyAnswers,
  type SiteAnswers,
  type TermsAnswers,
} from '../../lib/siteDrafts'

type Words = [en: string, hi: string]

const COLLECTED_TEXT: Record<Collected, { label: Words; ask: Words; example: Words }> = {
  contact: {
    label: ['A contact form', 'संपर्क फ़ॉर्म'],
    ask: ['What does the form ask for?', 'फ़ॉर्म में क्या पूछा जाता है?'],
    example: ['name, email address and message', 'नाम, ईमेल पता और संदेश'],
  },
  newsletter: {
    label: ['Newsletter sign-ups', 'न्यूज़लेटर साइन अप'],
    ask: ['How can people stop it?', 'लोग इसे कैसे बंद कर सकते हैं?'],
    example: ['use the unsubscribe link in any email', 'किसी भी ईमेल में दिया अनसब्सक्राइब लिंक दबाएँ'],
  },
  accounts: {
    label: ['Accounts or logins', 'खाते या लॉगिन'],
    ask: ['What do people give you to sign up?', 'साइन अप करने पर लोग क्या देते हैं?'],
    example: ['name and email address', 'नाम और ईमेल पता'],
  },
  orders: {
    label: ['Orders or payments', 'ऑर्डर या भुगतान'],
    ask: ['Who takes the payment?', 'भुगतान कौन लेता है?'],
    example: ['Razorpay', 'Razorpay'],
  },
  posts: {
    label: ['Comments, reviews or uploads', 'टिप्पणी, समीक्षा या अपलोड'],
    ask: ['What can people post?', 'लोग क्या डाल सकते हैं?'],
    example: ['comments and photos', 'टिप्पणियाँ और फ़ोटो'],
  },
  analytics: {
    label: ['Visitor statistics (analytics)', 'विज़िटर के आँकड़े (analytics)'],
    ask: ['Which service?', 'कौन सी सेवा?'],
    example: ['Google Analytics', 'Google Analytics'],
  },
  ads: {
    label: ['Adverts or ad tracking', 'विज्ञापन या विज्ञापन ट्रैकिंग'],
    ask: ['Which service?', 'कौन सी सेवा?'],
    example: ['Google AdSense', 'Google AdSense'],
  },
  embeds: {
    label: ['Videos, maps or posts from other sites', 'दूसरी साइटों के वीडियो, नक़्शे या पोस्ट'],
    ask: ['What, and from where?', 'क्या, और कहाँ से?'],
    example: ['YouTube videos and Google Maps', 'YouTube के वीडियो और Google Maps'],
  },
  logs: {
    label: [
      'Server logs. Most hosting companies keep them.',
      'सर्वर लॉग। ज़्यादातर होस्टिंग कंपनियाँ इन्हें रखती हैं।',
    ],
    ask: ['Which hosting company?', 'कौन सी होस्टिंग कंपनी?'],
    example: ['Hostinger', 'Hostinger'],
  },
}

const OFFER_TEXT: Record<Offer, Words> = {
  information: ['Articles or information', 'लेख या जानकारी'],
  shop: ['Things or services for sale', 'बिक्री के लिए चीज़ें या सेवाएँ'],
  tool: ['An online tool or app', 'ऑनलाइन टूल या ऐप'],
  posts: ['Visitors can post things', 'लोग ख़ुद कुछ डाल सकते हैं'],
  accounts: ['Visitors can have an account', 'लोग खाता बना सकते हैं'],
}

export function PolicyDrafts({ kind }: { kind: 'privacy' | 'terms' }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [site, setSite] = useState<SiteAnswers>(emptySite)
  const [privacy, setPrivacy] = useState(emptyPrivacy)
  const [terms, setTerms] = useState(emptyTerms)
  const [chosenLanguage, setChosenLanguage] = useState<DraftLanguage | null>(null)
  const { copied, copy } = useCopied()
  const [copyFailed, setCopyFailed] = useState(false)
  const draftId = useId()
  const draftLanguage = chosenLanguage ?? (language === 'hi' ? 'hi' : 'en')

  const draft = useMemo(() => {
    const today = new Date()
    return kind === 'privacy'
      ? privacyDraft({ ...site, ...privacy }, draftLanguage, today)
      : termsDraft({ ...site, ...terms }, draftLanguage, today)
  }, [kind, site, privacy, terms, draftLanguage])

  const setSiteField = (key: keyof SiteAnswers) => (value: string) => setSite((prev) => ({ ...prev, [key]: value }))

  const toggleCollected = (key: Collected, on: boolean) =>
    setPrivacy((prev) => {
      const collects = { ...prev.collects }
      if (on) collects[key] = ''
      else delete collects[key]
      return { ...prev, collects, nothing: on ? false : prev.nothing }
    })

  const toggleOffer = (key: Offer, on: boolean) =>
    setTerms((prev) => ({ ...prev, offers: on ? [...prev.offers, key] : prev.offers.filter((one) => one !== key) }))

  const collectsSomething = COLLECTED.some((key) => privacy.collects[key] !== undefined)

  return (
    <div className="split policy-split">
      <section className="panel" aria-label={L('About your site', 'आपकी साइट के बारे में')}>
        <TextField
          label={L('Your name or business', 'आपका या आपके कारोबार का नाम')}
          value={site.name}
          onChange={setSiteField('name')}
          placeholder="Northwind Studio"
        />
        <TextField
          label={L('Web address of the site', 'साइट का वेब पता')}
          value={site.site}
          onChange={setSiteField('site')}
          placeholder="https://example.com"
          inputMode="url"
        />
        <TextField
          label={L('Contact address', 'संपर्क पता')}
          value={site.email}
          onChange={setSiteField('email')}
          placeholder="hello@example.com"
          inputMode="email"
        />
        <TextField
          label={
            kind === 'privacy'
              ? L('Country you are based in', 'आप किस देश में हैं')
              : L('Country or state whose law applies', 'किस देश या राज्य का क़ानून लागू है')
          }
          value={site.country}
          onChange={setSiteField('country')}
          placeholder={L('India', 'भारत')}
        />

        {kind === 'privacy' ? (
          <>
            <fieldset className="policy-questions">
              <legend className="field-label">
                {L(
                  'What does your site collect? Tick everything it has.',
                  'आपकी साइट क्या लेती है? जो भी है, सब चुनें।',
                )}
              </legend>
              {COLLECTED.map((key) => {
                const { label, ask, example } = COLLECTED_TEXT[key]
                const detail = privacy.collects[key]
                return (
                  <div key={key}>
                    <Check checked={detail !== undefined} onChange={(on) => toggleCollected(key, on)}>
                      {L(...label)}
                    </Check>
                    {detail !== undefined ? (
                      <div className="policy-detail">
                        <TextField
                          label={L(...ask)}
                          value={detail}
                          placeholder={L(...example)}
                          onChange={(value) =>
                            setPrivacy((prev) => ({ ...prev, collects: { ...prev.collects, [key]: value } }))
                          }
                        />
                      </div>
                    ) : null}
                  </div>
                )
              })}
              <Check
                checked={privacy.nothing}
                disabled={collectsSomething}
                onChange={(nothing) => setPrivacy((prev) => ({ ...prev, nothing }))}
              >
                {L(
                  'It collects nothing: no forms, accounts, visitor statistics, adverts, server logs or content from other sites.',
                  'यह कुछ नहीं लेती: कोई फ़ॉर्म, खाता, विज़िटर के आँकड़े, विज्ञापन, सर्वर लॉग या दूसरी साइटों की सामग्री नहीं है।',
                )}
              </Check>
            </fieldset>
            <SelectField
              label={L('Does the site set cookies?', 'क्या साइट कुकी रखती है?')}
              value={privacy.cookies}
              onChange={(value) => setPrivacy((prev) => ({ ...prev, cookies: value as PrivacyAnswers['cookies'] }))}
              options={[
                ['', L('Not answered yet', 'अभी जवाब नहीं दिया')],
                ['none', L('No cookies', 'कोई कुकी नहीं')],
                ['needed', L('Only the ones it needs to work', 'सिर्फ़ वही जो चलने के लिए ज़रूरी हैं')],
                ['more', L('Also for statistics or adverts', 'आँकड़ों या विज्ञापनों के लिए भी')],
              ]}
            />
            {draft.conflicts.includes('cookies') ? (
              <ErrorText className="policy-note">
                {L(
                  'You said the site sets cookies for statistics or adverts, but neither is ticked above. Tick the ones it has, or change this answer. Until then the draft leaves it open.',
                  'आपने कहा कि साइट आँकड़ों या विज्ञापनों के लिए कुकी रखती है, पर ऊपर दोनों में से कुछ नहीं चुना है। जो है उसे चुनें, या यह जवाब बदलें। तब तक मसौदे में यह जगह ख़ाली रहेगी।',
                )}
              </ErrorText>
            ) : null}
            {collectsSomething ? (
              <>
                <SelectField
                  label={L('Who else receives the information?', 'यह जानकारी और किसे मिलती है?')}
                  value={privacy.shares}
                  onChange={(value) => setPrivacy((prev) => ({ ...prev, shares: value as PrivacyAnswers['shares'] }))}
                  options={[
                    ['', L('Not answered yet', 'अभी जवाब नहीं दिया')],
                    ['no', L('No one else', 'किसी और को नहीं')],
                    ['services', L('Companies that help run the site', 'साइट चलाने में मदद करने वाली कंपनियों को')],
                    ['sells', L('We sell or trade some of it', 'हम इसमें से कुछ बेचते या बदले में देते हैं')],
                  ]}
                />
                {draft.conflicts.includes('shares') ? (
                  <ErrorText className="policy-note">
                    {L(
                      'You ticked something another company takes part in: payments, statistics, adverts, server logs or content from other sites. That company usually receives visitor details, so “No one else” is left out of the draft.',
                      'आपने ऐसा कुछ चुना है जिसमें दूसरी कंपनी शामिल होती है: भुगतान, आँकड़े, विज्ञापन, सर्वर लॉग या दूसरी साइटों की सामग्री। उस कंपनी को अक्सर विज़िटर की जानकारी मिलती है, इसलिए “किसी और को नहीं” मसौदे में नहीं लिखा गया।',
                    )}
                  </ErrorText>
                ) : null}
                {privacy.shares === 'services' || privacy.shares === 'sells' ? (
                  <TextField
                    label={
                      privacy.shares === 'sells'
                        ? L('Who receives it, and how can people say no?', 'यह किसे मिलती है, और लोग मना कैसे करें?')
                        : L('Names of those companies', 'उन कंपनियों के नाम')
                    }
                    value={privacy.services}
                    onChange={(services) => setPrivacy((prev) => ({ ...prev, services }))}
                  />
                ) : null}
                <TextField
                  label={L('How long do you keep it?', 'आप इसे कब तक रखते हैं?')}
                  value={privacy.keeps}
                  onChange={(keeps) => setPrivacy((prev) => ({ ...prev, keeps }))}
                  placeholder={L('We delete messages after 12 months', 'हम संदेश 12 महीने बाद मिटा देते हैं')}
                />
              </>
            ) : null}
          </>
        ) : (
          <>
            <fieldset className="policy-questions">
              <legend className="field-label">
                {L('What does your site offer? Tick everything it has.', 'आपकी साइट पर क्या है? जो भी है, सब चुनें।')}
              </legend>
              {OFFERS.map((key) => (
                <Check key={key} checked={terms.offers.includes(key)} onChange={(on) => toggleOffer(key, on)}>
                  {L(...OFFER_TEXT[key])}
                </Check>
              ))}
            </fieldset>
            <SelectField
              label={L(
                'May visitors reuse your text and images?',
                'क्या लोग आपका टेक्स्ट और तस्वीरें इस्तेमाल कर सकते हैं?',
              )}
              value={terms.reuse}
              onChange={(value) => setTerms((prev) => ({ ...prev, reuse: value as TermsAnswers['reuse'] }))}
              options={[
                ['', L('Not answered yet', 'अभी जवाब नहीं दिया')],
                ['no', L('Only if they ask first', 'सिर्फ़ पूछने के बाद')],
                ['personal', L('For their own personal use', 'अपने निजी इस्तेमाल के लिए')],
                ['credit', L('Yes, if they credit us', 'हाँ, हमारा नाम देकर')],
              ]}
            />
          </>
        )}
      </section>

      <aside className="panel" aria-label={L('Your draft', 'आपका मसौदा')}>
        <Segmented
          label={L('Language of the draft', 'मसौदे की भाषा')}
          value={draftLanguage}
          options={[
            { value: 'en', label: 'English' },
            { value: 'hi', label: 'हिन्दी' },
          ]}
          onChange={setChosenLanguage}
        />
        {draft.text === null ? (
          <p role="status">
            {kind === 'privacy'
              ? L(
                  'Say what your site collects first. A privacy note has to match what the site really does.',
                  'पहले बताएँ कि आपकी साइट क्या लेती है। निजता सूचना वही कहे जो साइट सच में करती है।',
                )
              : L(
                  'Say what your site offers first, so the terms fit it.',
                  'पहले बताएँ कि आपकी साइट पर क्या है, ताकि शर्तें उससे मेल खाएँ।',
                )}
          </p>
        ) : (
          <>
            <div role="status">
              {draft.toDo.length ? (
                <div className="policy-todo">
                  <p>
                    {draft.toDo.length === 1
                      ? L(
                          'One place in square brackets still needs your answer:',
                          'चौकोर कोष्ठक में एक जगह आपका जवाब बाक़ी है:',
                        )
                      : L(
                          `${draft.toDo.length} places in square brackets still need your answer:`,
                          `चौकोर कोष्ठकों में ${draft.toDo.length} जगह आपका जवाब बाक़ी है:`,
                        )}
                  </p>
                  <ul>
                    {draft.toDo.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <label className="field-label" htmlFor={draftId}>
              {kind === 'privacy' ? L('Privacy note', 'निजता सूचना') : L('Terms of use', 'उपयोग की शर्तें')}
            </label>
            <textarea
              id={draftId}
              className="text-input policy-draft"
              rows={20}
              readOnly
              lang={draftLanguage}
              value={draft.text}
            />
            <p className="hint policy-note">
              {L(
                'This is a starting point, not legal advice. Check every line against what your site does, and have someone who knows the law where you are read it before you publish it.',
                'यह बस एक शुरुआत है, क़ानूनी सलाह नहीं। हर लाइन को अपनी साइट से मिलाएँ, और छापने से पहले अपने यहाँ का क़ानून जानने वाले किसी व्यक्ति से पढ़वाएँ।',
              )}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void copy(draft.text ?? '', 'draft').then((ok) => setCopyFailed(!ok))}
            >
              {copied === 'draft' ? L('Copied', 'कॉपी हो गया') : L('Copy the draft', 'मसौदा कॉपी करें')}
            </button>
            {copyFailed ? (
              <ErrorText>
                {L(
                  'The browser did not allow copying. Select the text and copy it yourself.',
                  'ब्राउज़र ने कॉपी नहीं करने दिया। टेक्स्ट चुनकर ख़ुद कॉपी करें।',
                )}
              </ErrorText>
            ) : null}
          </>
        )}
      </aside>
    </div>
  )
}

function Check({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="policy-check" data-disabled={disabled || undefined}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{children}</span>
    </label>
  )
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  inputMode?: 'url' | 'email'
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        value={value}
        placeholder={placeholder}
        inputMode={inputMode}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: [value: string, label: string][]
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}
