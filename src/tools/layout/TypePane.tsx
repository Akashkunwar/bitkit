import { useMemo, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { useI18n } from '../../lib/i18n'
import { fluidClamp } from '../../lib/units'
import { useCopied } from '../../lib/useCopied'
import { useRemembered } from '../../lib/useRemembered'

const number = (text: string) => (text.trim() ? Number(text) : NaN)
/** Enough places for any screen, without the stray digits of 0.1 + 0.2. */
const short = (value: number) => String(Number(value.toFixed(5)))

/** Pixels to rem and back, and a font size that grows with the screen. */
export function TypePane() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const [root, setRoot] = useState('16')
  const [px, setPx] = useState('24')
  const [rem, setRem] = useState('1.5')
  const [size, setSize] = useState({ min: '16', max: '32', from: '360', to: '1240' })
  useRemembered('layout:type', {
    typeRoot: [root, setRoot],
    typePx: [px, setPx],
    typeRem: [rem, setRem],
    typeSize: [size, setSize],
  })
  const base = number(root)

  const clamp = useMemo(() => {
    const [min, max, from, to] = [size.min, size.max, size.from, size.to].map(number)
    if (![min, max, from, to, base].every(Number.isFinite)) return null
    if (min <= 0 || max <= min || from <= 0 || to <= from || base <= 0) return null
    return fluidClamp(min, max, from, to, base)
  }, [size, base])

  const box = (label: string, value: string, change: (next: string) => void) => (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        inputMode="decimal"
        value={value}
        onChange={(event) => change(event.target.value)}
      />
    </label>
  )

  return (
    <div className="split">
      <section className="panel stack">
        <h2 className="dz-heading">{L('Pixels and rem', 'पिक्सेल और rem')}</h2>
        {box(L('Root font size (px)', 'मूल फ़ॉन्ट आकार (px)'), root, (next) => {
          setRoot(next)
          const now = number(next)
          if (now > 0 && Number.isFinite(number(px))) setRem(short(number(px) / now))
        })}
        <div className="conv-pair">
          {box('px', px, (next) => {
            setPx(next)
            if (base > 0 && Number.isFinite(number(next))) setRem(short(number(next) / base))
          })}
          {box('rem', rem, (next) => {
            setRem(next)
            if (base > 0 && Number.isFinite(number(next))) setPx(short(number(next) * base))
          })}
        </div>
        {base > 0 && Number.isFinite(number(px)) && Number.isFinite(number(rem)) ? (
          <p className="big-answer">
            {px}px = {rem}rem
          </p>
        ) : (
          <ErrorText>
            {L('Type plain numbers. The root size must be above 0.', 'सिर्फ़ अंक लिखें। मूल आकार 0 से बड़ा हो।')}
          </ErrorText>
        )}
      </section>
      <section className="panel stack">
        <h2 className="dz-heading">{L('A size that grows with the screen', 'स्क्रीन के साथ बढ़ने वाला आकार')}</h2>
        <div className="conv-pair">
          {box(L('Smallest (px)', 'सबसे छोटा (px)'), size.min, (min) => setSize((all) => ({ ...all, min })))}
          {box(L('Largest (px)', 'सबसे बड़ा (px)'), size.max, (max) => setSize((all) => ({ ...all, max })))}
          {box(L('From screen width (px)', 'स्क्रीन की चौड़ाई से (px)'), size.from, (from) =>
            setSize((all) => ({ ...all, from })),
          )}
          {box(L('To screen width (px)', 'स्क्रीन की चौड़ाई तक (px)'), size.to, (to) =>
            setSize((all) => ({ ...all, to })),
          )}
        </div>
        {clamp ? (
          <>
            <textarea
              className="code-area conv-clamp"
              rows={3}
              readOnly
              aria-label={L('CSS for the font size', 'फ़ॉन्ट आकार का CSS')}
              value={clamp}
            />
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => void copy(clamp, 'clamp')}>
                {copied === 'clamp' ? L('Copied', 'कॉपी हुआ') : L('Copy CSS', 'CSS कॉपी करें')}
              </button>
            </div>
            <SendTo from="layout" text={clamp} />
          </>
        ) : (
          <ErrorText>
            {L(
              'The largest size and the widest screen must be bigger than the smallest ones.',
              'सबसे बड़ा आकार और सबसे चौड़ी स्क्रीन, छोटे वालों से बड़े होने चाहिए।',
            )}
          </ErrorText>
        )}
      </section>
    </div>
  )
}
