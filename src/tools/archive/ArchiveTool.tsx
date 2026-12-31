import { useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { fileKind, handoffFiles } from '../../lib/handoff'
import { useHandoff } from '../../lib/useHandoff'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { OpenPanel } from './OpenPanel'
import { PackPanel } from './PackPanel'
import './archive.css'

const MODE_IDS = ['pack', 'open'] as const
type Mode = (typeof MODE_IDS)[number]

export type Arrived = { files: File[] }

export default function ArchiveTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'pack')
  const [toPack, setToPack] = useState<Arrived | null>(null)
  const [toOpen, setToOpen] = useState<Arrived | null>(null)

  useHandoff((payload) => {
    const files = handoffFiles(payload)
    if (!files.length) return
    // A lone archive was sent here to be opened, not to be packed into another one.
    const opens = files.length === 1 && fileKind(files[0]) === 'zip'
    setMode(opens ? 'open' : 'pack')
    if (opens) setToOpen({ files })
    else setToPack({ files })
  })

  return (
    <ToolLayout
      title={L('ZIP archive', 'ZIP आर्काइव')}
      lede={L(
        'Pack files and folders into a ZIP, with a password if you like, or open a ZIP, RAR, 7z or TAR and take out what you need.',
        'फ़ाइलों और फ़ोल्डरों की ZIP बनाएँ, चाहें तो पासवर्ड के साथ, या ZIP, RAR, 7z या TAR खोलकर ज़रूरत की चीज़ निकालें।',
      )}
    >
      <Segmented
        label={L('Mode', 'मोड')}
        value={mode}
        options={[
          { value: 'pack', label: L('Make an archive', 'आर्काइव बनाएँ') },
          { value: 'open', label: L('Open an archive', 'आर्काइव खोलें') },
        ]}
        onChange={setMode}
      />
      {/* Both stay on the page, so that changing the mode keeps what was added. */}
      <PackPanel active={mode === 'pack'} arrived={toPack} />
      <OpenPanel active={mode === 'open'} arrived={toOpen} />
    </ToolLayout>
  )
}
