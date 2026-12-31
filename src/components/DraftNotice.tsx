import { useEffect } from 'react'
import { RotateCcw, X } from 'lucide-react'
import { announce } from '../lib/announce'
import { useDraftOffers } from '../lib/drafts'
import { useI18n } from '../lib/i18n'
import { useUndo } from '../lib/undo'

/** Offers back what was typed before a refresh or a visit to another page. Tools opt in with useDraft. */
export function DraftNotice() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const offers = useDraftOffers()
  const undo = useUndo()
  const found = offers.length > 0
  const heading = L('You left something here', 'आपका पिछला लिखा हुआ मौजूद है')

  useEffect(() => {
    if (found) announce(heading)
  }, [found, heading])

  if (!found) return null
  const preview = offers.map((offer) => offer.preview).find(Boolean)

  return (
    <div className="draft-notice no-print" role="group" aria-label={heading}>
      <p>
        <strong>{heading}</strong>
        {preview ? <span dir="auto">{preview}</span> : null}
      </p>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          const back = offers.map((offer) => offer.restore())
          undo.push({
            label: L('Restored what you had', 'पिछला लिखा हुआ वापस आया'),
            undo: () => back.forEach((run) => run()),
          })
        }}
      >
        <RotateCcw size={16} aria-hidden="true" />
        {L('Restore what you had', 'पिछला वापस लाएँ')}
      </button>
      <button
        type="button"
        className="icon-btn btn-ghost"
        aria-label={L('Do not restore', 'वापस न लाएँ')}
        title={L('Do not restore', 'वापस न लाएँ')}
        onClick={() => offers.forEach((offer) => offer.dismiss())}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  )
}
