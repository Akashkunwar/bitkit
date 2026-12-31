import { useI18n } from '../lib/i18n'
import { ErrorText } from './ErrorText'

type Props = {
  value: string
  onChange: (value: string) => void
  onUnlock: () => void
  busy?: boolean
  error?: string | null
}

export function PdfPassword({ value, onChange, onUnlock, busy, error }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <div style={{ marginTop: '0.8rem' }}>
      <label className="field">
        <span>{L('Password', 'पासवर्ड')}</span>
        <input
          type="password"
          className="text-input"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && value && !busy) onUnlock()
          }}
        />
      </label>
      <button type="button" className="btn btn-primary" disabled={!value || busy} onClick={onUnlock}>
        {busy ? L('Opening…', 'खुल रही है…') : L('Unlock', 'खोलें')}
      </button>
      <ErrorText>{error}</ErrorText>
      <p className="hint">
        {L('Only opens the file here. It is not saved.', 'यह सिर्फ़ यहाँ फ़ाइल खोलने के लिए है। इसे सहेजा नहीं जाता।')}
      </p>
    </div>
  )
}
