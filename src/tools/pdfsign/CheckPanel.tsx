import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { DropZone } from '../../components/DropZone'
import { PdfGate } from '../../components/PdfGate'
import { StatusText } from '../../components/StatusText'
import { useI18n } from '../../lib/i18n'
import type { SignatureResult } from '../../lib/pdfVerify'
import { usePdfGate } from '../../lib/usePdfGate'
import { SignatureList } from './SignatureList'

type Found = { name: string; results: SignatureResult[] }

export function CheckPanel({ first }: { first: File | null }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const gate = usePdfGate()
  const [found, setFound] = useState<Found | null>(null)
  const [busy, setBusy] = useState(false)
  const [damaged, setDamaged] = useState(false)
  const turn = useRef(0)

  const take = async (file: File) => {
    const mine = (turn.current += 1)
    setFound(null)
    setDamaged(false)
    setBusy(true)
    try {
      const [{ lockOf }, { checkSignatures }] = await Promise.all([
        import('../../lib/pdfUnlock'),
        import('../../lib/pdfVerify'),
      ])
      const bytes = new Uint8Array(await file.arrayBuffer())
      const lock = await lockOf(bytes).catch(() => 'open' as const)
      // Files that only forbid changes open without a password, which is enough to look.
      let password = lock === 'limited' ? '' : undefined
      if (lock === 'locked') {
        setBusy(false)
        const opened = (await gate.open([file]))?.[0]
        if (!opened || mine !== turn.current) return
        password = opened.password
        setBusy(true)
      }
      const results = await checkSignatures(bytes, password)
      if (mine === turn.current) setFound({ name: file.name, results })
    } catch (err) {
      console.warn('Could not check the signatures', err)
      if (mine === turn.current) setDamaged(true)
    } finally {
      if (mine === turn.current) setBusy(false)
    }
  }

  const start = useRef(take)
  start.current = take
  useEffect(() => {
    if (first) void start.current(first)
  }, [first])

  return (
    <div className="split">
      <section className="panel stack">
        <DropZone
          accept="application/pdf,.pdf"
          compact={Boolean(found)}
          sample={false}
          label={
            found ? L('Check another PDF', 'दूसरी PDF जाँचें') : L('Drop a signed PDF.', 'हस्ताक्षर वाली PDF डालें।')
          }
          onFiles={([file]) => file && void take(file)}
        />
        <PdfGate gate={gate} />
        <StatusText busy={busy && L('Checking the signatures…', 'हस्ताक्षर जाँचे जा रहे हैं…')}>
          {found
            ? found.results.length
              ? L(
                  `${found.name}: ${found.results.length === 1 ? '1 signature' : `${found.results.length} signatures`}`,
                  `${found.name}: ${found.results.length} हस्ताक्षर`,
                )
              : L(`${found.name} has no digital signature.`, `${found.name} में कोई डिजिटल हस्ताक्षर नहीं है।`)
            : null}
        </StatusText>
        {damaged ? (
          <p className="status-bad" role="alert">
            {L(
              'This PDF could not be read. It may be damaged. Repairing it would remove the signature, so ask for another copy.',
              'यह PDF पढ़ी नहीं जा सकी। शायद ख़राब है। ठीक करने पर हस्ताक्षर हट जाएगा, इसलिए दूसरी कॉपी माँगें।',
            )}
          </p>
        ) : null}
        {found?.results.length ? <SignatureList results={found.results} /> : null}
        {found && !found.results.length ? (
          <p className="hint">
            {L(
              'A drawn or scanned signature is only a picture, and nothing in the file can prove who made it.',
              'बनाया या स्कैन किया हुआ हस्ताक्षर सिर्फ़ तस्वीर है। फ़ाइल से साबित नहीं हो सकता कि वह किसने बनाया।',
            )}
          </p>
        ) : null}
      </section>
      <aside className="panel stack">
        <h2>{L('What this can tell you', 'इससे क्या पता चलता है')}</h2>
        <p>
          {L(
            'Whether the file is still what was signed, and which certificate was used.',
            'फ़ाइल वैसी ही है या नहीं जैसी हस्ताक्षर के समय थी, और कौन-सा सर्टिफ़िकेट इस्तेमाल हुआ।',
          )}
        </p>
        <h2>{L('What it cannot', 'क्या पता नहीं चलता')}</h2>
        <p>
          {L(
            'Anyone can make a certificate in any name. Whether its issuer is trusted, and whether it was cancelled, has to be asked on the internet, and this page sends nothing. Adobe Reader can do that check.',
            'किसी भी नाम का सर्टिफ़िकेट कोई भी बना सकता है। देने वाला भरोसेमंद है या नहीं, और सर्टिफ़िकेट रद्द तो नहीं हुआ, यह इंटरनेट पर पूछना पड़ता है, और यह पेज कुछ नहीं भेजता। यह जाँच Adobe Reader कर सकता है।',
          )}
        </p>
        <p className="hint">
          <Link to="/request-signature">
            {L('Ask someone to sign without a certificate', 'बिना सर्टिफ़िकेट के किसी से हस्ताक्षर माँगें')}
          </Link>
        </p>
      </aside>
    </div>
  )
}
