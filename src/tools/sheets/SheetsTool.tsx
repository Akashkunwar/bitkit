import { useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useImageList } from '../../lib/image/useImageList'
import { SpritePanel } from './SpritePanel'
import { ContactPanel } from './ContactPanel'
import { GridSplitPanel } from './GridSplitPanel'

type Tab = 'sprite' | 'contact' | 'split'

export default function SheetsTool() {
  const [tab, setTab] = useState<Tab>('sprite')
  const list = useImageList()
  const [splitFile, setSplitFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)

  const addFiles = (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(f.name))
    if (!images.length) {
      setError('Those files are not images.')
      return
    }
    setError(null)
    if (tab === 'split') setSplitFile(images[0])
    else list.add(images)
  }

  useHandoff((payload) => {
    const images = payload.files?.filter((f) => f.type.startsWith('image/')) ?? []
    if (!images.length) return
    // One picture is most likely meant to be cut up; several, to be packed.
    if (images.length === 1) {
      setTab('split')
      setSplitFile(images[0])
    } else list.add(images)
  })
  usePasteFiles(addFiles)

  return (
    <ToolLayout title="Sprite & grid" lede="Pack icons into a sprite sheet, make a contact sheet, or cut a grid.">
      <Segmented
        label="Make"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'sprite', label: 'Sprite sheet' },
          { value: 'contact', label: 'Contact sheet' },
          { value: 'split', label: 'Grid split' },
        ]}
      />
      {error ? (
        <p className="status-bad" role="alert">
          {error}
        </p>
      ) : null}
      {tab === 'sprite' ? <SpritePanel list={list} onFiles={addFiles} /> : null}
      {tab === 'contact' ? <ContactPanel list={list} onFiles={addFiles} /> : null}
      {tab === 'split' ? <GridSplitPanel file={splitFile} onFile={setSplitFile} /> : null}
    </ToolLayout>
  )
}
