import { useNavigate } from 'react-router-dom'
import { PanelsTopLeft } from 'lucide-react'
import { useEmbed } from '../lib/embedContext'
import { setHandoff } from '../lib/handoff'
import { useI18n } from '../lib/i18n'

type Props = {
  from: string
  /** Colours or fonts as CSS. Anything readColourList reads will do. */
  text?: string
  /** A font file. */
  files?: File[]
}

/** Opens the sample website with these colours or fonts on it. */
export function SeeOnSite({ from, text, files }: Props) {
  const navigate = useNavigate()
  const { language } = useI18n()
  const embedded = useEmbed() !== null
  if (embedded || (!text?.trim() && !files?.length)) return null
  return (
    <button
      type="button"
      className="btn"
      onClick={() => {
        setHandoff({ from, text, files })
        void navigate('/sample-website', { state: { handoff: Date.now() } })
      }}
    >
      <PanelsTopLeft size={16} aria-hidden="true" />
      {language === 'hi' ? 'नमूना वेबसाइट पर देखें' : 'See it on a sample website'}
    </button>
  )
}
