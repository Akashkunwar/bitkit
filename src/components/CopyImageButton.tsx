import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { announce } from '../lib/announce'
import { canCopyImages, copyImage, type PictureSource } from '../lib/copyImage'
import { useI18n } from '../lib/i18n'
import { ErrorText } from './ErrorText'
import './copyImage.css'

type Props = {
  /** The picture, or a function that draws it when the button is pressed. The button shows once there is one. */
  image: PictureSource
  disabled?: boolean
  className?: string
  /** For a row of a list: only the icon, with this file name for screen readers. */
  name?: string
}

/** "Copy image", for beside Download. Shows nothing in a browser that cannot copy pictures. */
export function CopyImageButton({ image, disabled, name, className = name ? 'icon-btn icon-btn-sm' : 'btn' }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [state, setState] = useState<'idle' | 'busy' | 'copied' | 'failed'>('idle')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  if (!image || !canCopyImages()) return null

  const copy = async () => {
    window.clearTimeout(timer.current)
    setState('busy')
    if (!(await copyImage(image))) return setState('failed')
    setState('copied')
    announce(L('Picture copied', 'तस्वीर कॉपी हो गई'))
    timer.current = window.setTimeout(() => setState('idle'), 2000)
  }

  const words =
    state === 'copied'
      ? L('Copied', 'कॉपी हो गई')
      : state === 'busy'
        ? L('Copying…', 'कॉपी हो रही है…')
        : name
          ? L(`Copy ${name}`, `${name} कॉपी करें`)
          : L('Copy image', 'तस्वीर कॉपी करें')
  const size = name ? 15 : 16

  return (
    <>
      <button
        type="button"
        className={`${className} copy-image`}
        disabled={disabled || state === 'busy'}
        aria-label={name ? words : undefined}
        title={name ? words : undefined}
        onClick={() => void copy()}
      >
        {state === 'copied' ? <Check size={size} aria-hidden="true" /> : <Copy size={size} aria-hidden="true" />}
        {name ? null : words}
      </button>
      <ErrorText as="span">
        {state === 'failed'
          ? L(
              'This browser did not let the picture be copied. Download it instead.',
              'इस ब्राउज़र ने तस्वीर कॉपी नहीं करने दी। इसे डाउनलोड करें।',
            )
          : null}
      </ErrorText>
    </>
  )
}
