import { useCopied } from '../lib/useCopied'
import { useI18n } from '../lib/i18n'
import { useUnsavedWork } from '../lib/unsaved'

type Props = {
  /** True while the last change could not be saved. */
  failed: boolean
  /** What would be lost, as text to copy. Empty when there is nothing on the page yet. */
  text: string
  onRetry: () => void
}

/** For a tool that saves by itself: what to show when the browser refuses. Leaving the page then asks first. */
export function NotSaved({ failed, text, onRetry }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied(1600)
  useUnsavedWork(failed ? text : null)
  if (!failed) return null
  return (
    <div className="banner warn" role="alert">
      <p>
        {!text
          ? L(
              'The storage of this browser could not be opened, so nothing you write here would be kept. It may be switched off, as in some private windows.',
              'इस ब्राउज़र का स्टोरेज नहीं खुल सका, इसलिए यहाँ लिखा हुआ कुछ भी नहीं बचेगा। शायद स्टोरेज बंद है, जैसे कुछ प्राइवेट विंडो में होता है।',
            )
          : L(
              'Your last change could not be saved. The storage of this browser may be full or switched off. Copy your list before you close the page.',
              'आखिरी बदलाव सेव नहीं हो सका। शायद इस ब्राउज़र का स्टोरेज भरा है या बंद है। पेज बंद करने से पहले अपनी सूची कॉपी कर लें।',
            )}
      </p>
      <div className="row">
        {text ? (
          <button type="button" className="btn btn-primary" onClick={() => void copy(text)}>
            {copied ? L('Copied', 'कॉपी हो गया') : L('Copy the list', 'सूची कॉपी करें')}
          </button>
        ) : null}
        <button type="button" className="btn" onClick={onRetry}>
          {L('Try again', 'फिर कोशिश करें')}
        </button>
      </div>
    </div>
  )
}
