import { useMemo, useState } from 'react'
import { HexInput } from '../../components/HexInput'
import { colorHarmonies, colorShades, mixColors } from '../../lib/colorMix'
import { useI18n } from '../../lib/i18n'
import { colourHex } from '../../lib/pasteKind'
import { isColour } from '../../lib/prefs'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useRemembered } from '../../lib/useRemembered'

/** Steps between two colours, shades of one, and the colours across the wheel from it. */
export function MixPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [from, setFrom] = useState('#c45b2d')
  const [to, setTo] = useState('#1d4e89')
  const [steps, setSteps] = useState(6)
  useRemembered('mix', {
    from: [from, setFrom, isColour],
    to: [to, setTo, isColour],
    steps: [steps, setSteps, (n) => n >= 2 && n <= 20],
  })
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    const colour = payload.text ? colourHex(payload.text) : null
    if (colour) setFrom(colour)
  })

  const sets = useMemo(() => {
    const names: Record<string, [string, string]> = {
      Complementary: ['Opposite', 'सामने का रंग'],
      Analogous: ['Neighbours', 'पास के रंग'],
      Triadic: ['Three apart', 'तीन बराबर दूरी के'],
    }
    return [
      { en: 'From the first to the second', hi: 'पहले से दूसरे तक', colors: mixColors(from, to, steps) },
      { en: 'Shades of the first colour', hi: 'पहले रंग के हल्के-गहरे रूप', colors: colorShades(from, steps) },
      ...colorHarmonies(from).map(({ name, colors }) => ({ en: names[name][0], hi: names[name][1], colors })),
    ]
  }, [from, to, steps])

  return (
    <section className="panel stack">
      <div className="mix-colors">
        <HexInput label={L('First colour', 'पहला रंग')} value={from} onChange={setFrom} />
        <HexInput label={L('Second colour', 'दूसरा रंग')} value={to} onChange={setTo} />
      </div>
      <label className="field">
        <span>
          {L('Steps', 'कदम')} · {steps}
        </span>
        <input type="range" min={3} max={11} value={steps} onChange={(e) => setSteps(Number(e.target.value))} />
      </label>
      {sets.map((set) => (
        <div key={set.en} className="stack">
          <div className="toolbar">
            <h2>{L(set.en, set.hi)}</h2>
            <button type="button" className="btn btn-sm" onClick={() => void copy(set.colors.join('\n'), set.en)}>
              {copied === set.en ? L('Copied', 'कॉपी हो गया') : L('Copy all', 'सभी कॉपी करें')}
            </button>
          </div>
          <div className="mix-swatches">
            {set.colors.map((hex, index) => (
              <button
                key={`${hex}-${index}`}
                type="button"
                className="btn"
                aria-label={L(`Copy ${hex}`, `${hex} कॉपी करें`)}
                onClick={() => void copy(hex, `${set.en}${index}`)}
              >
                <i style={{ background: hex }} aria-hidden="true" />
                {copied === `${set.en}${index}` ? L('Copied', 'कॉपी हुआ') : hex}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}
