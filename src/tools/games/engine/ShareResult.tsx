import { useState } from 'react'
import { Check, Copy, Share2 } from 'lucide-react'
import { copyText } from '../../../lib/useCopied'
import { useI18n } from '../../../lib/i18n'

/**
 * Copy result, and Share where the device has a share sheet. The text is
 * built here and handed to the clipboard or the sheet; nothing is sent.
 */
export function ShareResult({ text }: { text: () => string }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const copy = async () => {
    const ok = await copyText(text())
    setState(ok ? 'copied' : 'failed')
    if (ok) window.setTimeout(() => setState((now) => (now === 'copied' ? 'idle' : now)), 2000)
  }
  const share = async () => {
    try {
      await navigator.share({ text: text() })
    } catch (error) {
      // Closing the sheet is not a failure. Anything else falls back to copying.
      if ((error as DOMException)?.name !== 'AbortError') await copy()
    }
  }

  return (
    <div className="game-share">
      <button type="button" className="btn btn-sm" onClick={() => void copy()}>
        {state === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        {state === 'copied' ? L('Copied', 'कॉपी हो गया') : L('Copy result', 'नतीजा कॉपी करें')}
      </button>
      {canShare ? (
        <button type="button" className="btn btn-sm" onClick={() => void share()}>
          <Share2 size={14} aria-hidden="true" /> {L('Share', 'साझा करें')}
        </button>
      ) : null}
      {state === 'failed' ? (
        <p className="game-share-error" role="alert">
          {L('Could not copy. Your browser blocked it.', 'कॉपी नहीं हुआ। ब्राउज़र ने रोक दिया।')}
        </p>
      ) : (
        <span className="visually-hidden" role="status">
          {state === 'copied' ? L('Result copied', 'नतीजा कॉपी हो गया') : ''}
        </span>
      )}
    </div>
  )
}
