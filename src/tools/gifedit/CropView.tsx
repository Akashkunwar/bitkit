import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import type { ParsedGif } from '../../lib/gifDecode'
import type { GifCrop } from '../../lib/gifEdit'
import { useI18n } from '../../lib/i18n'
import { cropToShape, NO_EDIT } from '../../lib/photoEdit'
import { CropStage } from '../finish/CropStage'
import '../finish/photoEditor.css'
import { useStill } from './still'

const SHAPES = { free: 0, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 }
type Shape = keyof typeof SHAPES

type Props = { gif: ParsedGif; frame: number; crop: GifCrop | null; onCrop: (crop: GifCrop | null) => void }

export function CropView({ gif, frame, crop, onCrop }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [shape, setShape] = useState<Shape>('free')
  const still = useStill(gif, frame)
  const size = { width: gif.width, height: gif.height }
  const put = (box: GifCrop | null) => {
    if (!box) return onCrop(null)
    const x = Math.round(box.x)
    const y = Math.round(box.y)
    onCrop({
      x,
      y,
      width: Math.max(1, Math.min(gif.width - x, Math.round(box.width))),
      height: Math.max(1, Math.min(gif.height - y, Math.round(box.height))),
    })
  }
  return (
    <div className="stack gifedit-crop">
      <Segmented
        label={L('Shape', 'आकृति')}
        value={shape}
        onChange={(next) => {
          setShape(next)
          if (SHAPES[next]) put(cropToShape(crop, size, SHAPES[next]))
        }}
        options={(Object.keys(SHAPES) as Shape[]).map((value) => ({
          value,
          label: value === 'free' ? L('Free', 'कोई भी') : value,
        }))}
      />
      {still ? (
        <CropStage
          source={still}
          full={size}
          edit={{ ...NO_EDIT, crop }}
          shape={SHAPES[shape] || undefined}
          onCrop={put}
        />
      ) : null}
      <p className="hint">
        {crop
          ? `${crop.width} × ${crop.height} px`
          : L('Drag over the part you want to keep.', 'जो हिस्सा रखना है उस पर खींचें।')}
      </p>
    </div>
  )
}
