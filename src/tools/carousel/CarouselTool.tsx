import { X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useOpenPicture } from '../../lib/image/useOpenPicture'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemoval } from '../../lib/useRemoval'
import { PostsPanel } from './PostsPanel'
import { TilesPanel } from './TilesPanel'
import './carousel.css'

const MODES = ['grid', 'carousel', 'tiles'] as const

export default function CarouselTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [mode, setMode] = useQueryMode(MODES, 'grid')
  const { picture, setPicture, opening, problem, open } = useOpenPicture()

  useHandoff((payload) => {
    if (payload.files?.length) void open(payload.files)
  })
  usePasteFiles((files) => void open(files))

  const hint = {
    grid: L(
      'One picture across 3, 6 or 9 posts, so your profile shows it whole.',
      'एक तस्वीर 3, 6 या 9 पोस्ट में, ताकि प्रोफ़ाइल पर वह पूरी दिखे।',
    ),
    carousel: L(
      'A wide picture, such as a panorama, cut into slides that join up as people swipe.',
      'चौड़ी तस्वीर, जैसे पैनोरमा, स्लाइड में कटती है जो स्वाइप करने पर जुड़ी दिखती हैं।',
    ),
    tiles: L(
      'Any number of rows and columns, or tiles of one size, in the full quality of the picture.',
      'जितनी चाहें पंक्तियाँ और कॉलम, या एक ही आकार के टुकड़े, तस्वीर की पूरी क्वालिटी में।',
    ),
  }[mode]

  return (
    <ToolLayout title="Split image" lede="Cut a picture into a profile grid, slides to swipe, or tiles of any size.">
      <Segmented
        label={L('Cut it into', 'किसमें काटें')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'grid', label: L('Profile grid', 'प्रोफ़ाइल ग्रिड') },
          { value: 'carousel', label: L('Carousel', 'कैरोसेल') },
          { value: 'tiles', label: L('Custom tiles', 'अपने हिसाब से') },
        ]}
      />
      {picture ? (
        <div className="toolbar">
          <strong>
            {picture.name}{' '}
            <span className="muted">
              · {picture.fullWidth} × {picture.fullHeight}
            </span>
          </strong>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => takeOut(picture, setPicture, null, { name: picture.name })}
          >
            <X size={15} aria-hidden="true" />
            {L('Close', 'बंद करें')}
          </button>
        </div>
      ) : (
        <DropZone
          accept="image/*,.heic,.heif"
          sample="photo"
          label={L('Drop a picture to cut up, or paste it', 'काटने के लिए तस्वीर डालें, या पेस्ट करें')}
          hint={opening ? L('Opening…', 'खुल रही है…') : hint}
          onFiles={(files) => void open(files)}
        />
      )}
      <ErrorText>{problem}</ErrorText>
      {picture?.capped ? (
        <p className="banner warn">
          {L(
            `This picture is larger than a browser can draw, so it is cut from a copy of ${picture.width} × ${picture.height}.`,
            `यह तस्वीर ब्राउज़र की सीमा से बड़ी है, इसलिए ${picture.width} × ${picture.height} की कॉपी से काटी जाती है।`,
          )}
        </p>
      ) : null}
      {!picture ? null : mode === 'tiles' ? (
        <TilesPanel picture={picture} />
      ) : (
        <PostsPanel key={mode} kind={mode} picture={picture} />
      )}
    </ToolLayout>
  )
}
