import { useState } from 'react'
import { Share2 } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { canShare, shareOut, type SharePayload } from '../lib/share'
import { useTouch } from '../lib/useMedia'
import { ErrorText } from './ErrorText'

type Props = SharePayload & {
  /** Makes the files when pressed; `files` then only says what kind they will be. */
  prepare?: () => Promise<File[] | null>
  className?: string
}

/**
 * Share, for phones and tablets that have a share sheet. Draws nothing
 * anywhere else, so it can sit beside every Download button.
 */
export function ShareButton({ files, text, prepare, className = 'btn' }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const touch = useTouch()
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState<File[] | null>(null)
  const [failed, setFailed] = useState(false)

  if (!touch || !canShare({ files, text })) return null

  const share = async () => {
    setFailed(false)
    setBusy(true)
    try {
      const made = prepare ? (ready ?? (await prepare())) : files
      if (made === null) return
      const result = await shareOut({ files: made, text })
      // Making the file took so long that the press no longer counts. Keep it for the next one.
      setReady(result === 'blocked' && prepare ? (made ?? null) : null)
      setFailed(result === 'failed' || (result === 'blocked' && !prepare))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={() => void share()}>
        <Share2 size={16} aria-hidden="true" />
        {busy
          ? L('Getting it ready…', 'तैयार हो रही है…')
          : ready
            ? L('Ready. Tap to share', 'तैयार है। शेयर करने के लिए टैप करें')
            : L('Share', 'शेयर करें')}
      </button>
      <ErrorText as="span">
        {!failed
          ? null
          : files?.length
            ? L('Could not share it. Download it instead.', 'शेयर नहीं हो सका। इसे डाउनलोड करें।')
            : L('Could not share it. Copy it instead.', 'शेयर नहीं हो सका। इसे कॉपी करें।')}
      </ErrorText>
    </>
  )
}
