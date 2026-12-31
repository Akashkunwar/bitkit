import { useState } from 'react'
import { FolderBatch } from '../../components/FolderBatch'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useHandoff } from '../../lib/useHandoff'
import { PhotoTags } from '../exif/PhotoTags'

const EXTENSIONS = ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'heic', 'heif', 'avif', 'jxl', 'gif', 'bmp', 'tif', 'tiff']

export default function StripTool() {
  const { language } = useI18n()
  const [sent, setSent] = useState<File[]>([])
  useHandoff((payload) => {
    if (payload.files?.length) setSent(payload.files)
  })
  return (
    <ToolLayout
      title="Strip metadata"
      lede={
        language === 'hi'
          ? 'एक साथ कई फ़ोटो से लोकेशन, कैमरा और दूसरे छिपे टैग हटाएँ। चाहें तो कॉपीराइट और कैप्शन रखें। तस्वीर पर बना वॉटरमार्क रहता है।'
          : 'Take the location, camera and other hidden tags out of many photos at once. Keep the copyright and caption if you like. A watermark in the picture itself stays.'
      }
    >
      <PhotoTags
        tool="strip"
        sent={sent}
        folder={(clean) => (
          <FolderBatch
            extensions={EXTENSIONS}
            outputFolder="stripped"
            label={language === 'hi' ? 'पूरा फ़ोल्डर साफ़ करें' : 'Clean a whole folder'}
            process={clean}
          />
        )}
      />
    </ToolLayout>
  )
}
