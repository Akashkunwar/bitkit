import { useEffect, useRef, type ReactNode } from 'react'
import { Download } from 'lucide-react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { canvasPicture } from '../../lib/copyImage'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import type { Output } from './work'

type Props = {
  output: Output
  /** The width of the drawing in points, before it is made sharper. */
  width: number
  draw: (canvas: HTMLCanvasElement, scale: number, mark: string | null) => void
  /** What the picture shows, for people who cannot see it. */
  label: string
  file: string
  children: ReactNode
}

/** The picture, the settings beside it, and the buttons that save it. */
export function MakerFrame({ output, width, draw, label, file, children }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const canvas = useRef<HTMLCanvasElement>(null)
  const dimensions = useRef<HTMLParagraphElement>(null)
  const mark = output.marked ? L('Mock-up', 'नमूना') : null

  useEffect(() => {
    if (!canvas.current) return
    draw(canvas.current, output.size === '1080' ? 1080 / width : 3, mark)
    if (dimensions.current) dimensions.current.textContent = `${canvas.current.width} × ${canvas.current.height} px`
  })

  const picture = () => canvasPicture(canvas.current)
  const buttons = (
    <>
      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => void picture().then((blob) => blob && downloadNamed(blob, file))}
      >
        <Download size={16} aria-hidden="true" />
        {L('Download PNG', 'PNG डाउनलोड करें')}
      </button>
      <CopyImageButton className="btn btn-block" image={picture} />
    </>
  )

  return (
    <>
      <div className="split">
        <div className="stack mock-stage">
          <canvas
            ref={canvas}
            className="mock-canvas"
            role="img"
            aria-label={label}
            data-wide={width > 480 || undefined}
          />
          <p className="hint" ref={dimensions} />
          <div className="mock-rule">
            <p>
              {L(
                'For jokes, stories, lessons and design work. Do not use these pictures to trick someone, to pose as a real person, or as proof of something that did not happen.',
                'मज़ाक, कहानी, पढ़ाई और डिज़ाइन के लिए। इन तस्वीरों से किसी को धोखा न दें, किसी असली व्यक्ति का रूप न लें, और इन्हें किसी बात का झूठा सबूत न बनाएँ।',
              )}
            </p>
            <p>
              {L(
                'BitKit is not affiliated with or approved by the apps named here. The names belong to their owners.',
                'BitKit का यहाँ लिखे ऐप से कोई संबंध नहीं है और न उनकी मंज़ूरी है। नाम उनके मालिकों के हैं।',
              )}
            </p>
          </div>
        </div>
        <aside className="panel stack pf-stack">
          {children}
          <h2>{L('Picture', 'तस्वीर')}</h2>
          <Segmented
            label={L('Width', 'चौड़ाई')}
            value={output.size}
            onChange={output.setSize}
            block
            options={[
              { value: 'large', label: L(`Sharpest, ${width * 3} px`, `सबसे साफ़, ${width * 3} px`) },
              { value: '1080', label: L('1080 px', '1080 px') },
            ]}
          />
          <label className="row mock-check">
            <input
              type="checkbox"
              checked={output.marked}
              onChange={(event) => output.setMarked(event.target.checked)}
            />
            <span>{L('Small “Mock-up” mark on the picture', 'तस्वीर पर छोटा “नमूना” निशान')}</span>
          </label>
          <SendMade from="mockup" name={file} make={picture} />
          <SaveBar panel>{buttons}</SaveBar>
        </aside>
      </div>
      <SaveBar>{buttons}</SaveBar>
    </>
  )
}
