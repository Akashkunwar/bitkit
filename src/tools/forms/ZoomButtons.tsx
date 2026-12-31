import { ZoomIn, ZoomOut } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { ZOOMS } from './sides'

export function ZoomButtons({ step, onStep }: { step: number; onStep: (step: number) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label={L('Smaller', 'छोटा करें')}
        disabled={step === 0}
        onClick={() => onStep(step - 1)}
      >
        <ZoomOut size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={L('Larger', 'बड़ा करें')}
        disabled={step === ZOOMS.length - 1}
        onClick={() => onStep(step + 1)}
      >
        <ZoomIn size={18} aria-hidden="true" />
      </button>
    </>
  )
}
