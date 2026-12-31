import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { GifMake } from './GifMake'
import { GifSplit } from './GifSplit'
import './gif.css'

const MODE_IDS = ['make', 'split'] as const
type Mode = (typeof MODE_IDS)[number]

const isGif = (file: File) => file.type === 'image/gif' || /\.gif$/i.test(file.name)

export default function GifTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'make')
  // Files that arrive by paste or Send to, handed to whichever mode takes them.
  const [incoming, setIncoming] = useState<{ files: File[]; id: number } | null>(null)

  const take = (files: File[]) => {
    if (!files.length) return
    // A single GIF most likely wants splitting; anything else becomes frames.
    const next: Mode = files.length === 1 && isGif(files[0]) ? 'split' : 'make'
    setMode(next)
    setIncoming({ files, id: Date.now() })
  }

  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })
  usePasteFiles((files) => {
    if (mode === 'split' && files.some(isGif)) setIncoming({ files, id: Date.now() })
    else if (mode === 'make') setIncoming({ files, id: Date.now() })
  })

  return (
    <ToolLayout title="GIF maker" lede="Pictures into an animated GIF, or a GIF back into frames.">
      <Segmented
        label={L('What to do', 'क्या करना है')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'make', label: L('Make a GIF', 'GIF बनाएँ') },
          { value: 'split', label: L('Split a GIF', 'GIF के फ़्रेम निकालें') },
        ]}
      />
      {mode === 'make' ? (
        <GifMake incoming={incoming} onTaken={() => setIncoming(null)} />
      ) : (
        <GifSplit incoming={incoming} onTaken={() => setIncoming(null)} />
      )}
      <p className="hint">
        {language === 'hi' ? (
          <>
            वीडियो से GIF बनाने के लिए <Link to="/media">वीडियो और ऑडियो ट्रिम</Link> खोलें। तैयार GIF को काटने या छोटा
            करने के लिए <Link to="/gif-editor">GIF एडिटर</Link> खोलें।
          </>
        ) : (
          <>
            To make a GIF from a video, open <Link to="/media">Video &amp; audio trim</Link>. To crop or shrink a
            finished GIF, open the <Link to="/gif-editor">GIF editor</Link>.
          </>
        )}
      </p>
    </ToolLayout>
  )
}
