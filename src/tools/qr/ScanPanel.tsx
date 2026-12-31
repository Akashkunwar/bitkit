import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { setHandoff } from '../../lib/handoff'
import { useI18n } from '../../lib/i18n'
import { hasOtpLink } from '../../lib/otpauth'
import { linkNotes, parseUpiPayload, parseWifiPayload } from '../../lib/qr'
import { decodeQrFromBlob } from '../../lib/qrDecode'
import { useCopied } from '../../lib/useCopied'
import { qrProblemOf, useQrCamera, type QrProblem } from '../../lib/useQrCamera'

type Problem = 'none' | QrProblem

/** `sent` is a picture another tool passed on, to be read straight away. */
export function ScanPanel({ sent }: { sent: File | null }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [decoded, setDecoded] = useState('')
  const [problem, setProblem] = useState<Problem | null>(null)
  const { copied, copy } = useCopied()
  const navigate = useNavigate()
  const camera = useQrCamera({ onRead: setDecoded, onProblem: setProblem })

  const readPicture = useCallback(async (file: File) => {
    setProblem(null)
    setDecoded('')
    try {
      const value = await decodeQrFromBlob(file)
      if (value) setDecoded(value)
      else setProblem('none')
    } catch (error) {
      setProblem(qrProblemOf(error))
    }
  }, [])

  useEffect(() => {
    if (sent) void readPicture(sent)
  }, [sent, readPicture])

  /** The key of a two-step login. It belongs in the Authenticator, not in the usual row of tools. */
  const login = hasOtpLink(decoded)
  const wifi = parseWifiPayload(decoded)
  const upi = parseUpiPayload(decoded)
  const notes = upi || login ? [] : linkNotes(decoded, language)
  const facts: [string, string][] = wifi
    ? [
        [L('Network', 'नेटवर्क'), wifi.ssid],
        [L('Password', 'पासवर्ड'), wifi.password || L('(none)', '(कोई नहीं)')],
        [L('Security', 'सुरक्षा'), wifi.encryption],
      ]
    : upi
      ? [
          [L('Pays', 'पैसे किसे जाएँगे'), upi.name || L('(no name given)', '(नाम नहीं दिया)')],
          [L('UPI ID', 'UPI ID'), upi.id],
          [L('Amount', 'रकम'), upi.amount ? `₹${upi.amount}` : L('You type it', 'आप ख़ुद लिखेंगे')],
          ...(upi.note ? [[L('Note', 'नोट'), upi.note] as [string, string]] : []),
        ]
      : []

  return (
    <div className="split">
      <section className="panel">
        <video
          ref={camera.videoRef}
          playsInline
          muted
          className="qr-video"
          hidden={!camera.on}
          aria-label={L('Camera picture', 'कैमरे की तस्वीर')}
        />
        <canvas ref={camera.canvasRef} className="visually-hidden" />
        <div role="status">
          {decoded ? (
            <>
              <p className="status-ok wrap-code" style={{ whiteSpace: 'pre-wrap' }}>
                {decoded}
              </p>
              {facts.length ? (
                <dl className="qr-facts">
                  {facts.map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {upi ? (
                <p className="hint">
                  {L(
                    'Anyone can put any name in a code. Your payment app shows the real name before you pay.',
                    'कोड में कोई भी नाम लिखा जा सकता है। असली नाम पैसे देने से पहले आपका पेमेंट ऐप दिखाता है।',
                  )}
                </p>
              ) : null}
              {login ? (
                <p className="hint">
                  {L(
                    'This is the key of a two-step login. Anyone who has it can make your sign-in codes, so do not share it.',
                    'यह दो चरणों वाले लॉगिन की कुंजी है। जिसके पास यह होगी, वह आपके लॉगिन कोड बना सकता है, इसलिए इसे किसी को न दें।',
                  )}
                </p>
              ) : null}
              {notes.length ? (
                <ul className="hint">
                  {notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <p className="muted">
              {L(
                'Point the camera at a code, or add a picture of one.',
                'कैमरा कोड की तरफ़ करें, या उसकी तस्वीर डालें।',
              )}
            </p>
          )}
        </div>
        {problem ? (
          <ErrorText>
            {
              {
                none: L('No QR code found.', 'QR कोड नहीं मिला।'),
                load: L(
                  'The QR reader did not load. Check your connection and reload the page.',
                  'QR रीडर लोड नहीं हुआ। इंटरनेट देखें और पेज रीलोड करें।',
                ),
                picture: L('Could not read that image.', 'यह तस्वीर नहीं खुली।'),
                camera: L(
                  'Camera permission was denied or is unavailable.',
                  'कैमरे की अनुमति नहीं मिली या कैमरा उपलब्ध नहीं है।',
                ),
              }[problem]
            }
          </ErrorText>
        ) : null}
      </section>
      <aside className="panel">
        <DropZone
          sample="qr"
          label={L('Drop a picture of a QR code.', 'QR कोड की तस्वीर डालें।')}
          onFiles={(files) => files[0] && void readPicture(files[0])}
        />
        <div className="row" style={{ marginTop: '0.75rem' }}>
          {camera.on ? (
            <button type="button" className="btn" onClick={camera.stop}>
              {L('Stop camera', 'कैमरा बंद करें')}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setProblem(null)
                void camera.start()
              }}
            >
              {L('Open camera', 'कैमरा खोलें')}
            </button>
          )}
          {login ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setHandoff({ text: decoded, from: 'qr' })
                void navigate('/authenticator')
              }}
            >
              {L('Add to Authenticator', 'प्रमाणक में जोड़ें')}
            </button>
          ) : null}
          {decoded ? (
            <button type="button" className="btn" onClick={() => void copy(decoded)}>
              {copied ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
            </button>
          ) : null}
        </div>
        <SendTo from="qr" text={login ? undefined : decoded || undefined} />
      </aside>
    </div>
  )
}
