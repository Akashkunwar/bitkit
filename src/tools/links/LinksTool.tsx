import { useMemo, useState } from 'react'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { triggerDownload } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { icsEvent, utmLink, vcard, whatsappLink } from '../../lib/links'
import { localZone } from '../../lib/meeting'
import { callingCode, CALLING_CODES, readPhone } from '../../lib/phone'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { countryName, countryOfZone } from '../../lib/zones'
import { recognise } from '../../lib/pasteKind'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'

const MODE_IDS = ['whatsapp', 'utm', 'vcard', 'ics'] as const
type Mode = (typeof MODE_IDS)[number]

/** Where a number belongs when it has no country code: `auto` is the country this device is in. */
type Settings = { country: string }
const DEFAULTS: Settings = { country: 'auto' }
const RULES: SettingRules<Settings> = {
  country: (value) => value === 'auto' || value === '' || !!callingCode(value),
}

/** The messages of the builders are in English. */
const ERRORS_HI: Record<string, string> = {
  'The event ends before it starts.': 'घटना शुरू होने से पहले ख़त्म हो रही है।',
  'Use a valid start date and time.': 'शुरू की सही तारीख और समय चुनें।',
  'Use a valid end date and time.': 'ख़त्म होने की सही तारीख और समय चुनें।',
}

export default function LinksTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings<Settings>('links', DEFAULTS, RULES)
  const here = countryOfZone(localZone()) ?? ''
  const country = settings.country === 'auto' ? (callingCode(here) ? here : '') : settings.country
  const countries = useMemo(
    () =>
      CALLING_CODES.map((entry) => ({ ...entry, name: countryName(entry.country, language) })).sort((a, b) =>
        a.name.localeCompare(b.name, language),
      ),
    [language],
  )
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'whatsapp')
  const { copied, copy } = useCopied()
  const [phone, setPhone] = useState('')
  const [waText, setWaText] = useState('')
  const [url, setUrl] = useState('')
  const [source, setSource] = useState('newsletter')
  const [medium, setMedium] = useState('email')
  const [campaign, setCampaign] = useState('')
  const [term, setTerm] = useState('')
  const [content, setContent] = useState('')
  const [name, setName] = useState('')
  const [org, setOrg] = useState('')
  const [title, setTitle] = useState('')
  const [cardPhone, setCardPhone] = useState('')
  const [email, setEmail] = useState('')
  const [site, setSite] = useState('')
  const [eventTitle, setEventTitle] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')
  useDraft(
    'links',
    {
      phone,
      waText,
      url,
      campaign,
      name,
      org,
      title,
      cardPhone,
      email,
      site,
      eventTitle,
      start,
      end,
      location,
      description,
    },
    (saved) => {
      setPhone(saved.phone)
      setWaText(saved.waText)
      setUrl(saved.url)
      setCampaign(saved.campaign)
      setName(saved.name)
      setOrg(saved.org)
      setTitle(saved.title)
      setCardPhone(saved.cardPhone)
      setEmail(saved.email)
      setSite(saved.site)
      setEventTitle(saved.eventTitle ?? '')
      setStart(saved.start ?? '')
      setEnd(saved.end ?? '')
      setLocation(saved.location ?? '')
      setDescription(saved.description ?? '')
    },
  )
  useHandoff((payload) => {
    const pasted = payload.text ? recognise(payload.text) : null
    if (pasted?.kind === 'link') {
      setMode('utm')
      setUrl(pasted.text)
    } else if (pasted?.kind === 'email') {
      setMode('vcard')
      setEmail(pasted.text)
    } else if (pasted?.kind === 'phone') {
      setMode('whatsapp')
      setPhone(pasted.text)
    }
  })

  const number = phone.trim() ? readPhone(phone, country) : null

  const built = useMemo(() => {
    try {
      // What is wrong with a number is said beside the number itself.
      if (mode === 'whatsapp')
        return {
          value: phone.trim() && readPhone(phone, country).ok ? whatsappLink(phone, waText, country) : '',
          error: null,
        }
      if (mode === 'utm')
        return {
          value:
            url.trim() && source.trim() && medium.trim() && campaign.trim()
              ? utmLink({ url, source, medium, campaign, term, content })
              : '',
          error: null,
        }
      if (mode === 'vcard')
        return {
          value: name.trim() ? vcard({ name, org, title, phone: cardPhone, email, url: site }) : '',
          error: null,
        }
      return {
        value: eventTitle.trim() && start ? icsEvent({ title: eventTitle, start, end, location, description }) : '',
        error: null,
      }
    } catch (err) {
      const message = err instanceof Error && !(err instanceof TypeError) ? err.message : ''
      return {
        value: '',
        error:
          language === 'hi'
            ? (ERRORS_HI[message] ?? 'यह नहीं बन सका। पता जाँचें।')
            : message || 'That does not look like a web address. Check it.',
      }
    }
  }, [
    mode,
    language,
    phone,
    country,
    waText,
    url,
    source,
    medium,
    campaign,
    term,
    content,
    name,
    org,
    title,
    cardPhone,
    email,
    site,
    eventTitle,
    start,
    end,
    location,
    description,
  ])

  const result = built.value
  const liveError = built.error

  return (
    <ToolLayout
      title="Links & cards"
      lede="WhatsApp wa.me links, UTM campaign URLs, a vCard, or a calendar event. Copy or download the result."
    >
      <Segmented
        label={L('What to make', 'क्या बनाना है')}
        value={mode}
        options={[
          { value: 'whatsapp', label: 'WhatsApp' },
          { value: 'utm', label: L('Campaign link (UTM)', 'अभियान लिंक (UTM)') },
          { value: 'vcard', label: L('Contact (vCard)', 'संपर्क (vCard)') },
          { value: 'ics', label: L('Event', 'घटना') },
        ]}
        onChange={setMode}
      />
      <div className="split">
        <section className="panel">
          {mode === 'whatsapp' ? (
            <>
              <label className="field">
                <span>{L('Country of the number', 'नंबर किस देश का है')}</span>
                <select className="text-input" value={country} onChange={(e) => update({ country: e.target.value })}>
                  <option value="">{L('The number has its country code', 'नंबर में देश का कोड लिखा है')}</option>
                  {countries.map((entry) => (
                    <option key={entry.country} value={entry.country}>
                      {entry.name} (+{entry.code})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{L('Phone number', 'फ़ोन नंबर')}</span>
                <input
                  className="text-input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  aria-invalid={(number && (!number.ok || !!number.doubt)) || undefined}
                  aria-describedby="links-phone-note"
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={country === 'IN' ? '98765 43210' : '+91 98765 43210'}
                />
              </label>
              <div id="links-phone-note" className="links-note">
                {!number ? (
                  <p className="hint">
                    {L(
                      'A number that starts with + is used with its own code.',
                      '+ से शुरू होने वाला नंबर अपने ही कोड के साथ लिया जाता है।',
                    )}
                  </p>
                ) : !number.ok ? (
                  <ErrorText>
                    {number.reason === 'country'
                      ? L(
                          'This number has no country code, so WhatsApp cannot tell whose it is. Choose the country above, or start the number with + and the code.',
                          'इस नंबर में देश का कोड नहीं है, इसलिए WhatsApp को पता नहीं चलेगा कि यह किसका है। ऊपर देश चुनें, या नंबर को + और कोड से शुरू करें।',
                        )
                      : number.reason === 'length'
                        ? L(
                            'This does not have the length of a phone number. Check the digits.',
                            'यह फ़ोन नंबर जितना लंबा नहीं है। अंक जाँचें।',
                          )
                        : L('Type the digits of the number.', 'नंबर के अंक लिखें।')}
                  </ErrorText>
                ) : (
                  <>
                    <p className="hint">
                      {L('Opens a chat with', 'इसके साथ चैट खुलेगी:')}{' '}
                      <strong>
                        +{number.code} {number.digits.slice(number.code.length)}
                      </strong>
                      {number.country ? ` (${countryName(number.country, language)})` : ''}
                    </p>
                    {number.doubt ? (
                      <ErrorText>
                        {number.doubt === 'short'
                          ? L(
                              `That looks too short. Numbers there have ${number.expected} digits after +${number.code}.`,
                              `यह छोटा लगता है। वहाँ के नंबरों में +${number.code} के बाद ${number.expected} अंक होते हैं।`,
                            )
                          : L(
                              `That looks too long. Numbers there have ${number.expected} digits after +${number.code}.`,
                              `यह लंबा लगता है। वहाँ के नंबरों में +${number.code} के बाद ${number.expected} अंक होते हैं।`,
                            )}
                      </ErrorText>
                    ) : null}
                  </>
                )}
              </div>
              <label className="field">
                <span>{L('Message already typed in', 'पहले से लिखा संदेश')}</span>
                <textarea
                  className="text-input"
                  rows={5}
                  value={waText}
                  onChange={(e) => setWaText(e.target.value)}
                  placeholder={L(
                    'Optional. The chat opens with this text in the box.',
                    'चाहें तो। चैट खुलते ही यह बॉक्स में लिखा मिलेगा।',
                  )}
                />
              </label>
            </>
          ) : null}
          {mode === 'utm' ? (
            <>
              <label className="field">
                <span>{L('Page the link opens', 'लिंक से खुलने वाला पेज')}</span>
                <input
                  className="text-input"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/offer"
                />
              </label>
              <div className="row">
                <label className="field" style={{ flex: 1 }}>
                  <span>{L('Source', 'स्रोत (source)')}</span>
                  <input className="text-input" value={source} onChange={(e) => setSource(e.target.value)} />
                </label>
                <label className="field" style={{ flex: 1 }}>
                  <span>{L('Medium', 'माध्यम (medium)')}</span>
                  <input className="text-input" value={medium} onChange={(e) => setMedium(e.target.value)} />
                </label>
              </div>
              <label className="field">
                <span>{L('Campaign', 'अभियान (campaign)')}</span>
                <input className="text-input" value={campaign} onChange={(e) => setCampaign(e.target.value)} />
              </label>
              <div className="row">
                <label className="field" style={{ flex: 1 }}>
                  <span>{L('Term (optional)', 'शब्द (term, चाहें तो)')}</span>
                  <input className="text-input" value={term} onChange={(e) => setTerm(e.target.value)} />
                </label>
                <label className="field" style={{ flex: 1 }}>
                  <span>{L('Content (optional)', 'सामग्री (content, चाहें तो)')}</span>
                  <input className="text-input" value={content} onChange={(e) => setContent(e.target.value)} />
                </label>
              </div>
            </>
          ) : null}
          {mode === 'vcard' ? (
            <>
              <label className="field">
                <span>{L('Name', 'नाम')}</span>
                <input className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <div className="row">
                <label className="field" style={{ flex: 1 }}>
                  <span>{L('Company', 'कंपनी')}</span>
                  <input className="text-input" value={org} onChange={(e) => setOrg(e.target.value)} />
                </label>
                <label className="field" style={{ flex: 1 }}>
                  <span>{L('Job title', 'पद')}</span>
                  <input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} />
                </label>
              </div>
              <label className="field">
                <span>{L('Phone', 'फ़ोन')}</span>
                <input
                  className="text-input"
                  type="tel"
                  value={cardPhone}
                  placeholder="+91 98765 43210"
                  onChange={(e) => setCardPhone(e.target.value)}
                />
              </label>
              {cardPhone.trim() && !cardPhone.trim().startsWith('+') ? (
                <p className="hint">
                  {L(
                    'Start with + and the country code, and the number also works from abroad.',
                    '+ और देश के कोड से शुरू करें, तो नंबर विदेश से भी लगेगा।',
                  )}
                </p>
              ) : null}
              <label className="field">
                <span>{L('Email', 'ईमेल')}</span>
                <input className="text-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="field">
                <span>{L('Website', 'वेबसाइट')}</span>
                <input className="text-input" value={site} onChange={(e) => setSite(e.target.value)} />
              </label>
            </>
          ) : null}
          {mode === 'ics' ? (
            <>
              <label className="field">
                <span>{L('Name of the event', 'घटना का नाम')}</span>
                <input className="text-input" value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} />
              </label>
              <div className="row">
                <div className="field" style={{ flex: 1 }}>
                  <span id="ics-start">{L('Starts', 'शुरू')}</span>
                  <DateField labelId="ics-start" withTime value={start} onChange={setStart} />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <span id="ics-end">{L('Ends', 'ख़त्म')}</span>
                  <DateField labelId="ics-end" withTime value={end} onChange={setEnd} />
                </div>
              </div>
              <label className="field">
                <span>{L('Place', 'जगह')}</span>
                <input className="text-input" value={location} onChange={(e) => setLocation(e.target.value)} />
              </label>
              <label className="field">
                <span>{L('Notes', 'नोट')}</span>
                <textarea
                  className="text-input"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
            </>
          ) : null}
        </section>
        <aside className="panel">
          <label className="field">
            <span>{L('Result', 'नतीजा')}</span>
            <textarea
              className="code-area links-result"
              rows={mode === 'whatsapp' || mode === 'utm' ? 5 : 10}
              readOnly
              value={result}
              placeholder={L('Fill in the fields and it appears here.', 'खाने भरें, नतीजा यहाँ दिखेगा।')}
            />
          </label>
          {liveError ? <ErrorText>{liveError}</ErrorText> : null}
          <div className="row links-actions">
            {result ? (
              <button type="button" className="btn btn-primary" onClick={() => void copy(result, 'link')}>
                {copied === 'link' ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
              </button>
            ) : null}
            {mode === 'whatsapp' || mode === 'utm' ? (
              <a className="btn" href={result || undefined} target="_blank" rel="noreferrer" aria-disabled={!result}>
                {L('Open', 'खोलें')}
              </a>
            ) : null}
            {mode === 'vcard' ? (
              <button
                type="button"
                className="btn"
                disabled={!result}
                onClick={() => triggerDownload(new Blob([result], { type: 'text/vcard' }), 'contact.vcf')}
              >
                {L('Download .vcf', '.vcf डाउनलोड करें')}
              </button>
            ) : null}
            {mode === 'ics' ? (
              <button
                type="button"
                className="btn"
                disabled={!result}
                onClick={() => triggerDownload(new Blob([result], { type: 'text/calendar' }), 'event.ics')}
              >
                {L('Download .ics', '.ics डाउनलोड करें')}
              </button>
            ) : null}
          </div>
          <p className="hint" style={{ marginTop: '1rem' }}>
            {L(
              'The link is built from what you type. It is not shortened, and clicks are not counted.',
              'लिंक आपके लिखे से ही बनता है। न छोटा किया जाता है, न क्लिक गिने जाते हैं।',
            )}
          </p>
          <SendTo from="links" text={result} />
        </aside>
      </div>
    </ToolLayout>
  )
}
