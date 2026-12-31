import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../lib/i18n'
import type { PdfGate as Gate } from '../lib/usePdfGate'
import { ErrorText } from './ErrorText'
import './pdfGate.css'

/** Asks for the password of a locked PDF, one file after another. See usePdfGate. */
export function PdfGate({ gate }: { gate: Gate }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [password, setPassword] = useState('')
  const box = useRef<HTMLInputElement>(null)
  const current = gate.waiting[0]
  const file = current?.file

  useEffect(() => {
    setPassword('')
    if (file) box.current?.focus({ preventScroll: false })
  }, [file])

  if (!current) return null
  const { lock } = current
  const name = current.file.name
  const more = gate.waiting.length - 1
  return (
    <form
      className="banner warn pdf-gate"
      onSubmit={(event) => {
        event.preventDefault()
        if (password && !gate.busy) void gate.unlock(password)
      }}
    >
      <p role="status">
        {lock === 'locked'
          ? L(
              `“${name}” is locked. Type its password to use it here.`,
              `“${name}” लॉक है। इसे यहाँ इस्तेमाल करने के लिए इसका पासवर्ड लिखें।`,
            )
          : L(
              `The owner of “${name}” has limited changes to it. Type the owner password to change it here.`,
              `“${name}” के मालिक ने इसमें बदलाव पर रोक लगाई है। इसे यहाँ बदलने के लिए मालिक का पासवर्ड लिखें।`,
            )}
        {more
          ? ` ${L(
              more === 1 ? 'One more locked file comes after it.' : `${more} more locked files come after it.`,
              `इसके बाद ${more} और लॉक फ़ाइलें हैं।`,
            )}`
          : null}
      </p>
      <div className="pdf-gate-row">
        <label className="field">
          <span>{lock === 'locked' ? L('Password', 'पासवर्ड') : L('Owner password', 'मालिक का पासवर्ड')}</span>
          <input
            ref={box}
            type="password"
            className="text-input"
            autoComplete="off"
            value={password}
            aria-invalid={gate.wrong || undefined}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!password || gate.busy}>
          {gate.busy ? L('Opening…', 'खुल रही है…') : L('Unlock', 'खोलें')}
        </button>
        <button type="button" className="btn" disabled={gate.busy} onClick={gate.leaveOut}>
          {L('Leave it out', 'इसे छोड़ दें')}
        </button>
      </div>
      <ErrorText>
        {gate.wrong
          ? L('That password is not right. Try again.', 'यह पासवर्ड सही नहीं है। फिर कोशिश करें।')
          : gate.error}
      </ErrorText>
      <p className="hint">
        {L(
          'The password is used only here. What you save has no password; ',
          'पासवर्ड सिर्फ़ यहीं काम आता है। सेव की गई फ़ाइल पर पासवर्ड नहीं होगा; ',
        )}
        <Link to="/pdf-password">{L('add one with PDF password', 'नया पासवर्ड “PDF पासवर्ड” से लगाएँ')}</Link>.
      </p>
    </form>
  )
}
