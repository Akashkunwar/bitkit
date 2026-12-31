import { useEffect, useState } from 'react'
import { Maximize2, RotateCw, X } from 'lucide-react'
import { useI18n } from '../../../lib/i18n'
import { useMedia } from '../../../lib/useMedia'

const KEY = 'bitkit.games.turn-hint'

const seen = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Shown once, above a wide stage on a phone held upright, where the picture is
 * a thin strip. It goes for good when the phone is turned or it is closed.
 */
export function TurnHint({ wide, onFullscreen }: { wide: boolean; onFullscreen: (() => void) | null }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const upright = useMedia('(orientation: portrait) and (max-width: 640px) and (pointer: coarse)')
  const sideways = useMedia('(orientation: landscape) and (max-height: 560px) and (pointer: coarse)')
  const [done, setDone] = useState(seen)
  const close = () => {
    setDone(true)
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* shown again next time */
    }
  }
  useEffect(() => {
    if (wide && sideways && !done) close()
  }, [wide, sideways, done])

  if (!wide || !upright || done) return null
  return (
    <div className="game-turn">
      <RotateCw size={18} aria-hidden="true" />
      <p>{L('Turn your phone sideways for a bigger picture.', 'बड़ी तस्वीर के लिए फ़ोन को आड़ा घुमाएँ।')}</p>
      {onFullscreen ? (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            close()
            onFullscreen()
          }}
        >
          <Maximize2 size={14} aria-hidden="true" /> {L('Full screen', 'पूरी स्क्रीन')}
        </button>
      ) : null}
      <button
        type="button"
        className="icon-btn icon-btn-sm"
        onClick={close}
        aria-label={L('Close this tip', 'यह सुझाव बंद करें')}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  )
}
