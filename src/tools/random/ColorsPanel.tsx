import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { useCopied } from '../../lib/useCopied'
import { colorAs, rerollSwatches, type ColorFormat, type ColorMode, type Swatch } from '../../lib/randomize'

export function ColorsPanel() {
  const [mode, setMode] = useState<ColorMode>('pleasant')
  const [format, setFormat] = useState<ColorFormat>('hex')
  const [count, setCount] = useState(5)
  const [swatches, setSwatches] = useState<Swatch[]>(() => rerollSwatches([], 5, 'pleasant'))
  const { copied, copy } = useCopied()

  const reroll = (nextCount = count, nextMode = mode) => setSwatches((s) => rerollSwatches(s, nextCount, nextMode))
  const all = swatches.map((s) => colorAs(s.hex, format)).join('\n')

  return (
    <>
      <Segmented
        label="Colors"
        value={mode}
        onChange={(next) => {
          setMode(next)
          reroll(count, next)
        }}
        options={[
          { value: 'pleasant', label: 'Pleasant' },
          { value: 'any', label: 'Any' },
        ]}
      />
      <Segmented
        label="Format"
        value={format}
        onChange={setFormat}
        options={[
          { value: 'hex', label: 'Hex' },
          { value: 'rgb', label: 'RGB' },
          { value: 'hsl', label: 'HSL' },
        ]}
      />
      <div className="row" style={{ flexWrap: 'wrap', marginTop: '0.75rem' }}>
        <label className="field" style={{ minWidth: '9rem' }}>
          <span>How many</span>
          <input
            className="text-input"
            type="number"
            min={1}
            max={48}
            value={count}
            onChange={(e) => {
              const next = Math.min(48, Math.max(1, Number(e.target.value) || 1))
              setCount(next)
              setSwatches((s) =>
                next > s.length ? [...s, ...rerollSwatches([], next - s.length, mode)] : s.slice(0, next),
              )
            }}
          />
        </label>
        <button type="button" className="btn btn-primary" onClick={() => reroll()}>
          Reroll unlocked
        </button>
        <button type="button" className="btn" onClick={() => void copy(all, 'colors')}>
          {copied === 'colors' ? 'Copied' : 'Copy all'}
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
                  aria-label={`Lock ${text}`}
                  onClick={() => setSwatches((all) => all.map((s, j) => (j === i ? { ...s, locked: !s.locked } : s)))}
                >
                  {swatch.locked ? 'Locked' : 'Lock'}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label={`Copy ${text}`}
                  onClick={() => void copy(text, `c${i}`)}
                >
                  {copied === `c${i}` ? 'Copied' : 'Copy'}
                </button>
              </span>
            </li>
          )
        })}
      </ul>
      <p className="hint">
        Lock the colors you like, then reroll the rest. Pleasant mode keeps lightness and saturation in a calm range.
      </p>
    </>
  )
}
