import { useEffect, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'

/** A plain QR code, always dark on white so that every camera reads it. */
export function QrImage({ text, label }: { text: string; label: string }) {
  const { language } = useI18n()
  const [made, setMade] = useState<{ text: string; src: string | null } | null>(null)
  useEffect(() => {
    let on = true
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'L', margin: 3 }))
      .then((svg) => on && setMade({ text, src: `data:image/svg+xml,${encodeURIComponent(svg)}` }))
      .catch(() => on && setMade({ text, src: null }))
    return () => {
      on = false
    }
  }, [text])
  if (made?.text !== text) return <div className="board-qr" aria-busy="true" />
  if (!made.src) {
    return (
      <ErrorText>
        {language === 'hi' ? 'QR कोड नहीं बना। लिंक कॉपी करें।' : 'Could not make a QR code. Copy the link instead.'}
      </ErrorText>
    )
  }
  return <img className="board-qr" src={made.src} alt={label} />
}
