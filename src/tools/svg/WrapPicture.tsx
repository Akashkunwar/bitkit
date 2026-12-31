import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { rasterToSvg } from '../../lib/svgConvert'
import { useCopied } from '../../lib/useCopied'
import { useSent } from './useSent'

type Made = { file: File; svg: string; url: string }

export function WrapPicture({ sent }: { sent: File[] }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const [made, setMade] = useState<Made | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made])

  const open = async (file: File | undefined) => {
    if (!file) return
    const mine = (latest.current += 1)
    setBusy(true)
    setError(null)
    setMade(null)
    try {
      const svg = await rasterToSvg(file)
      if (latest.current !== mine) return
      const out = new File([svg], `${file.name.replace(/\.[^.]+$/, '') || 'picture'}.svg`, { type: 'image/svg+xml' })
      setMade({ file: out, svg, url: URL.createObjectURL(out) })
    } catch (problem) {
      if (latest.current === mine) setError(problem instanceof Error ? problem.message : 'Could not decode this image.')
    } finally {
      if (latest.current === mine) setBusy(false)
    }
  }
  useSent(sent, (files) => void open(files[0]))

  return (
    <section className="panel stack">
      <p className="hint">
        {L(
          'Puts the picture as it is inside an SVG file, for programs that only take SVG. It does not get sharper. For real shapes choose “Picture to shapes”.',
          'तस्वीर को जैसी है वैसी ही SVG फ़ाइल में रखता है, उन प्रोग्राम के लिए जो सिर्फ़ SVG लेते हैं। तस्वीर और साफ़ नहीं होती। असली आकृतियों के लिए “तस्वीर से आकृतियाँ” चुनें।',
        )}
      </p>
      <DropZone
        accept="image/*"
        compact={!!made}
        label={made ? L('Another picture', 'दूसरी तस्वीर') : L('Drop a picture', 'तस्वीर यहाँ छोड़ें')}
        onFiles={(files) => void open(files[0])}
      />
      {made ? (
        <div className="svg-stage">
          <img src={made.url} alt={L('The picture inside the SVG', 'SVG के भीतर की तस्वीर')} />
        </div>
      ) : null}
      <StatusText busy={busy && L('Working…', 'काम चल रहा है…')}>
        {made
          ? L(
              `${made.file.name}, ${formatBytes(made.file.size)}, is ready.`,
              `${made.file.name}, ${formatBytes(made.file.size)}, तैयार है।`,
            )
          : null}
      </StatusText>
      <ErrorText>{error}</ErrorText>
      {made ? (
        <>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void downloadNamed(made.file, made.file.name)}
            >
              <Download size={16} aria-hidden="true" />
              {L('Download SVG', 'SVG डाउनलोड करें')}
            </button>
            <button type="button" className="btn" onClick={() => void copy(made.svg, 'svg')}>
              {copied === 'svg' ? L('Copied', 'कॉपी हो गया') : L('Copy code', 'कोड कॉपी करें')}
            </button>
          </div>
          <SendTo from="svg" files={[made.file]} />
        </>
      ) : null}
    </section>
  )
}
