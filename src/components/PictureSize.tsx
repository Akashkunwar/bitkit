import { useState } from 'react'
import { useI18n } from '../lib/i18n'
import { MOST_SIDE, PICTURE_SIZES, sizeNamed } from '../lib/pictureSizes'
import { WholeInput } from './WholeInput'

type Props = { width: number; height: number; onChange: (width: number, height: number) => void }

/** The size of a picture that is made from nothing: a ready one, or any two numbers. */
export function PictureSize({ width, height, onChange }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [typing, setTyping] = useState(false)
  const named = typing ? null : sizeNamed(width, height)
  return (
    <>
      <label className="field">
        <span>{L('Size', 'आकार')}</span>
        <select
          className="text-input"
          value={named?.id ?? 'own'}
          onChange={(event) => {
            const next = PICTURE_SIZES.find((size) => size.id === event.target.value)
            setTyping(!next)
            if (next) onChange(next.width, next.height)
          }}
        >
          {PICTURE_SIZES.map((size) => (
            <option key={size.id} value={size.id}>
              {L(size.en, size.hi)} · {size.width} × {size.height}
            </option>
          ))}
          <option value="own">{L('My own size', 'मेरा आकार')}</option>
        </select>
      </label>
      {named ? null : (
        <div className="row picture-size">
          <WholeInput
            label={L('Width, px', 'चौड़ाई, px')}
            value={width}
            min={16}
            max={MOST_SIDE}
            onChange={(next) => onChange(next, height)}
          />
          <WholeInput
            label={L('Height, px', 'ऊँचाई, px')}
            value={height}
            min={16}
            max={MOST_SIDE}
            onChange={(next) => onChange(width, next)}
          />
        </div>
      )}
    </>
  )
}
