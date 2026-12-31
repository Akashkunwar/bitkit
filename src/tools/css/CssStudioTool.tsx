import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { useCopied } from '../../lib/useCopied'
import {
  bezierCss,
  boxShadowCss,
  brutalCss,
  buttonCss,
  neumorphismCss,
  neumorphismParts,
  noiseCss,
  textShadowCss,
  checkboxCss,
  clipCss,
  glassCss,
  glitchCss,
  loaderCss,
  nativeShadow,
  patternCss,
  radiusCss,
  switchCss,
  triangleCss,
  type BrutalOptions,
  type ButtonOptions,
  type ButtonVariant,
  type ClipShape,
  type NeuShape,
  type NoiseCssOptions,
  type TextShadowPreset,
  type PatternKind,
  type TrianglePoint,
} from '../../lib/cssStudio'
import { useQueryMode } from '../../lib/useQueryMode'
import { isColour } from '../../lib/prefs'
import { useRemembered } from '../../lib/useRemembered'

const KIND_IDS = [
  'shadow',
  'radius',
  'clip',
  'bezier',
  'glass',
  'pattern',
  'triangle',
  'loader',
  'switch',
  'check',
  'glitch',
  'native',
  'textshadow',
  'neu',
  'brutal',
  'button',
  'noise',
] as const
type Kind = (typeof KIND_IDS)[number]

const KINDS: { value: Kind; label: string }[] = [
  { value: 'shadow', label: 'Box shadow' },
  { value: 'radius', label: 'Border radius' },
  { value: 'clip', label: 'Clip path' },
  { value: 'bezier', label: 'Cubic bezier' },
  { value: 'glass', label: 'Glass' },
  { value: 'pattern', label: 'Pattern' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'loader', label: 'Loader' },
  { value: 'switch', label: 'Switch' },
  { value: 'check', label: 'Checkbox' },
  { value: 'glitch', label: 'Text glitch' },
  { value: 'native', label: 'React Native shadow' },
  { value: 'textshadow', label: 'Text shadow' },
  { value: 'neu', label: 'Neumorphism' },
  { value: 'brutal', label: 'Neo-brutalism' },
  { value: 'button', label: 'Button' },
  { value: 'noise', label: 'CSS noise' },
]

const BTN_PREVIEW = 'css-btn-preview'
const BRUTAL_PREVIEW = 'css-brutal-preview'

export default function CssStudioTool() {
  const [kind, setKind] = useQueryMode<Kind>(KIND_IDS, 'shadow')
  const [x, setX] = useState(0)
  const [y, setY] = useState(12)
  const [blur, setBlur] = useState(28)
  const [spread, setSpread] = useState(0)
  const [inset, setInset] = useState(false)
  const [color, setColor] = useState('#1c1915')
  const [shadowAlpha, setShadowAlpha] = useState(0.25)
  const [tl, setTl] = useState(16)
  const [tr, setTr] = useState(16)
  const [br, setBr] = useState(16)
  const [bl, setBl] = useState(16)
  const [clip, setClip] = useState<ClipShape>('blob')
  const [x1, setX1] = useState(0.4)
  const [y1, setY1] = useState(0)
  const [x2, setX2] = useState(0.2)
  const [y2, setY2] = useState(1)
  const [alpha, setAlpha] = useState(0.35)
  const [pattern, setPattern] = useState<PatternKind>('dots')
  const [gap, setGap] = useState(16)
  const [point, setPoint] = useState<TrianglePoint>('up')
  const [size, setSize] = useState(36)
  const [on, setOn] = useState(true)
  const [glitch, setGlitch] = useState('BitKit')
  const [tsPreset, setTsPreset] = useState<TextShadowPreset>('long')
  const [tsAccent, setTsAccent] = useState('#c9f150')
  const [tsFill, setTsFill] = useState('#ffffff')
  const [tsSize, setTsSize] = useState(8)
  const [tsAngle, setTsAngle] = useState(45)
  const [tsText, setTsText] = useState('Shadow')
  const [neuShape, setNeuShape] = useState<NeuShape>('flat')
  const [neuColor, setNeuColor] = useState('#e0e5ec')
  const [neuSize, setNeuSize] = useState(180)
  const [neuRadius, setNeuRadius] = useState(36)
  const [neuDistance, setNeuDistance] = useState(16)
  const [neuIntensity, setNeuIntensity] = useState(0.15)
  const [neuBlur, setNeuBlur] = useState(32)
  const [brutal, setBrutal] = useState<BrutalOptions>({
    target: 'button',
    border: 3,
    offsetX: 6,
    offsetY: 6,
    radius: 6,
    background: '#c9f150',
    text: '#111111',
    ink: '#111111',
  })
  const [button, setButton] = useState<ButtonOptions>({
    variant: 'solid',
    color: '#1c5e41',
    text: '#ffffff',
    padX: 20,
    padY: 10,
    radius: 10,
    fontSize: 16,
    fontWeight: 600,
  })
  const [noise, setNoise] = useState<NoiseCssOptions>({
    baseFrequency: 0.8,
    octaves: 3,
    opacity: 0.35,
    background: '#e8e4da',
  })
  useRemembered('css', {
    x: [x, setX],
    y: [y, setY],
    blur: [blur, setBlur],
    spread: [spread, setSpread],
    inset: [inset, setInset],
    color: [color, setColor, isColour],
    shadowAlpha: [shadowAlpha, setShadowAlpha],
    tl: [tl, setTl],
    tr: [tr, setTr],
    br: [br, setBr],
    bl: [bl, setBl],
    clip: [clip, setClip, ['circle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'blob']],
    x1: [x1, setX1],
    y1: [y1, setY1],
    x2: [x2, setX2],
    y2: [y2, setY2],
    alpha: [alpha, setAlpha],
    pattern: [pattern, setPattern, ['dots', 'grid', 'stripes', 'checker']],
    gap: [gap, setGap],
    point: [point, setPoint, ['up', 'down', 'left', 'right']],
    size: [size, setSize],
    glitch: [glitch, setGlitch],
    tsPreset: [tsPreset, setTsPreset, ['layered', 'long', 'neon', 'outline']],
    tsAccent: [tsAccent, setTsAccent, isColour],
    tsFill: [tsFill, setTsFill, isColour],
    tsSize: [tsSize, setTsSize],
    tsAngle: [tsAngle, setTsAngle],
    tsText: [tsText, setTsText],
    neuShape: [neuShape, setNeuShape, ['flat', 'concave', 'convex', 'pressed']],
    neuColor: [neuColor, setNeuColor, isColour],
    neuSize: [neuSize, setNeuSize],
    neuRadius: [neuRadius, setNeuRadius],
    neuDistance: [neuDistance, setNeuDistance],
    neuIntensity: [neuIntensity, setNeuIntensity],
    neuBlur: [neuBlur, setNeuBlur],
    brutal: [
      brutal,
      setBrutal,
      (v) => ['card', 'button'].includes(v.target) && [v.background, v.text, v.ink].every(isColour),
    ],
    button: [
      button,
      setButton,
      (v) => ['solid', 'outline', 'soft', 'ghost', 'brutal'].includes(v.variant) && [v.color, v.text].every(isColour),
    ],
    noise: [noise, setNoise, (v) => isColour(v.background)],
  })
  const { copied, copy } = useCopied()

  const css = useMemo(() => {
    if (kind === 'shadow')
      return `box-shadow: ${boxShadowCss(x, y, blur, spread, withAlpha(color, shadowAlpha), inset)};`
    if (kind === 'radius') return `border-radius: ${radiusCss(tl, tr, br, bl)};`
    if (kind === 'clip') return `clip-path: ${clipCss(clip)};`
    if (kind === 'bezier') return `transition-timing-function: ${bezierCss(x1, y1, x2, y2)};`
    if (kind === 'glass') return glassCss(blur, alpha)
    if (kind === 'pattern') return patternCss(pattern, color, gap)
    if (kind === 'triangle') return triangleCss(size, color, point)
    if (kind === 'loader') return loaderCss(color, size)
    if (kind === 'switch') return switchCss(color, '#c8c2b8')
    if (kind === 'check') return checkboxCss(color)
    if (kind === 'native') return nativeShadow(x, y, blur, color, alpha)
    if (kind === 'textshadow')
      return `color: ${tsFill};\ntext-shadow: ${textShadowCss({ preset: tsPreset, color, accent: tsAccent, size: tsSize, angle: tsAngle })};`
    if (kind === 'neu') {
      try {
        return neumorphismCss({
          shape: neuShape,
          color: neuColor,
          size: neuSize,
          radius: neuRadius,
          distance: neuDistance,
          intensity: neuIntensity,
          blur: neuBlur,
        })
      } catch {
        return '/* Use a hex colour like #e0e5ec. */'
      }
    }
    if (kind === 'brutal') return brutalCss(brutal)
    if (kind === 'button') return buttonCss(button)
    if (kind === 'noise') return noiseCss(noise)
    return glitchCss(color)
  }, [
    kind,
    x,
    y,
    blur,
    spread,
    inset,
    color,
    tl,
    tr,
    br,
    bl,
    clip,
    x1,
    y1,
    x2,
    y2,
    alpha,
    pattern,
    gap,
    size,
    point,
    tsPreset,
    tsAccent,
    tsFill,
    tsSize,
    tsAngle,
    neuShape,
    neuColor,
    neuSize,
    neuRadius,
    neuDistance,
    neuIntensity,
    neuBlur,
    brutal,
    button,
    noise,
    shadowAlpha,
  ])

  const neuPreview = useMemo(() => {
    try {
      return neumorphismParts({
        shape: neuShape,
        color: neuColor,
        size: neuSize,
        radius: neuRadius,
        distance: neuDistance,
        intensity: neuIntensity,
        blur: neuBlur,
      })
    } catch {
      return null
    }
  }, [neuShape, neuColor, neuSize, neuRadius, neuDistance, neuIntensity, neuBlur])

  const previewStyle = useMemo(() => {
    if (kind === 'shadow') return { boxShadow: boxShadowCss(x, y, blur, spread, withAlpha(color, shadowAlpha), inset) }
    if (kind === 'radius') return { borderRadius: radiusCss(tl, tr, br, bl) }
    if (kind === 'clip') return { clipPath: clipCss(clip), background: color }
    if (kind === 'glass') return { background: `rgba(255,255,255,${alpha})`, backdropFilter: `blur(${blur}px)` }
    if (kind === 'pattern') return undefined
    if (kind === 'bezier') return { transition: `transform 0.6s ${bezierCss(x1, y1, x2, y2)}` }
    if (kind === 'native') return { boxShadow: boxShadowCss(x, y, blur, 0, color, false) }
    return undefined
  }, [kind, x, y, blur, spread, inset, color, shadowAlpha, tl, tr, br, bl, clip, alpha, x1, y1, x2, y2])

  return (
    <ToolLayout
      title="CSS studio"
      lede="Shadows, radii, clips, easing, glass, patterns, and small controls. Copy the CSS."
    >
      <div className="split">
        <section className="panel">
          <label className="field">
            <span>Generator</span>
            <select className="text-input" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              {KINDS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {kind === 'shadow' || kind === 'glass' || kind === 'native' ? (
            <Slider label={kind === 'glass' ? 'Blur' : 'Blur'} value={blur} min={0} max={80} onChange={setBlur} />
          ) : null}
          {kind === 'shadow' || kind === 'native' ? (
            <>
              <Slider label="X" value={x} min={-40} max={40} onChange={setX} />
              <Slider label="Y" value={y} min={-40} max={40} onChange={setY} />
              {kind === 'shadow' ? (
                <Slider label="Spread" value={spread} min={-20} max={40} onChange={setSpread} />
              ) : null}
              {kind === 'shadow' ? (
                <Slider label="Opacity" value={shadowAlpha} min={0} max={1} step={0.05} onChange={setShadowAlpha} />
              ) : null}
              {kind === 'shadow' ? (
                <label className="row css-check-row">
                  <input type="checkbox" checked={inset} onChange={(e) => setInset(e.target.checked)} />
                  Inset
                </label>
              ) : null}
            </>
          ) : null}
          {kind === 'radius' ? (
            <>
              <Slider label="Top left" value={tl} min={0} max={80} onChange={setTl} />
              <Slider label="Top right" value={tr} min={0} max={80} onChange={setTr} />
              <Slider label="Bottom right" value={br} min={0} max={80} onChange={setBr} />
              <Slider label="Bottom left" value={bl} min={0} max={80} onChange={setBl} />
            </>
          ) : null}
          {kind === 'clip' ? (
            <label className="field">
              <span>Shape</span>
              <select className="text-input" value={clip} onChange={(e) => setClip(e.target.value as ClipShape)}>
                {(['circle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'blob'] as ClipShape[]).map((shape) => (
                  <option key={shape} value={shape}>
                    {shape}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === 'bezier' ? (
            <>
              <Slider label="X1" value={x1} min={0} max={1} step={0.01} onChange={setX1} />
              <Slider label="Y1" value={y1} min={-1} max={2} step={0.01} onChange={setY1} />
              <Slider label="X2" value={x2} min={0} max={1} step={0.01} onChange={setX2} />
              <Slider label="Y2" value={y2} min={-1} max={2} step={0.01} onChange={setY2} />
            </>
          ) : null}
          {kind === 'glass' || kind === 'native' ? (
            <Slider
              label={kind === 'native' ? 'Opacity' : 'Fill'}
              value={alpha}
              min={0.05}
              max={kind === 'native' ? 1 : 0.8}
              step={0.01}
              onChange={setAlpha}
            />
          ) : null}
          {kind === 'pattern' ? (
            <>
              <label className="field">
                <span>Pattern</span>
                <select
                  className="text-input"
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value as PatternKind)}
                >
                  {(['dots', 'grid', 'stripes', 'checker'] as PatternKind[]).map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <Slider label="Gap" value={gap} min={8} max={40} onChange={setGap} />
            </>
          ) : null}
          {kind === 'triangle' || kind === 'loader' ? (
            <Slider label="Size" value={size} min={12} max={80} onChange={setSize} />
          ) : null}
          {kind === 'triangle' ? (
            <label className="field">
              <span>Point</span>
              <select className="text-input" value={point} onChange={(e) => setPoint(e.target.value as TrianglePoint)}>
                {(['up', 'down', 'left', 'right'] as TrianglePoint[]).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === 'textshadow' ? (
            <>
              <label className="field">
                <span>Style</span>
                <select
                  className="text-input"
                  value={tsPreset}
                  onChange={(e) => {
                    const next = e.target.value as TextShadowPreset
                    setTsPreset(next)
                    setTsSize(next === 'neon' ? 10 : next === 'outline' ? 2 : next === 'layered' ? 4 : 8)
                    setTsFill(next === 'layered' ? '#161613' : '#ffffff')
                  }}
                >
                  <option value="layered">Layered</option>
                  <option value="long">Long / 3D</option>
                  <option value="neon">Neon</option>
                  <option value="outline">Outline</option>
                </select>
              </label>
              <Slider
                label={
                  tsPreset === 'neon'
                    ? 'Glow'
                    : tsPreset === 'outline'
                      ? 'Stroke'
                      : tsPreset === 'long'
                        ? 'Length'
                        : 'Offset'
                }
                value={tsSize}
                min={tsPreset === 'outline' ? 0.5 : 1}
                max={tsPreset === 'long' ? 40 : 24}
                step={tsPreset === 'outline' ? 0.5 : 1}
                onChange={setTsSize}
              />
              {tsPreset === 'layered' || tsPreset === 'long' ? (
                <Slider label="Angle" value={tsAngle} min={0} max={359} onChange={setTsAngle} />
              ) : null}
              {tsPreset === 'layered' ? (
                <label className="field">
                  <span>Second colour</span>
                  <input type="color" value={tsAccent} onChange={(e) => setTsAccent(e.target.value)} />
                </label>
              ) : null}
              <label className="field">
                <span>Text colour</span>
                <input type="color" value={tsFill} onChange={(e) => setTsFill(e.target.value)} />
              </label>
              <label className="field">
                <span>Text</span>
                <input className="text-input" value={tsText} onChange={(e) => setTsText(e.target.value)} />
              </label>
            </>
          ) : null}
          {kind === 'neu' ? (
            <>
              <label className="field">
                <span>Shape</span>
                <select
                  className="text-input"
                  value={neuShape}
                  onChange={(e) => setNeuShape(e.target.value as NeuShape)}
                >
                  <option value="flat">Flat</option>
                  <option value="concave">Concave</option>
                  <option value="convex">Convex</option>
                  <option value="pressed">Pressed</option>
                </select>
              </label>
              <Slider label="Size" value={neuSize} min={60} max={260} onChange={setNeuSize} />
              <Slider label="Radius" value={neuRadius} min={0} max={130} onChange={setNeuRadius} />
              <Slider label="Distance" value={neuDistance} min={2} max={50} onChange={setNeuDistance} />
              <Slider
                label="Intensity"
                value={neuIntensity}
                min={0.01}
                max={0.6}
                step={0.01}
                onChange={setNeuIntensity}
              />
              <Slider label="Blur" value={neuBlur} min={0} max={100} onChange={setNeuBlur} />
              <label className="field">
                <span>Surface colour</span>
                <input type="color" value={neuColor} onChange={(e) => setNeuColor(e.target.value)} />
              </label>
              <p className="hint">
                Set the page behind it to the same colour. Very dark or pure black surfaces cannot lighten.
              </p>
            </>
          ) : null}
          {kind === 'brutal' ? (
            <>
              <label className="field">
                <span>Apply to</span>
                <select
                  className="text-input"
                  value={brutal.target}
                  onChange={(e) => setBrutal((b) => ({ ...b, target: e.target.value as BrutalOptions['target'] }))}
                >
                  <option value="button">Button</option>
                  <option value="card">Card</option>
                </select>
              </label>
              <Slider
                label="Border"
                value={brutal.border}
                min={1}
                max={8}
                onChange={(v) => setBrutal((b) => ({ ...b, border: v }))}
              />
              <Slider
                label="Shadow X"
                value={brutal.offsetX}
                min={-16}
                max={16}
                onChange={(v) => setBrutal((b) => ({ ...b, offsetX: v }))}
              />
              <Slider
                label="Shadow Y"
                value={brutal.offsetY}
                min={-16}
                max={16}
                onChange={(v) => setBrutal((b) => ({ ...b, offsetY: v }))}
              />
              <Slider
                label="Radius"
                value={brutal.radius}
                min={0}
                max={32}
                onChange={(v) => setBrutal((b) => ({ ...b, radius: v }))}
              />
              <div className="row">
                <label className="field">
                  <span>Fill</span>
                  <input
                    type="color"
                    value={brutal.background}
                    onChange={(e) => setBrutal((b) => ({ ...b, background: e.target.value }))}
                  />
                </label>
                <label className="field">
                  <span>Text</span>
                  <input
                    type="color"
                    value={brutal.text}
                    onChange={(e) => setBrutal((b) => ({ ...b, text: e.target.value }))}
                  />
                </label>
                <label className="field">
                  <span>Border and shadow</span>
                  <input
                    type="color"
                    value={brutal.ink}
                    onChange={(e) => setBrutal((b) => ({ ...b, ink: e.target.value }))}
                  />
                </label>
              </div>
            </>
          ) : null}
          {kind === 'button' ? (
            <>
              <label className="field">
                <span>Variant</span>
                <select
                  className="text-input"
                  value={button.variant}
                  onChange={(e) => setButton((b) => ({ ...b, variant: e.target.value as ButtonVariant }))}
                >
                  <option value="solid">Solid</option>
                  <option value="outline">Outline</option>
                  <option value="soft">Soft</option>
                  <option value="ghost">Ghost</option>
                  <option value="brutal">Neo-brutal</option>
                </select>
              </label>
              <Slider
                label="Padding X"
                value={button.padX}
                min={4}
                max={48}
                onChange={(v) => setButton((b) => ({ ...b, padX: v }))}
              />
              <Slider
                label="Padding Y"
                value={button.padY}
                min={2}
                max={28}
                onChange={(v) => setButton((b) => ({ ...b, padY: v }))}
              />
              <Slider
                label="Radius"
                value={button.radius}
                min={0}
                max={40}
                onChange={(v) => setButton((b) => ({ ...b, radius: v }))}
              />
              <Slider
                label="Font size"
                value={button.fontSize}
                min={11}
                max={28}
                onChange={(v) => setButton((b) => ({ ...b, fontSize: v }))}
              />
              <Slider
                label="Font weight"
                value={button.fontWeight}
                min={300}
                max={900}
                step={100}
                onChange={(v) => setButton((b) => ({ ...b, fontWeight: v }))}
              />
              <div className="row">
                <label className="field">
                  <span>Brand colour</span>
                  <input
                    type="color"
                    value={button.color}
                    onChange={(e) => setButton((b) => ({ ...b, color: e.target.value }))}
                  />
                </label>
                <label className="field">
                  <span>Label colour</span>
                  <input
                    type="color"
                    value={button.text}
                    onChange={(e) => setButton((b) => ({ ...b, text: e.target.value }))}
                  />
                </label>
              </div>
            </>
          ) : null}
          {kind === 'noise' ? (
            <>
              <Slider
                label="Base frequency"
                value={noise.baseFrequency}
                min={0.05}
                max={2}
                step={0.05}
                onChange={(v) => setNoise((n) => ({ ...n, baseFrequency: v }))}
              />
              <Slider
                label="Octaves"
                value={noise.octaves}
                min={1}
                max={8}
                onChange={(v) => setNoise((n) => ({ ...n, octaves: v }))}
              />
              <Slider
                label="Opacity"
                value={noise.opacity}
                min={0.02}
                max={1}
                step={0.01}
                onChange={(v) => setNoise((n) => ({ ...n, opacity: v }))}
              />
              <label className="field">
                <span>Background</span>
                <input
                  type="color"
                  value={noise.background}
                  onChange={(e) => setNoise((n) => ({ ...n, background: e.target.value }))}
                />
              </label>
            </>
          ) : null}
          {kind !== 'radius' &&
          kind !== 'bezier' &&
          kind !== 'neu' &&
          kind !== 'brutal' &&
          kind !== 'button' &&
          kind !== 'noise' ? (
            <label className="field">
              <span>{kind === 'textshadow' ? 'Shadow colour' : 'Colour'}</span>
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </label>
          ) : null}
          <label className="field css-output">
            <span>CSS</span>
            <textarea
              className="code-area"
              rows={Math.min(14, Math.max(3, css.split('\n').length + 1))}
              readOnly
              value={css}
            />
          </label>
          <button type="button" className="btn btn-primary" onClick={() => void copy(css, 'css')}>
            {copied === 'css' ? 'Copied' : 'Copy CSS'}
          </button>
        </section>
        <aside className="panel css-stage" data-kind={kind}>
          {kind === 'pattern' || kind === 'noise' ? <style>{`.css-card { ${css} }`}</style> : null}
          {kind === 'button' ? <style>{buttonCss(button, `.${BTN_PREVIEW}`)}</style> : null}
          {kind === 'brutal' ? <style>{brutalCss(brutal, `.${BRUTAL_PREVIEW}`)}</style> : null}
          {kind === 'textshadow' ? (
            <p
              className="css-text-preview"
              style={{
                color: tsFill,
                textShadow: textShadowCss({ preset: tsPreset, color, accent: tsAccent, size: tsSize, angle: tsAngle }),
              }}
            >
              {tsText || 'Shadow'}
            </p>
          ) : null}
          {kind === 'neu' && neuPreview ? (
            <div className="css-neu-stage" style={{ background: neuColor }}>
              <div
                style={{
                  width: neuSize,
                  height: neuSize,
                  maxWidth: '100%',
                  borderRadius: neuPreview.borderRadius,
                  background: neuPreview.background,
                  boxShadow: neuPreview.boxShadow,
                }}
              />
            </div>
          ) : null}
          {kind === 'brutal' ? (
            brutal.target === 'button' ? (
              <button type="button" className={BRUTAL_PREVIEW}>
                Press me
              </button>
            ) : (
              <div className={`${BRUTAL_PREVIEW} css-brutal-card`}>
                <strong>Card title</strong>
                <span>Thick border, hard shadow.</span>
              </div>
            )
          ) : null}
          {kind === 'button' ? (
            <button type="button" className={BTN_PREVIEW}>
              Button
            </button>
          ) : null}
          {kind === 'loader' ? (
            <div className="css-loader" style={{ width: size, height: size, borderTopColor: color }} />
          ) : null}
          {kind === 'switch' ? (
            <button
              type="button"
              className="css-switch"
              aria-checked={on}
              onClick={() => setOn((v) => !v)}
              style={{ background: on ? color : undefined }}
            />
          ) : null}
          {kind === 'check' ? (
            <button
              type="button"
              className="css-check"
              aria-checked={on}
              onClick={() => setOn((v) => !v)}
              style={{ borderColor: color, background: on ? color : 'transparent' }}
            />
          ) : null}
          {kind === 'glitch' ? (
            <p className="css-glitch" data-text={glitch || 'BitKit'} style={{ color }}>
              {glitch || 'BitKit'}
            </p>
          ) : null}
          {kind === 'glitch' ? (
            <label className="field">
              <span>Text</span>
              <input className="text-input" value={glitch} onChange={(e) => setGlitch(e.target.value)} />
            </label>
          ) : null}
          {kind === 'triangle' ? (
            <div
              style={{
                width: 0,
                height: 0,
                ...(point === 'up'
                  ? {
                      borderLeft: `${size}px solid transparent`,
                      borderRight: `${size}px solid transparent`,
                      borderBottom: `${size}px solid ${color}`,
                    }
                  : point === 'down'
                    ? {
                        borderLeft: `${size}px solid transparent`,
                        borderRight: `${size}px solid transparent`,
                        borderTop: `${size}px solid ${color}`,
                      }
                    : point === 'left'
                      ? {
                          borderTop: `${size}px solid transparent`,
                          borderBottom: `${size}px solid transparent`,
                          borderRight: `${size}px solid ${color}`,
                        }
                      : {
                          borderTop: `${size}px solid transparent`,
                          borderBottom: `${size}px solid transparent`,
                          borderLeft: `${size}px solid ${color}`,
                        }),
              }}
            />
          ) : null}
          {kind !== 'loader' &&
          kind !== 'switch' &&
          kind !== 'check' &&
          kind !== 'glitch' &&
          kind !== 'triangle' &&
          kind !== 'textshadow' &&
          kind !== 'neu' &&
          kind !== 'brutal' &&
          kind !== 'button' ? (
            <div className="css-card" style={previewStyle} data-move={kind === 'bezier' ? '1' : undefined} />
          ) : null}
        </aside>
      </div>
    </ToolLayout>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
}) {
  return (
    <label className="field">
      <span>
        {label} · {value}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

/** Hex plus opacity as a CSS color; full opacity keeps the plain hex. */
function withAlpha(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!match || alpha >= 1) return hex
  const value = Number.parseInt(match[1], 16)
  return `rgb(${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255} / ${Math.round(alpha * 100) / 100})`
}
