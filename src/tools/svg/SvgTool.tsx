import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { ConvertSvg } from './ConvertSvg'
import { TracePicture } from './TracePicture'
import { WrapPicture } from './WrapPicture'
import './svg.css'

const MODE_IDS = ['svg2png', 'trace', 'png2svg'] as const
const isSvg = (file: File) => file.type === 'image/svg+xml' || /\.svgz?$/i.test(file.name)

export default function SvgTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<(typeof MODE_IDS)[number]>(MODE_IDS, 'svg2png')
  // Files from another tool. Each batch is a new list, so sending the same file twice works.
  const [sent, setSent] = useState<File[]>([])

  useHandoff((payload) => {
    const { text } = payload
    const list = payload.files?.length
      ? payload.files
      : text && /<svg[\s>]/i.test(text)
        ? [new File([text], 'drawing.svg', { type: 'image/svg+xml' })]
        : []
    if (!list.length) return
    const drawings = list.filter(isSvg)
    if (drawings.length) setMode('svg2png')
    else if (mode === 'svg2png') setMode('trace')
    setSent(drawings.length ? drawings : list)
  })

  return (
    <ToolLayout
      title="SVG convert"
      lede="SVG to PNG, JPG, WebP or PDF at the size you type, or a picture traced into real SVG shapes."
    >
      <Segmented
        label={L('What to do', 'क्या करना है')}
        value={mode}
        options={[
          { value: 'svg2png', label: L('SVG to picture', 'SVG से तस्वीर') },
          { value: 'trace', label: L('Picture to shapes', 'तस्वीर से आकृतियाँ') },
          { value: 'png2svg', label: L('Picture inside an SVG', 'SVG के भीतर तस्वीर') },
        ]}
        onChange={(next) => {
          setSent([])
          setMode(next)
        }}
      />
      {mode === 'svg2png' ? <ConvertSvg sent={sent} /> : null}
      {mode === 'trace' ? <TracePicture sent={sent} /> : null}
      {mode === 'png2svg' ? <WrapPicture sent={sent} /> : null}
    </ToolLayout>
  )
}
