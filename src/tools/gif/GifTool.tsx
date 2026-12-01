import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { GifMake } from './GifMake'
import { GifSplit } from './GifSplit'

type Mode = 'make' | 'split'

const isGif = (file: File) => file.type === 'image/gif' || /\.gif$/i.test(file.name)

export default function GifTool() {
  const [mode, setMode] = useState<Mode>('make')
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
        label="Mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'make', label: 'Make a GIF' },
          { value: 'split', label: 'Split a GIF' },
        ]}
      />
      <p className="hint">
        To make a GIF from a video clip, use <Link to="/media">Video &amp; audio trim</Link>.
      </p>
      {mode === 'make' ? (
        <GifMake incoming={incoming} onTaken={() => setIncoming(null)} />
      ) : (
        <GifSplit incoming={incoming} onTaken={() => setIncoming(null)} />
      )}
    </ToolLayout>
  )
}
