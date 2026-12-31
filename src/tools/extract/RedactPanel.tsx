import { useMemo, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { REDACT_TARGETS, redact, type MaskStyle, type RedactTarget } from '../../lib/extract'
import { useI18n } from '../../lib/i18n'
import { useShareLink } from '../../lib/shareLink'
import { Result } from './Result'
import { Switch } from './Switch'

const REDACT_HI: Record<RedactTarget, string> = {
  email: 'ईमेल पते',
  phone: 'फ़ोन नंबर',
  card: 'कार्ड नंबर',
  ip: 'IP पते',
  aadhaar: 'आधार',
  pan: 'PAN',
  ifsc: 'IFSC',
  custom: 'आपके अपने',
}

export function RedactPanel({ text }: { text: string }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [targets, setTargets] = useState<RedactTarget[]>(['email', 'phone', 'card', 'ip', 'aadhaar', 'pan', 'ifsc'])
  const [style, setStyle] = useState<MaskStyle>('label')
  const [checksum, setChecksum] = useState(true)
  const [words, setWords] = useState('')
  const [patterns, setPatterns] = useState('')
  useShareLink({
    hide: [
      targets as string[],
      (next) => setTargets(next as RedactTarget[]),
      (next) => next.every((id) => id in REDACT_HI),
    ],
    style: [style, setStyle, ['block', 'redacted', 'label', 'partial']],
    checksum: [checksum, setChecksum],
    words: [words, setWords],
    patterns: [patterns, setPatterns],
  })

  const custom = Boolean(words.trim() || patterns.trim())
  const result = useMemo(
    () =>
      redact(text, {
        targets: custom ? [...targets, 'custom'] : targets,
        style,
        aadhaarChecksum: checksum,
        words,
        patterns,
      }),
    [text, targets, style, checksum, words, patterns, custom],
  )
  const total = Object.values(result.counts).reduce((sum, n) => sum + (n ?? 0), 0)

  return (
    <>
      <fieldset className="ext-fieldset">
        <legend>{L('Hide these', 'ये छिपाएँ')}</legend>
        {REDACT_TARGETS.filter((t) => t.id !== 'custom').map((t) => (
          <Switch
            key={t.id}
            label={L(t.label, REDACT_HI[t.id])}
            checked={targets.includes(t.id)}
            onChange={(on) => setTargets((prev) => (on ? [...prev, t.id] : prev.filter((x) => x !== t.id)))}
          />
        ))}
      </fieldset>
      <div className="row ext-switches">
        <Switch
          label={L('Only real Aadhaar numbers (check digit is right)', 'सिर्फ़ असली आधार नंबर (जाँच अंक सही हो)')}
          checked={checksum}
          onChange={setChecksum}
        />
      </div>
      <div className="split">
        <label className="field">
          <span>{L('Your own words or names', 'आपके अपने शब्द या नाम')}</span>
          <textarea
            className="text-input"
            rows={3}
            placeholder={L('One on each line, or with commas', 'हर पंक्ति में एक, या कॉमा से')}
            value={words}
            onChange={(e) => setWords(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{L('Your own regular expressions', 'आपके अपने रेगुलर एक्सप्रेशन')}</span>
          <textarea
            className="text-input"
            rows={3}
            placeholder={L('One on each line, such as INV-\\d{6}', 'हर पंक्ति में एक, जैसे INV-\\d{6}')}
            value={patterns}
            onChange={(e) => setPatterns(e.target.value)}
          />
        </label>
      </div>
      <Segmented
        label={L('Put in its place', 'इसकी जगह लिखें')}
        value={style}
        onChange={setStyle}
        options={[
          { value: 'label', label: L('[EMAIL] labels', '[EMAIL] जैसे नाम') },
          { value: 'redacted', label: '[REDACTED]' },
          { value: 'block', label: L('Blocks ████', 'पट्टी ████') },
          { value: 'partial', label: L('Keep the last 4', 'आख़िरी 4 रखें') },
        ]}
      />
      <p className="hint">
        {L(
          'This finds the usual ways of writing these. Read the result yourself before you share it.',
          'यह इन्हें लिखने के आम तरीके पहचानता है। भेजने से पहले नतीजा ख़ुद पढ़ लें।',
        )}
      </p>
      {result.error ? (
        <ErrorText>
          {L(
            result.error,
            `${result.error.replace(/ is not a valid regular expression\.$/, '')} सही रेगुलर एक्सप्रेशन नहीं है। इसके ब्रैकेट देखें।`,
          )}
        </ErrorText>
      ) : null}
      <div className="pill-row" role="status">
        <span className="pill">
          <strong>{total}</strong> {L('hidden', 'छिपाए गए')}
        </span>
        {REDACT_TARGETS.filter((t) => result.counts[t.id]).map((t) => (
          <span className="pill" key={t.id}>
            {L(t.label, REDACT_HI[t.id])} <strong>{result.counts[t.id]}</strong>
          </span>
        ))}
      </div>
      <Result
        text={result.text}
        source={text}
        fileName="redacted.txt"
        label={L('Text to share', 'भेजने के लिए टेक्स्ट')}
      />
    </>
  )
}
