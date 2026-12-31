import { useMemo } from 'react'
import { Segmented } from '../../components/Segmented'
import { contrastRatio, parseHex, ratioText, type Rgb } from '../../lib/contrast'
import { useI18n } from '../../lib/i18n'
import { scaleOf, themeNames, type ThemeColor } from '../../lib/tailwind'
import { NEED, type Goal } from './goals'

type Shade = { label: string; hex: string; rgb: Rgb }
const shade = (label: string, hex: string): Shade => ({ label, hex, rgb: parseHex(hex) as Rgb })

type Props = {
  colors: ThemeColor[]
  goal: Goal
  onGoal: (goal: Goal) => void
  /** Which colour the words and the background come from, by place in the list. */
  text: number
  back: number
  onText: (index: number) => void
  onBack: (index: number) => void
}

export function ScaleContrast({ colors, goal, onGoal, text, back, onText, onBack }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const names = themeNames(colors)
  const need = NEED[goal]
  const [front, behind] = [text, back].map((index) => (index < colors.length ? index : 0))
  const { fronts, backs } = useMemo(() => {
    const list = (index: number) => [
      shade(L('white', 'सफ़ेद'), '#ffffff'),
      ...scaleOf(colors[index]).map(({ step, hex }) => shade(String(step), hex)),
      shade(L('black', 'काला'), '#000000'),
    ]
    return { fronts: list(front), backs: list(behind) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colors, front, behind, language])

  const good = fronts.reduce(
    (sum, a) => sum + backs.filter((b) => a.hex !== b.hex && contrastRatio(a.rgb, b.rgb) >= need).length,
    0,
  )
  const pick = (label: string, value: number, onPick: (index: number) => void) => (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onPick(Number(event.target.value))}>
        {names.map((name, index) => (
          <option key={name} value={index}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <section className="panel stack tw-contrast">
      <h2>{L('Which pairs can be read', 'कौन-सी जोड़ियाँ पढ़ी जा सकती हैं')}</h2>
      <div className="tw-contrast-picks">
        <Segmented
          label={L('Needed for', 'किसके लिए')}
          value={goal}
          onChange={onGoal}
          options={[
            { value: 'text', label: L('Text, AA 4.5', 'टेक्स्ट, AA 4.5') },
            { value: 'large', label: L('Large text, AA 3', 'बड़ा टेक्स्ट, AA 3') },
            { value: 'strict', label: L('Strict, AAA 7', 'सख्त, AAA 7') },
          ]}
        />
        {colors.length > 1 ? (
          <>
            {pick(L('Words in', 'शब्दों का रंग'), front, onText)}
            {pick(L('On a background of', 'पीछे का रंग'), behind, onBack)}
          </>
        ) : null}
      </div>
      <p role="status">
        {L(
          `${good} pairs reach ${need} : 1. A tick marks them.`,
          `${good} जोड़ियाँ ${need} : 1 तक पहुँचती हैं। उन पर सही का निशान है।`,
        )}
      </p>
      <div
        className="tw-grid-wrap"
        tabIndex={0}
        role="region"
        aria-label={L('Contrast of every pair', 'हर जोड़ी का कंट्रास्ट')}
      >
        <table className="tw-grid">
          <thead>
            <tr>
              <th scope="col">{L('Behind ↓ Words →', 'पीछे ↓ शब्द →')}</th>
              {fronts.map((a) => (
                <th scope="col" key={a.label}>
                  <i style={{ background: a.hex }} />
                  {a.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {backs.map((b) => (
              <tr key={b.label}>
                <th scope="row">
                  <i style={{ background: b.hex }} />
                  {b.label}
                </th>
                {fronts.map((a) => {
                  const ratio = contrastRatio(a.rgb, b.rgb)
                  const pass = ratio >= need
                  return (
                    <td key={a.label} data-pass={pass}>
                      <span className="tw-grid-sample" aria-hidden="true" style={{ background: b.hex, color: a.hex }}>
                        Aa
                      </span>
                      <span className="tw-grid-ratio">
                        <span aria-hidden="true">{pass ? '✓' : '✕'} </span>
                        {ratioText(ratio)}
                        <span className="visually-hidden">
                          {pass ? L(', passes', ', पास') : L(', fails', ', फ़ेल')}
                        </span>
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
