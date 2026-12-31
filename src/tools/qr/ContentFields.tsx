import type { HTMLAttributes, ReactNode } from 'react'
import { DateField } from '../../components/DateField'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { upiProblem, type ContactFields, type QrMode } from '../../lib/qr'
import { endsTooEarly, KINDS, type Content, type Wifi } from './content'

type Props = {
  mode: QrMode
  onMode: (mode: QrMode) => void
  content: Content
  onContent: (change: Partial<Content>) => void
  wifi: Wifi
  onWifi: (change: Partial<Wifi>) => void
}

/** The boxes for what the code says. */
export function ContentFields({ mode, onMode, content, onContent, wifi, onWifi }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)

  type Key = { [K in keyof Content]: Content[K] extends string ? K : never }[keyof Content]
  const box = (key: Key, label: string, more: Partial<FieldProps> = {}) => (
    <Field label={label} value={content[key]} onChange={(value) => onContent({ [key]: value })} {...more} />
  )
  const person = (key: keyof ContactFields, label: string, more: Partial<FieldProps> = {}) => (
    <Field
      label={label}
      value={content.contact[key]}
      onChange={(value) => onContent({ contact: { ...content.contact, [key]: value } })}
      {...more}
    />
  )

  const upi = { id: content.upiId, name: content.upiName, amount: content.upiAmount, note: content.upiNote }
  // Nothing is wrong yet with a box that is still empty.
  const badId = !!upi.id.trim() && upiProblem({ ...upi, name: 'x', amount: '' }) === 'id'
  const badAmount = !!upi.amount.trim() && upiProblem({ ...upi, id: 'ab@cd', name: 'x' }) === 'amount'

  return (
    <>
      <label className="field">
        <span>{L('What the code holds', 'कोड में क्या हो')}</span>
        <select className="text-input" value={mode} onChange={(e) => onMode(e.target.value as QrMode)}>
          {KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind[language]}
            </option>
          ))}
        </select>
      </label>

      {mode === 'text' ? box('text', L('Text', 'टेक्स्ट'), { rows: 4 }) : null}
      {mode === 'url'
        ? box('url', L('Web address', 'वेब पता'), { placeholder: 'example.com/page', inputMode: 'url' })
        : null}

      {mode === 'upi' ? (
        <>
          {box('upiId', 'UPI ID', { placeholder: 'name@bank', inputMode: 'email', plain: true, bad: badId })}
          {badId ? (
            <ErrorText>
              {L(
                'A UPI ID looks like name@bank. Find it in your payment app, under your profile.',
                'UPI ID name@bank जैसी होती है। यह आपके पेमेंट ऐप में प्रोफ़ाइल के अंदर मिलेगी।',
              )}
            </ErrorText>
          ) : null}
          {box('upiName', L('Name of the person or shop', 'व्यक्ति या दुकान का नाम'))}
          {box('upiAmount', L('Amount in rupees (optional)', 'रकम, रुपये में (चाहें तो)'), {
            inputMode: 'decimal',
            placeholder: '250',
            bad: badAmount,
          })}
          {badAmount ? (
            <ErrorText>
              {L('Write an amount above zero, such as 250 or 99.50.', 'शून्य से ज़्यादा रकम लिखें, जैसे 250 या 99.50।')}
            </ErrorText>
          ) : null}
          {box('upiNote', L('Note (optional)', 'नोट (चाहें तो)'), { placeholder: L('Table 4', 'टेबल 4') })}
          <p className="hint">
            {L(
              'Any UPI app can scan it. Without an amount, the payer types one. Pay yourself one rupee to test it before you print it.',
              'कोई भी UPI ऐप इसे स्कैन कर सकता है। रकम न लिखें तो देने वाला ख़ुद लिखेगा। छापने से पहले एक रुपया भेजकर जाँच लें।',
            )}
          </p>
        </>
      ) : null}

      {mode === 'wifi' ? (
        <>
          <Field
            label={L('Network name (SSID)', 'नेटवर्क का नाम (SSID)')}
            value={wifi.ssid}
            plain
            onChange={(ssid) => onWifi({ ssid })}
          />
          <Segmented
            label={L('Security', 'सुरक्षा')}
            value={wifi.encryption}
            options={[
              { value: 'WPA', label: 'WPA/WPA2' },
              { value: 'WEP', label: 'WEP' },
              { value: 'nopass', label: L('Open', 'खुला') },
            ]}
            onChange={(encryption) => onWifi({ encryption })}
          />
          {wifi.encryption !== 'nopass' ? (
            <Field
              label={L('Password', 'पासवर्ड')}
              value={wifi.password}
              plain
              onChange={(password) => onWifi({ password })}
            />
          ) : null}
          <label className="switch qr-switch">
            <input type="checkbox" checked={wifi.hidden} onChange={(e) => onWifi({ hidden: e.target.checked })} />
            {L('Hidden network', 'छिपा हुआ नेटवर्क')}
          </label>
        </>
      ) : null}

      {mode === 'email' ? (
        <>
          {box('emailTo', L('To', 'किसे'), { placeholder: 'someone@example.com', inputMode: 'email', plain: true })}
          {box('emailSubject', L('Subject', 'विषय'))}
          {box('emailBody', L('Message', 'संदेश'), { rows: 3 })}
        </>
      ) : null}

      {mode === 'phone' || mode === 'sms'
        ? box('phone', L('Phone number', 'फ़ोन नंबर'), { placeholder: '+91 98765 43210', inputMode: 'tel' })
        : null}
      {mode === 'sms' ? box('smsMessage', L('Message', 'संदेश'), { rows: 3 }) : null}

      {mode === 'vcard' || mode === 'mecard' ? (
        <div className="form-grid">
          {person('first', L('First name', 'पहला नाम'))}
          {person('last', L('Last name', 'उपनाम'))}
          {person('org', L('Company', 'कंपनी'))}
          {person('title', L('Job title', 'पद'))}
          {person('mobile', L('Mobile', 'मोबाइल'), { inputMode: 'tel', placeholder: '+91 98765 43210' })}
          {person('work', L('Work phone', 'दफ़्तर का फ़ोन'), { inputMode: 'tel' })}
          {person('email', L('Email', 'ईमेल'), { inputMode: 'email', plain: true })}
          {person('url', L('Website', 'वेबसाइट'), { inputMode: 'url' })}
          {person('street', L('Street', 'सड़क'))}
          {person('city', L('City', 'शहर'))}
          {person('zip', L('PIN or postcode', 'पिन कोड'))}
          {person('country', L('Country', 'देश'))}
        </div>
      ) : null}

      {mode === 'location' ? (
        <>
          {box('place', L('Place or address', 'जगह या पता'), {
            placeholder: L('Lal Bagh, Bengaluru', 'लाल बाग, बेंगलुरु'),
          })}
          <div className="form-grid">
            {box('lat', L('Latitude', 'अक्षांश'), { placeholder: '12.9507' })}
            {box('lng', L('Longitude', 'देशांतर'), { placeholder: '77.5848' })}
          </div>
          <p className="hint">
            {L(
              'With coordinates, the code opens that exact spot. Without them it opens a map search for the place.',
              'अक्षांश और देशांतर हों तो कोड ठीक वही जगह खोलता है। वरना नक्शे में उस जगह की खोज खुलती है।',
            )}
          </p>
        </>
      ) : null}

      {mode === 'event' ? (
        <>
          {box('eventTitle', L('Name of the event', 'घटना का नाम'))}
          <div className="field">
            <span id="qr-start">{L('Starts', 'शुरू')}</span>
            <DateField
              labelId="qr-start"
              withTime
              value={content.eventStart}
              onChange={(eventStart) => onContent({ eventStart })}
            />
          </div>
          <div className="field">
            <span id="qr-end">{L('Ends (optional)', 'ख़त्म (चाहें तो)')}</span>
            <DateField
              labelId="qr-end"
              withTime
              value={content.eventEnd}
              onChange={(eventEnd) => onContent({ eventEnd })}
            />
          </div>
          {endsTooEarly(content) ? (
            <ErrorText>{L('The event ends before it starts.', 'घटना शुरू होने से पहले ख़त्म हो रही है।')}</ErrorText>
          ) : null}
          {box('eventWhere', L('Place', 'जगह'))}
        </>
      ) : null}

      {mode === 'bitcoin' ? (
        <>
          {box('coinAddress', L('Address', 'पता'), { plain: true })}
          <div className="form-grid">
            {box('coinAmount', L('Amount', 'रकम'), { placeholder: '0.001', inputMode: 'decimal' })}
            {box('coinLabel', L('Label', 'लेबल'))}
          </div>
        </>
      ) : null}

      {mode === 'facebook' || mode === 'twitter' || mode === 'youtube'
        ? box(
            'social',
            mode === 'youtube'
              ? L('Channel or video address', 'चैनल या वीडियो का पता')
              : L('Profile name or address', 'प्रोफ़ाइल का नाम या पता'),
            { placeholder: mode === 'youtube' ? '@channel' : 'username', plain: true },
          )
        : null}
    </>
  )
}

type FieldProps = {
  label: ReactNode
  value: string
  onChange: (value: string) => void
  placeholder?: string
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode']
  /** An id, address or password: no capitals and no spelling help. */
  plain?: boolean
  bad?: boolean
  /** Makes it a box with several lines. */
  rows?: number
}

function Field({ label, value, onChange, placeholder, inputMode, plain, bad, rows }: FieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      {rows ? (
        <textarea
          className="text-input"
          rows={rows}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          className="text-input"
          value={value}
          placeholder={placeholder}
          inputMode={inputMode}
          aria-invalid={bad || undefined}
          autoCapitalize={plain ? 'none' : undefined}
          autoCorrect={plain ? 'off' : undefined}
          spellCheck={plain ? false : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  )
}
