import { useState } from 'react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import type { KeyFileProblem, SigningKey } from '../../lib/certs/keyFile'
import { useI18n } from '../../lib/i18n'
import { useDay } from './useDay'

type Props = { signer: SigningKey | null; onSigner: (signer: SigningKey | null) => void }

/** Takes the certificate file and its password. Both are forgotten when the page is left. */
export function CertificateBox({ signer, onSigner }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const day = useDay()
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<KeyFileProblem | null>(null)

  const problems: Record<KeyFileProblem, string> = {
    password: L(
      'That password does not open the certificate. Try again.',
      'इस पासवर्ड से सर्टिफ़िकेट नहीं खुला। फिर कोशिश करें।',
    ),
    'not-a-key-file': L(
      'This is not a .p12 or .pfx file. A .cer or .crt file holds no key, so it cannot sign.',
      'यह .p12 या .pfx फ़ाइल नहीं है। .cer या .crt फ़ाइल में कुंजी नहीं होती, उससे हस्ताक्षर नहीं हो सकते।',
    ),
    'no-key': L(
      'There is no private key in this file. Export it again and choose to include the private key.',
      'इस फ़ाइल में निजी कुंजी नहीं है। इसे फिर से निकालें और निजी कुंजी साथ रखना चुनें।',
    ),
    unsupported: L(
      'This certificate uses a method the browser cannot work with. RSA and the P-256, P-384 and P-521 curves work.',
      'इस सर्टिफ़िकेट का तरीक़ा ब्राउज़र में नहीं चलता। RSA और P-256, P-384, P-521 चलते हैं।',
    ),
  }

  const open = async () => {
    if (!file) return
    setBusy(true)
    setProblem(null)
    const { KeyFileError, openKeyFile } = await import('../../lib/certs/keyFile')
    try {
      onSigner(await openKeyFile(new Uint8Array(await file.arrayBuffer()), password))
      setPassword('')
    } catch (err) {
      setProblem(err instanceof KeyFileError ? err.kind : 'not-a-key-file')
    } finally {
      setBusy(false)
    }
  }

  if (signer) {
    const { certificate } = signer
    const now = new Date()
    return (
      <div className="psn-certificate">
        <p>
          <strong>{certificate.owner.name}</strong>
          <span className="hint">
            {certificate.selfSigned
              ? L(
                  'Made by yourself. Readers will show the name as not confirmed.',
                  'ख़ुद बनाया हुआ। PDF रीडर नाम को अपुष्ट दिखाएँगे।',
                )
              : L(`From ${certificate.from.name}`, `${certificate.from.name} से`)}
          </span>
          <span className="hint">
            {L(
              `Valid ${day(certificate.begins, true)} to ${day(certificate.ends, true)}`,
              `अवधि ${day(certificate.begins, true)} से ${day(certificate.ends, true)}`,
            )}
          </span>
        </p>
        {now > certificate.ends || now < certificate.begins ? (
          <p className="status-bad" role="alert">
            {now > certificate.ends
              ? L(
                  'This certificate has run out. Readers will show the signature as not valid.',
                  'इस सर्टिफ़िकेट की अवधि ख़त्म हो गई है। PDF रीडर हस्ताक्षर को अमान्य दिखाएँगे।',
                )
              : L('This certificate is not valid yet.', 'यह सर्टिफ़िकेट अभी शुरू नहीं हुआ है।')}
          </p>
        ) : null}
        <button
          type="button"
          className="btn"
          onClick={() => {
            onSigner(null)
            setFile(null)
          }}
        >
          {L('Use another certificate', 'दूसरा सर्टिफ़िकेट लें')}
        </button>
      </div>
    )
  }

  return (
    <div className="stack">
      <DropZone
        accept=".p12,.pfx,application/x-pkcs12"
        compact
        sample={false}
        label={file ? file.name : L('Certificate file (.p12 or .pfx)', 'सर्टिफ़िकेट फ़ाइल (.p12 या .pfx)')}
        onFiles={([chosen]) => {
          if (!chosen) return
          setFile(chosen)
          setProblem(null)
        }}
      />
      {file ? (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault()
            void open()
          }}
        >
          <label className="field">
            <span>{L('Password of the certificate', 'सर्टिफ़िकेट का पासवर्ड')}</span>
            <input
              type="password"
              className="text-input"
              autoComplete="off"
              value={password}
              aria-invalid={problem === 'password' || undefined}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? L('Opening…', 'खुल रहा है…') : L('Open the certificate', 'सर्टिफ़िकेट खोलें')}
          </button>
        </form>
      ) : null}
      <ErrorText>{problem ? problems[problem] : null}</ErrorText>
    </div>
  )
}
