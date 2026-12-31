import { CloudOff } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { useOffline } from '../lib/useOffline'
import './offlineMark.css'

type Props = {
  toolId: string
  /** Only the sign, for a narrow list. Screen readers get the words either way. */
  small?: boolean
}

/** While there is no connection: a mark on a tool that is not stored on this device. Otherwise nothing. */
export function OfflineMark({ toolId, small }: Props) {
  const { offline, ready } = useOffline()
  const { language } = useI18n()
  if (!offline || !ready || ready.has(toolId)) return null
  const text = language === 'hi' ? 'ऑफ़लाइन नहीं खुलेगा' : 'Needs a connection'
  return (
    <span className="offline-mark" title={text}>
      <CloudOff size={13} aria-hidden="true" />
      <span className={small ? 'visually-hidden' : undefined}>{text}</span>
    </span>
  )
}
