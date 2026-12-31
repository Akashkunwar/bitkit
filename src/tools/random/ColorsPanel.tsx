import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { useShareLink, within } from '../../lib/shareLink'
import { isColour } from '../../lib/prefs'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import { colorAs, rerollSwatches, type ColorFormat, type ColorMode, type Swatch } from '../../lib/randomize'
import { CountField } from '../timers/fields'

export function ColorsPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useState<ColorMode>('pleasant')
  const [format, setFormat] = useState<ColorFormat>('hex')
  const [count, setCount] = useState(5)
  const [swatches, setSwatches] = useState<Swatch[]>(() => rerollSwatches([], 5, 'pleasant'))
  useShareLink({
    colourMode: [mode, setMode, ['pleasant', 'any']],
    colourFormat: [format, setFormat, ['hex', 'rgb', 'hsl']],
    colourCount: [count, setCount, (n) => Number.isInteger(n) && within(1, 48)(n)],
    colours: [
      swatches.map((swatch) => swatch.hex),
      (hexes) => setSwatches(hexes.map((hex) => ({ hex, locked: false }))),
      (hexes) => hexes.length > 0 && hexes.length <= 48 && hexes.every(isColour),
    ],
    locked: [
      swatches.map((swatch) => (swatch.locked ? 1 : 0)),
      (marks) => setSwatches((now) => now.map((swatch, at) => ({ ...swatch, locked: marks[at] === 1 }))),
    ],
  })
  const { copied, copy } = useCopied()

  const reroll = (nextCount = count, nextMode = mode) => setSwatches((s) => rerollSwatches(s, nextCount, nextMode))
  const all = swatches.map((s) => colorAs(s.hex, format)).join('\n')

  return (
    <>
      <Segmented
        label={L('Colours', 'रंग')}
        value={mode}
        onChange={(next) => {
          setMode(next)
          reroll(count, next)
        }}
        options={[
          { value: 'pleasant', label: L('Pleasant', 'सौम्य') },
          { value: 'any', label: L('Any', 'कोई भी') },
        ]}
      />
      <Segmented
        label={L('Format', 'फ़ॉर्मैट')}
        value={format}
        onChange={setFormat}
        options={[
          { value: 'hex', label: 'Hex' },
          { value: 'rgb', label: 'RGB' },
          { value: 'hsl', label: 'HSL' },
        ]}
      />
      <div className="random-controls">
        <CountField
          label={L('How many', 'कितने')}
          value={count}
          low={1}
          high={48}
          onChange={(next) => {
            setCount(next)
            setSwatches((s) =>
              next > s.length ? [...s, ...rerollSwatches([], next - s.length, mode)] : s.slice(0, next),
            )
          }}
        />
        <button type="button" className="btn btn-primary" onClick={() => reroll()}>
          {L('New colours', 'नए रंग')}
        </button>
        <button type="button" className="btn" onClick={() => void copy(all, 'colors')}>
          {copied === 'colors' ? L('Copied', 'कॉपी हो गया') : L('Copy all', 'सब कॉपी करें')}
        </button>
      </div>
      <ul className="rnd-swatches">
        {swatches.map((swatch, i) => {
          const text = colorAs(swatch.hex, format)
          return (
            <li key={i} className="rnd-swatch" data-locked={swatch.locked ? 'true' : undefined}>
              <span className="rnd-chip" style={{ background: swatch.hex }} aria-hidden="true" />
              <span className="rnd-code mono-val">{text}</span>
              <span className="rnd-swatch-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  aria-pressed={swatch.locked}
                  aria-label={L(`Lock ${text}`, `${text} लॉक करें`)}
                  onClick={() => setSwatches((all) => all.map((s, j) => (j === i ? { ...s, locked: !s.locked } : s)))}
                >
                  {swatch.locked ? L('Locked', 'लॉक है') : L('Lock', 'लॉक करें')}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label={L(`Copy ${text}`, `${text} कॉपी करें`)}
                  onClick={() => void copy(text, `c${i}`)}
                >
                  {copied === `c${i}` ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
                </button>
              </span>
            </li>
          )
        })}
      </ul>
      <p className="hint">
        {L(
          'Lock the colours you like, then press New colours for the rest. Pleasant keeps them soft enough to sit well together.',
          'जो रंग पसंद आएँ उन्हें लॉक करें, फिर बाकी के लिए “नए रंग” दबाएँ। “सौम्य” रंग आपस में अच्छे लगते हैं।',
        )}
      </p>
    </>
  )
}
