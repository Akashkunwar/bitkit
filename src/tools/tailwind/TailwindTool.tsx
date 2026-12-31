import { useMemo, useState } from 'react'
import { Download, Plus, RotateCcw } from 'lucide-react'
import { SeeOnSite } from '../../components/SeeOnSite'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { parseColour, readColourList } from '../../lib/colourText'
import { rgbToHex } from '../../lib/contrast'
import { rowsAreTheme, themeFromRows, themeRows } from '../../lib/designState'
import { downloadNamed } from '../../lib/download'
import { uid } from '../../lib/gradient'
import { useI18n } from '../../lib/i18n'
import { buildThemeBlock, hexToOklch, themeNames, type ThemeColor, type ThemeExtras } from '../../lib/tailwind'
import { exportTheme, THEME_FILES, THEME_FORMATS, type ThemeFormat } from '../../lib/tailwindExport'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useRemembered } from '../../lib/useRemembered'
import { useRemoval } from '../../lib/useRemoval'
import { GOALS, type Goal } from './goals'
import { ScaleContrast } from './ScaleContrast'
import { ScaleRow } from './ScaleRow'
import './tailwind.css'

const MOST = 6
const fromHex = (name: string, base: string): ThemeColor => {
  const { h, c } = hexToOklch(base)
  return {
    id: uid(),
    name,
    base,
    hue: Math.min(360, Math.round(h)),
    chroma: Math.min(0.3, Math.round(c * 1000) / 1000),
  }
}

export default function TailwindTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const { copied, copy } = useCopied()
  const [colors, setColors] = useState<ThemeColor[]>(() => [
    { id: uid(), name: 'primary', hue: 170, chroma: 0.14 },
    { id: uid(), name: 'accent', hue: 290, chroma: 0.18 },
  ])
  const [extras, setExtras] = useState<ThemeExtras>({
    fontSans: 'Inter, system-ui, sans-serif',
    fontMono: 'ui-monospace, monospace',
    radius: '0.75rem',
    spacingUnit: '0.25rem',
  })
  const [format, setFormat] = useState<ThemeFormat>('v4')
  const [goal, setGoal] = useState<Goal>('text')
  const [front, setFront] = useState(0)
  const [behind, setBehind] = useState(0)
  const reset = useRemembered('tailwind', {
    colours: [themeRows(colors), (rows: string[][]) => setColors(themeFromRows(rows)), rowsAreTheme],
    extras: [extras, setExtras],
    format: [format, setFormat, THEME_FORMATS],
    goal: [goal, setGoal, GOALS],
  })
  useHandoff(({ text }) => {
    if (!text) return
    const found = readColourList(text).colours.slice(0, MOST)
    if (found.length)
      setColors(found.map(({ name, colour }, index) => fromHex(name || `color-${index + 1}`, rgbToHex(colour))))
    else {
      const one = parseColour(text)
      if (one) setColors([fromHex('primary', rgbToHex(one))])
    }
  })

  const themeBlock = useMemo(() => buildThemeBlock(colors, extras), [colors, extras])
  const output = useMemo(() => exportTheme(format, colors, extras), [format, colors, extras])
  const file = THEME_FILES[format]
  const codeNames = themeNames(colors)

  const extra = (key: keyof ThemeExtras, label: string, code: string) => (
    <label className="field">
      <span>
        {label} <code>{code}</code>
      </span>
      <input
        className="text-input"
        spellCheck={false}
        autoCapitalize="off"
        value={extras[key]}
        onChange={(event) => setExtras({ ...extras, [key]: event.target.value })}
      />
    </label>
  )

  const LABELS: Record<ThemeFormat, string> = {
    v4: L('Tailwind v4 (@theme)', 'Tailwind v4 (@theme)'),
    v3: L('Tailwind v3 (config file)', 'Tailwind v3 (कॉन्फ़िग फ़ाइल)'),
    shadcn: L('shadcn/ui with Tailwind v4', 'Tailwind v4 के साथ shadcn/ui'),
    shadcn3: L('shadcn/ui with Tailwind v3', 'Tailwind v3 के साथ shadcn/ui'),
    css: L('CSS variables, hex', 'CSS वेरिएबल, hex'),
    scss: L('SCSS variables', 'SCSS वेरिएबल'),
  }
  const HELP: Record<ThemeFormat, string> = {
    v4: L(
      'Paste it in your main CSS file, under the Tailwind import.',
      'इसे अपनी मुख्य CSS फ़ाइल में Tailwind import के नीचे पेस्ट करें।',
    ),
    v3: L(
      'Put the colors part in your own tailwind.config.js. Spacing is left out, as v3 has no single unit for it.',
      'colors वाला हिस्सा अपनी tailwind.config.js में डालें। दूरी इसमें नहीं है, क्योंकि v3 में उसकी एक इकाई नहीं होती।',
    ),
    shadcn: L(
      'It takes the place of :root and .dark in globals.css. The first colour becomes primary, the second is used for hover.',
      'globals.css में :root और .dark की जगह रखें। पहला रंग primary बनता है, दूसरा hover में आता है।',
    ),
    shadcn3: L(
      'It takes the place of the @layer base block in globals.css. The first colour becomes primary, the second is used for hover.',
      'globals.css में @layer base वाले हिस्से की जगह रखें। पहला रंग primary बनता है, दूसरा hover में आता है।',
    ),
    css: L('Works in any project, without Tailwind.', 'हर प्रोजेक्ट में चलता है, Tailwind के बिना भी।'),
    scss: L('Each step as a variable, and a map for loops.', 'हर कदम एक वेरिएबल, और लूप के लिए एक मैप।'),
  }

  return (
    <ToolLayout
      title="Tailwind theme builder"
      lede="Type a brand colour, get a full scale around it, and copy it for Tailwind, shadcn/ui, CSS or SCSS."
    >
      <div className="split">
        <section className="panel stack">
          {colors.map((color, index) => (
            <ScaleRow
              key={color.id}
              color={color}
              codeName={codeNames[index]}
              onChange={(part) =>
                setColors((list) => list.map((item) => (item.id === color.id ? { ...item, ...part } : item)))
              }
              onRemove={
                colors.length > 1
                  ? () =>
                      takeOut(
                        colors,
                        setColors,
                        colors.filter((item) => item.id !== color.id),
                        { name: color.name },
                      )
                  : undefined
              }
            />
          ))}
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={colors.length >= MOST}
              onClick={() =>
                setColors((list) => [
                  ...list,
                  {
                    id: uid(),
                    name: `color-${list.length + 1}`,
                    hue: Math.round((list[list.length - 1].hue + 137) % 360),
                    chroma: 0.15,
                  },
                ])
              }
            >
              <Plus size={16} aria-hidden="true" />
              {L('Add a colour', 'रंग जोड़ें')}
            </button>
            <button type="button" className="btn" onClick={reset}>
              <RotateCcw size={16} aria-hidden="true" />
              {L('Start again', 'फिर से शुरू करें')}
            </button>
          </div>
          <p className="hint">
            {L(
              'Press a step to copy its hex code. Your theme is kept on this device, and the link button at the top can share it.',
              'किसी कदम को दबाकर उसका hex कोड कॉपी करें। आपकी थीम इस डिवाइस पर रहती है, और ऊपर के लिंक बटन से साझा हो सकती है।',
            )}
          </p>
        </section>
        <aside className="panel stack pf-stack">
          <h2>{L('Take it with you', 'साथ ले जाएँ')}</h2>
          <label className="field">
            <span>{L('Format', 'फ़ॉर्मैट')}</span>
            <select value={format} onChange={(event) => setFormat(event.target.value as ThemeFormat)}>
              {(['v4', 'v3', 'shadcn', 'shadcn3', 'css', 'scss'] as const).map((id) => (
                <option key={id} value={id}>
                  {LABELS[id]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{file.name}</span>
            <textarea className="code-area" rows={14} readOnly spellCheck={false} value={output} />
          </label>
          <p className="hint">{HELP[format]}</p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(output, 'theme')}>
              {copied === 'theme' ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void downloadNamed(new Blob([`${output}\n`], { type: file.type }), file.name)}
            >
              <Download size={16} aria-hidden="true" />
              {L('Download', 'डाउनलोड करें')}
            </button>
          </div>
          {format === 'css' || format === 'scss' ? null : (
            <>
              <h2>{L('Fonts and shape', 'फ़ॉन्ट और आकार')}</h2>
              {format === 'shadcn' || format === 'shadcn3' ? null : (
                <>
                  {extra('fontSans', L('Main font', 'मुख्य फ़ॉन्ट'), format === 'v3' ? 'sans' : '--font-sans')}
                  {extra('fontMono', L('Code font', 'कोड का फ़ॉन्ट'), format === 'v3' ? 'mono' : '--font-mono')}
                </>
              )}
              {extra(
                'radius',
                L('Corners', 'कोनों की गोलाई'),
                format === 'v4' ? '--radius-lg' : format === 'v3' ? 'lg' : '--radius',
              )}
              {format === 'v4' ? extra('spacingUnit', L('Spacing', 'दूरी'), '--spacing') : null}
            </>
          )}
          <SeeOnSite from="tailwind" text={themeBlock} />
          <SendTo from="tailwind" text={output} />
        </aside>
      </div>
      <ScaleContrast
        colors={colors}
        goal={goal}
        onGoal={setGoal}
        text={front}
        back={behind}
        onText={setFront}
        onBack={setBehind}
      />
    </ToolLayout>
  )
}
