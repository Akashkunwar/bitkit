import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { DropZone } from '../../components/DropZone'
import { PdfGate } from '../../components/PdfGate'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import type { SignRequest } from '../../lib/signPlaces'
import { hasDigitalSignature, readRequest } from '../../lib/signRequest'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfGate } from '../../lib/usePdfGate'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { AskView } from './AskView'
import { SignView } from './SignView'
import { troubleText } from './trouble'
import './signrequest.css'

type Opened = {
  file: File
  bytes: Uint8Array
  doc: PDFDocumentProxy
  /** What the file asks for, or null when it is a plain PDF. */
  request: SignRequest | null
  certified: boolean
}

export default function SignRequestTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const gate = usePdfGate()
  const turn = useRef(0)
  const current = useRef<PDFDocumentProxy | null>(null)

  useWarmEngine(warmPdfEngines)
  useEffect(
    () => () => {
      turn.current += 1
      void destroyPdfJs(current.current)
    },
    [],
  )

  const take = async (chosen: File) => {
    const mine = (turn.current += 1)
    setBusy(false)
    setError(null)
    const [ready] = (await gate.open([chosen])) ?? []
    if (!ready || mine !== turn.current) return
    const { file, bytes } = ready
    setBusy(true)
    try {
      const request = await readRequest(bytes)
      const certified = !request && (await hasDigitalSignature(bytes))
      const doc = await openPdf(bytes)
      if (mine !== turn.current) return void destroyPdfJs(doc)
      const old = current.current
      current.current = doc
      setOpened({ file, bytes, doc, request, certified })
      void destroyPdfJs(old)
    } catch (err) {
      if (mine === turn.current) setError(troubleText(err, L))
    } finally {
      if (mine === turn.current) setBusy(false)
    }
  }

  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files[0])
  })

  return (
    <ToolLayout
      title={L('Ask for a signature', 'हस्ताक्षर माँगें')}
      lede={L(
        'Mark where people should sign, send them the PDF, and get it back signed with a record page.',
        'दिखाएँ कि कहाँ हस्ताक्षर करने हैं, PDF भेजें, और रिकॉर्ड पेज के साथ हस्ताक्षर की हुई वापस पाएँ।',
      )}
    >
      <DropZone
        accept="application/pdf,.pdf"
        label={L('Choose a PDF', 'PDF चुनें')}
        hint={L(
          'Your own file, to ask others to sign it. Or a request you received, to sign it.',
          'अपनी फ़ाइल, जिस पर दूसरों के हस्ताक्षर चाहिए। या मिला हुआ अनुरोध, जिस पर आपको हस्ताक्षर करने हैं।',
        )}
        onFiles={(files) => void take(files[0])}
      />
      <PdfGate gate={gate} />
      <StatusText busy={busy && L('Opening the PDF…', 'PDF खुल रही है…')} />
      <ErrorText>{error}</ErrorText>
      {opened?.certified ? (
        <p className="banner warn">
          {L(
            'This PDF already has a certified digital signature. Any change, this request included, makes that signature invalid.',
            'इस PDF पर पहले से प्रमाणित डिजिटल हस्ताक्षर है। कोई भी बदलाव, यह अनुरोध भी, उसे अमान्य कर देगा।',
          )}
        </p>
      ) : null}
      {!opened ? null : opened.request ? (
        <SignView
          key={`${opened.file.name} ${opened.request.fingerprint}`}
          file={opened.file}
          bytes={opened.bytes}
          doc={opened.doc}
          request={opened.request}
          onSigned={(file) => void take(file)}
        />
      ) : (
        <AskView key={`${opened.file.name} ${opened.file.lastModified}`} {...opened} />
      )}
    </ToolLayout>
  )
}
