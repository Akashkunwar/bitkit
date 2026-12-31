import { useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useHandoff } from '../../lib/useHandoff'
import { useI18n } from '../../lib/i18n'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useImageList } from '../../lib/image/useImageList'
import { useQueryMode } from '../../lib/useQueryMode'
import { SpritePanel } from './SpritePanel'
import { ContactPanel } from './ContactPanel'

const TABS = ['sprite', 'contact'] as const
type Tab = (typeof TABS)[number]

export default function SheetsTool() {
  const [params] = useSearchParams()
  const { state } = useLocation()
  // Cutting a picture up was a tab here before it became a tool of its own.
  if (params.get('mode') === 'split') return <Navigate to="/split-image?mode=tiles" replace state={state} />
  return <Sheets />
}

function Sheets() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'sprite')
  const list = useImageList()
  const [notPictures, setNotPictures] = useState(false)

  const addFiles = (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(f.name))
    setNotPictures(!images.length)
    if (images.length) list.add(images)
  }

  useHandoff((payload) => {
    if (payload.files?.length) addFiles(payload.files)
  })
  usePasteFiles(addFiles)

  return (
    <ToolLayout
      title="Sprite sheet and contact sheet"
      lede="Pack icons into one sheet with its CSS, or lay photos out as thumbnails with their names."
    >
      <div className="img-seg-grid img-seg-top">
        <Segmented
          label={L('Make', 'क्या बनाएँ')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'sprite', label: L('Sprite sheet', 'स्प्राइट शीट') },
            { value: 'contact', label: L('Contact sheet', 'कॉन्टैक्ट शीट') },
          ]}
        />
      </div>
      <ErrorText report={false}>
        {notPictures ? L('Those files are not pictures.', 'ये फ़ाइलें तस्वीरें नहीं हैं।') : null}
      </ErrorText>
      {tab === 'sprite' ? <SpritePanel list={list} onFiles={addFiles} /> : null}
      {tab === 'contact' ? <ContactPanel list={list} onFiles={addFiles} /> : null}
      <p className="hint">
        {L('To cut one picture into pieces, use ', 'एक तस्वीर को टुकड़ों में काटने के लिए ')}
        <Link to="/split-image?mode=tiles">{L('Split image', 'तस्वीर काटें')}</Link>
        {L('.', ' खोलें।')}
      </p>
    </ToolLayout>
  )
}
