import { useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { smallPhoto } from './pictures'

export function PhotoFailed() {
  const { language } = useI18n()
  return (
    <ErrorText report={false}>
      {language === 'hi'
        ? 'यह तस्वीर नहीं खुल सकी। दूसरी चुनें।'
        : 'This picture could not be opened. Try another one.'}
    </ErrorText>
  )
}

type Props = {
  children: ReactNode
  /** The picture in use, which gets a small preview and a remove button. */
  photo?: string
  side: number
  onPhoto: (address: string) => void
  onRemove?: () => void
  removeLabel?: string
}

export function PhotoButton({ children, photo, side, onPhoto, onRemove, removeLabel }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [failed, setFailed] = useState(false)
  const open = async (file: File | undefined) => {
    if (!file) return
    setFailed(false)
    try {
      onPhoto(await smallPhoto(file, side))
    } catch {
      setFailed(true)
    }
  }
  return (
    <>
      <span className="row mock-photo">
        {photo ? <img src={photo} alt="" /> : null}
        <button type="button" className="btn" onClick={() => input.current?.click()}>
          {children}
        </button>
        {photo && onRemove ? (
          <button type="button" className="btn btn-icon" aria-label={removeLabel} onClick={onRemove}>
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
        <input
          ref={input}
          type="file"
          hidden
          accept="image/*,.heic,.heif"
          onChange={(event) => {
            void open(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </span>
      {failed ? <PhotoFailed /> : null}
    </>
  )
}
