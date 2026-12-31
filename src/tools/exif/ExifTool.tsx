import { useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useHandoff } from '../../lib/useHandoff'
import { PhotoTags } from './PhotoTags'

export default function ExifTool() {
  const { language } = useI18n()
  const [sent, setSent] = useState<File[]>([])
  useHandoff((payload) => {
    if (payload.files?.length) setSent(payload.files)
  })
  return (
    <ToolLayout
      title="Image metadata"
      lede={
        language === 'hi'
          ? 'फ़ोटो में छिपी जगह, कैमरा, नाम और कैप्शन देखें, फिर उनके बिना कॉपी सेव करें। तस्वीर पर बना वॉटरमार्क रहता है।'
          : 'See the place, camera, names and captions hidden in photos, then save copies without them. A watermark in the picture itself stays.'
      }
    >
      <PhotoTags tool="exif" sent={sent} />
    </ToolLayout>
  )
}
