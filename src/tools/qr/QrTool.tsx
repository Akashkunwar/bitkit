import { useMemo, useState } from 'react'
import { QrCode } from 'lucide-react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { ErrorText } from '../../components/ErrorText'
import { LabelSheet } from '../../components/LabelSheet'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { downloadNamed } from '../../lib/download'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import type { QrMode } from '../../lib/qr'
import { svgBlob, svgToPng } from '../../lib/qrImage'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { ContentFields } from './ContentFields'
import { EMPTY_CONTENT, EMPTY_WIFI, KINDS, payloadFor, type Content, type Wifi } from './content'
import { DesignPanel } from './DesignPanel'
import { ManyCodes } from './ManyCodes'
import { ScanPanel } from './ScanPanel'
import { useQrDesign, type QrStyle } from './useQrDesign'
import './qr.css'

const PANELS = ['generate', 'many', 'scan'] as const
type Panel = (typeof PANELS)[number]

export default function QrTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [panel, setPanel] = useQueryMode<Panel>(PANELS, 'generate')
  const [mode, setMode] = useQueryMode<QrMode>(
    KINDS.map((kind) => kind.value),
    'url',
    'type',
  )
  const [content, setContent] = useState<Content>(EMPTY_CONTENT)
  const [wifi, setWifi] = useState<Wifi>(EMPTY_WIFI)
  const [many, setMany] = useState('')
  const [picture, setPicture] = useState<File | null>(null)
  const style = useQrDesign()

  // The Wi-Fi password stays out of it.
  useDraft('qr', { ...content, many }, ({ many: list = '', ...saved }) => {
    setContent({ ...EMPTY_CONTENT, ...saved })
    setMany(list)
  })

  useHandoff((incoming) => {
    const image = incoming.files?.find((file) => file.type.startsWith('image/'))
    if (image) {
      setPicture(image)
      setPanel('scan')
    } else if (incoming.text) {
      const { text } = incoming
      setPanel('generate')
      setMode('text')
      setContent((current) => ({ ...current, text }))
    }
  })

  return (
    <ToolLayout
      title="QR code"
      lede={L(
        'Make a QR code for a link, a UPI payment, a contact, Wi-Fi or an event, in your own shapes and colours. Make up to 500 at once, or scan one.',
        'लिंक, UPI पेमेंट, संपर्क, वाई-फ़ाई या घटना का QR कोड अपने रंग और आकार में बनाएँ। एक साथ 500 तक बनाएँ, या कोई कोड स्कैन करें।',
      )}
    >
      <Segmented
        label={L('What do you want to do?', 'आप क्या करना चाहते हैं?')}
        value={panel}
        options={[
          { value: 'generate', label: L('Generate', 'बनाएँ') },
          { value: 'many', label: L('Many at once', 'एक साथ कई') },
          { value: 'scan', label: L('Scan', 'स्कैन करें') },
        ]}
        onChange={setPanel}
      />
      {panel === 'scan' ? (
        <ScanPanel sent={picture} />
      ) : panel === 'many' ? (
        <ManyCodes text={many} onText={setMany} style={style} />
      ) : (
        <OneCode
          mode={mode}
          onMode={setMode}
          content={content}
          onContent={(change) => setContent((current) => ({ ...current, ...change }))}
          wifi={wifi}
          onWifi={(change) => setWifi((current) => ({ ...current, ...change }))}
          style={style}
        />
      )}
    </ToolLayout>
  )
}

function OneCode({ style, ...fields }: Parameters<typeof ContentFields>[0] & { style: QrStyle }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { mode, content, wifi } = fields
  const { design, draw } = style
  const { copied, copy } = useCopied()
  const [pngFailed, setPngFailed] = useState(false)

  const payload = useMemo(() => payloadFor(mode, content, wifi), [mode, content, wifi])
  const { svg, tooLong } = useMemo(() => {
    if (!payload) return { svg: '', tooLong: false }
    try {
      return { svg: draw(payload), tooLong: false }
    } catch {
      return { svg: '', tooLong: true }
    }
  }, [payload, draw])

  const downloadPng = async () => {
    setPngFailed(false)
    try {
      await downloadNamed(await svgToPng(svg, design.size), 'qr-code.png')
    } catch {
      setPngFailed(true)
    }
  }

  return (
    <div className="split">
      <section className="panel">
        {svg ? (
          <>
            <div
              className="qr-preview"
              role="img"
              aria-label={L('The QR code', 'QR कोड')}
              data-clear={design.transparent || undefined}
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <p className="hint qr-payload">
              {L(`It says (${payload.length} letters):`, `इसमें लिखा है (${payload.length} अक्षर):`)}{' '}
              <code className="wrap-code">{payload}</code>
            </p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={() => void downloadPng()}>
                {L(`Download PNG (${design.size} px)`, `PNG डाउनलोड करें (${design.size} px)`)}
              </button>
              <button type="button" className="btn" onClick={() => void downloadNamed(svgBlob(svg), 'qr-code.svg')}>
                {L('Download SVG', 'SVG डाउनलोड करें')}
              </button>
              <CopyImageButton image={() => svgToPng(svg, design.size)} />
              <button type="button" className="btn" onClick={() => void copy(svg)}>
                {copied ? L('Copied', 'कॉपी हो गया') : L('Copy SVG code', 'SVG कोड कॉपी करें')}
              </button>
            </div>
            {pngFailed ? (
              <ErrorText>
                {L(
                  'The picture could not be made. Try a smaller size, or SVG.',
                  'तस्वीर नहीं बन सकी। छोटा आकार या SVG आज़माएँ।',
                )}
              </ErrorText>
            ) : null}
          </>
        ) : (
          <div className="empty-state qr-empty">
            <QrCode size={56} strokeWidth={1.25} aria-hidden="true" />
            {tooLong ? (
              <ErrorText>
                {L(
                  'This is too much for one QR code. Make it shorter, or choose a lower damage level.',
                  'यह एक QR कोड के लिए बहुत ज़्यादा है। इसे छोटा करें, या नुक़सान सहने का कम स्तर चुनें।',
                )}
              </ErrorText>
            ) : (
              <p>{L('Fill in the boxes to make a code.', 'कोड बनाने के लिए खाने भरें।')}</p>
            )}
          </div>
        )}
      </section>
      <aside className="panel">
        <ContentFields {...fields} />
        <DesignPanel style={style} />
        <div className="qr-print">
          <LabelSheet sample={payload} renderPng={(value) => svgToPng(draw(value), 512)} />
        </div>
        <SendTo from="qr" text={payload || undefined} />
      </aside>
    </div>
  )
}
