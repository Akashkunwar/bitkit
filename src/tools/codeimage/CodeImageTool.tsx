import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { CopyImageButton } from '../../components/CopyImageButton'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { BACKDROPS } from '../../lib/frame'
import {
  CODE_THEMES,
  LANGS,
  MONO_STACK,
  codeImageSvg,
  detectLanguage,
  drawCodeImage,
  layoutCode,
  parseLineList,
  toLines,
  tokenize,
  type Backdrop,
  type CodeImageOptions,
  type Lang,
} from '../../lib/codeImage'
import { useDraft } from '../../lib/drafts'
import { isColour } from '../../lib/prefs'
import { useShareLink, within } from '../../lib/shareLink'

const SAMPLE = `// Debounce a function so it runs once input settles.
export function debounce<T extends (...args: never[]) => void>(fn: T, wait = 200) {
  let timer: number | undefined
  return (...args: Parameters<T>) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => fn(...args), wait)
  }
}

const save = debounce(() => console.log("saved"), 300)`

const GRADIENTS = BACKDROPS.filter((item) => item.stops.length > 1)

type BackdropKind = 'gradient' | 'solid' | 'transparent'

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the PNG.'))), 'image/png'),
  )
}

function measureCharWidth(fontSize: number): number {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return fontSize * 0.6
  ctx.font = `${fontSize}px ${MONO_STACK}`
  return ctx.measureText('MMMMMMMMMM').width / 10 || fontSize * 0.6
}

export default function CodeImageTool() {
  const [code, setCode] = useState(SAMPLE)
  useDraft('codeimage', code, setCode)
  const [langChoice, setLangChoice] = useState<Lang | 'auto'>('auto')
  const [themeId, setThemeId] = useState('night')
  const [chrome, setChrome] = useState(true)
  const [title, setTitle] = useState('debounce.ts')
  const [lineNumbers, setLineNumbers] = useState(true)
  const [highlightText, setHighlightText] = useState('')
  const [fontSize, setFontSize] = useState(15)
  const [padding, setPadding] = useState(48)
  const [backdropKind, setBackdropKind] = useState<BackdropKind>('gradient')
  const [gradientId, setGradientId] = useState(GRADIENTS[0].id)
  const [solid, setSolid] = useState('#e8e4da')
  const [widthMode, setWidthMode] = useState<'auto' | 'fixed'>('auto')
  const [fixedWidth, setFixedWidth] = useState(640)
  useShareLink({
    code: [code, setCode],
    title: [title, setTitle],
    lang: [langChoice, setLangChoice, ['auto', ...LANGS.map((item) => item.value)]],
    theme: [themeId, setThemeId, CODE_THEMES.map((item) => item.id)],
    chrome: [chrome, setChrome],
    lineNumbers: [lineNumbers, setLineNumbers],
    highlight: [highlightText, setHighlightText],
    fontSize: [fontSize, setFontSize, within(10, 28)],
    padding: [padding, setPadding, within(0, 128)],
    backdrop: [backdropKind, setBackdropKind, ['gradient', 'solid', 'transparent']],
    gradient: [gradientId, setGradientId, GRADIENTS.map((item) => item.id)],
    solid: [solid, setSolid, isColour],
    widthMode: [widthMode, setWidthMode, ['auto', 'fixed']],
    fixedWidth: [fixedWidth, setFixedWidth, within(320, 1600)],
  })
  const [status, setStatus] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useHandoff((payload) => {
    if (payload.text) {
      setCode(payload.text)
      setTitle('')
    }
  })

  const detected = useMemo(() => detectLanguage(code), [code])
  const lang = langChoice === 'auto' ? detected : langChoice
  const theme = CODE_THEMES.find((item) => item.id === themeId) ?? CODE_THEMES[0]

  const backdrop: Backdrop = useMemo(() => {
    if (backdropKind === 'solid') return { kind: 'solid', color: solid }
    if (backdropKind === 'transparent') return { kind: 'transparent' }
    return { kind: 'gradient', stops: (GRADIENTS.find((g) => g.id === gradientId) ?? GRADIENTS[0]).stops }
  }, [backdropKind, solid, gradientId])

  const options: CodeImageOptions = useMemo(
    () => ({
      theme,
      fontSize,
      padding,
      chrome,
      title,
      lineNumbers,
      highlight: parseLineList(highlightText),
      backdrop,
      width: widthMode === 'fixed' ? fixedWidth : null,
    }),
    [theme, fontSize, padding, chrome, title, lineNumbers, highlightText, backdrop, widthMode, fixedWidth],
  )

  const lines = useMemo(() => toLines(tokenize(code.replace(/\t/g, '  ').replace(/\r\n?/g, '\n'), lang)), [code, lang])
  const charWidth = useMemo(() => measureCharWidth(fontSize), [fontSize])
  const layout = useMemo(() => layoutCode(lines, options, charWidth), [lines, options, charWidth])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const scale = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.ceil(layout.width * scale)
    canvas.height = Math.ceil(layout.height * scale)
    canvas.style.width = `${layout.width}px`
    canvas.style.aspectRatio = `${layout.width} / ${layout.height}`
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    drawCodeImage(ctx, layout, options, scale)
  }, [layout, options])

  const renderPng = async (): Promise<Blob> => {
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(layout.width * 2)
    canvas.height = Math.ceil(layout.height * 2)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable in this browser.')
    drawCodeImage(ctx, layout, options, 2)
    return canvasToBlob(canvas)
  }

  const baseName = (title.trim() || 'code').replace(/[^\w.-]+/g, '-').replace(/\.[a-z]+$/i, '') || 'code'

  const savePng = async () => {
    try {
      const blob = await renderPng()
      await downloadNamed(blob, `${baseName}.png`)
      setStatus(null)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not save the PNG.')
    }
  }

  const saveSvg = async () => {
    const svgLayout = layoutCode(lines, options, fontSize * 0.6)
    const blob = new Blob([codeImageSvg(svgLayout, options)], { type: 'image/svg+xml' })
    await downloadNamed(blob, `${baseName}.svg`)
  }

  return (
    <ToolLayout title="Code to image" lede="Highlighted code on a backdrop, saved as PNG or SVG.">
      <div className="split dev-split">
        <section className="panel stack">
          <label className="field">
            <span>Code</span>
            <textarea
              className="code-area"
              rows={10}
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <div className="ci-stage checker" aria-label="Preview">
            <canvas ref={canvasRef} className="ci-canvas" role="img" aria-label="Code image preview" />
          </div>
          <p className="hint">
            {layout.width} × {layout.height} px. PNG saves at 2x. SVG keeps the code as text, so it uses the viewer’s
            monospace font.
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void savePng()}>
              Save PNG
            </button>
            <button type="button" className="btn" onClick={() => void saveSvg()}>
              Save SVG
            </button>
            <CopyImageButton image={renderPng} />
          </div>
          <StatusText tone="quiet">{status}</StatusText>
        </section>
        <aside className="panel stack">
          <label className="field">
            <span>Language</span>
            <select
              className="text-input"
              value={langChoice}
              onChange={(e) => setLangChoice(e.target.value as Lang | 'auto')}
            >
              <option value="auto">Detect ({LANGS.find((item) => item.value === detected)?.label})</option>
              {LANGS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Theme</span>
            <select className="text-input" value={themeId} onChange={(e) => setThemeId(e.target.value)}>
              {CODE_THEMES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="row dev-check">
            <input type="checkbox" checked={chrome} onChange={(e) => setChrome(e.target.checked)} />
            Window bar
          </label>
          {chrome ? (
            <label className="field">
              <span>Window title</span>
              <input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
          ) : null}
          <label className="row dev-check">
            <input type="checkbox" checked={lineNumbers} onChange={(e) => setLineNumbers(e.target.checked)} />
            Line numbers
          </label>
          <label className="field">
            <span>Highlight lines</span>
            <input
              className="text-input"
              placeholder="e.g. 3, 5-7"
              value={highlightText}
              onChange={(e) => setHighlightText(e.target.value)}
            />
          </label>
          <NumberSlider label="Font size" value={fontSize} min={10} max={28} suffix="px" onChange={setFontSize} />
          <NumberSlider label="Padding" value={padding} min={0} max={128} suffix="px" onChange={setPadding} />
          <Segmented
            label="Background"
            value={backdropKind}
            onChange={setBackdropKind}
            options={[
              { value: 'gradient', label: 'Gradient' },
              { value: 'solid', label: 'Solid' },
              { value: 'transparent', label: 'None' },
            ]}
          />
          {backdropKind === 'gradient' ? (
            <div className="ci-swatches" role="radiogroup" aria-label="Gradient">
              {GRADIENTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={item.id === gradientId}
                  aria-label={item.label}
                  title={item.label}
                  className="ci-swatch"
                  style={{ background: item.css }}
                  onClick={() => setGradientId(item.id)}
                />
              ))}
            </div>
          ) : null}
          {backdropKind === 'solid' ? (
            <label className="field">
              <span>Background colour</span>
              <input type="color" value={solid} onChange={(e) => setSolid(e.target.value)} />
            </label>
          ) : null}
          <Segmented
            label="Width"
            value={widthMode}
            onChange={setWidthMode}
            options={[
              { value: 'auto', label: 'Fit code' },
              { value: 'fixed', label: 'Fixed' },
            ]}
          />
          {widthMode === 'fixed' ? (
            <>
              <NumberSlider
                label="Window width"
                value={fixedWidth}
                min={320}
                max={1600}
                step={10}
                suffix="px"
                onChange={setFixedWidth}
              />
              <p className="hint">Long lines wrap at this width.</p>
            </>
          ) : null}
        </aside>
      </div>
    </ToolLayout>
  )
}
