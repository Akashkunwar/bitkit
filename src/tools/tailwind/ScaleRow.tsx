import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { ColourInput } from '../../components/ColourInput'
import { parseColour } from '../../lib/colourText'
import { rgbToHex } from '../../lib/contrast'
import { useI18n } from '../../lib/i18n'
import { hexToOklch, oklchToHex, scaleOf, type ThemeColor } from '../../lib/tailwind'
import { useCopied } from '../../lib/useCopied'

type Props = {
  color: ThemeColor
  /** The name as it stands in the code, where only plain letters and digits work. */
  codeName: string
  onChange: (part: Partial<ThemeColor>) => void
  onRemove?: () => void
}

export function ScaleRow({ color, codeName, onChange, onRemove }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const scale = scaleOf(color)
  const shown = color.base ?? oklchToHex({ l: 0.62, c: color.chroma, h: color.hue })
  // The box keeps what was typed, also while it is not a colour yet.
  const [text, setText] = useState(shown)
  useEffect(() => {
    setText((now) => {
      const typed = parseColour(now)
      return typed && rgbToHex(typed) === shown ? now : shown
    })
  }, [shown])
  const exact = scale.find((item) => item.exact)

  const type = (next: string) => {
    setText(next)
    const colour = parseColour(next)
    if (!colour) return
    const base = rgbToHex(colour)
    const { h, c } = hexToOklch(base)
    onChange({ base, hue: Math.min(360, Math.round(h)), chroma: Math.round(Math.min(c, 0.3) * 1000) / 1000 })
  }

  return (
    <div className="tw-scale">
      <div className="tw-scale-head">
        <label className="field">
          <span>{L('Name', 'नाम')}</span>
          <input
            className="text-input"
            value={color.name}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </label>
        <ColourInput label={L('Your colour', 'आपका रंग')} value={text} fallback={shown} onChange={type} />
        <button
          type="button"
          className="btn-ghost"
          disabled={!onRemove}
          aria-label={L(`Remove ${color.name}`, `${color.name} हटाएँ`)}
          onClick={onRemove}
        >
          {L('Remove', 'हटाएँ')}
        </button>
      </div>
      <p className="hint tw-exact" role="status">
        {exact
          ? L(`${exact.hex} is step ${exact.step}, exactly as it is.`, `${exact.hex} ठीक वैसा ही कदम ${exact.step} है।`)
          : L(
              'Mixed from the two sliders. Type a colour to have it exactly in the scale.',
              'नीचे के दो स्लाइडर से बना। कोई रंग लिखें, वह ठीक वैसा ही श्रेणी में आएगा।',
            )}
        {codeName !== color.name.trim() ? (
          <> {L(`In the code its name is ${codeName}.`, `कोड में इसका नाम ${codeName} है।`)}</>
        ) : null}
      </p>
      <div className="tw-steps" role="group" aria-label={L(`${color.name}, 50 to 950`, `${color.name}, 50 से 950`)}>
        {scale.map(({ step, hex, exact: given }) => (
          <button
            key={step}
            type="button"
            className="tw-step"
            data-exact={given || undefined}
            aria-label={L(`Copy ${color.name} ${step}, ${hex}`, `${color.name} ${step} कॉपी करें, ${hex}`)}
            onClick={() => void copy(hex, String(step))}
          >
            <span className="tw-step-colour" style={{ background: hex }} />
            <b>{step}</b>
            <span className="tw-step-hex">
              {copied === String(step) ? (
                <>
                  <Check size={12} aria-hidden="true" /> {L('Copied', 'कॉपी')}
                </>
              ) : (
                hex
              )}
            </span>
          </button>
        ))}
      </div>
      <details className="tw-mix">
        <summary>{L('Mix by hand', 'हाथ से मिलाएँ')}</summary>
        <div className="tw-ranges">
          <label className="field">
            <span>
              {L('Hue', 'रंग का कोण')} {color.hue}°
            </span>
            <input
              type="range"
              min={0}
              max={360}
              value={color.hue}
              onChange={(event) => onChange({ hue: Number(event.target.value), base: undefined })}
            />
          </label>
          <label className="field">
            <span>
              {L('Strength', 'चटकपन')} {color.chroma.toFixed(3)}
            </span>
            <input
              type="range"
              min={0}
              max={0.3}
              step={0.005}
              value={color.chroma}
              onChange={(event) => onChange({ chroma: Number(event.target.value), base: undefined })}
            />
          </label>
        </div>
      </details>
    </div>
  )
}
