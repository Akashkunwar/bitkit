import { useMemo, useState } from 'react'
import { Copy, Download, Shuffle } from 'lucide-react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { ErrorText } from '../../components/ErrorText'
import { HexInput } from '../../components/HexInput'
import { PictureSize } from '../../components/PictureSize'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { ToolLayout } from '../../components/ToolLayout'
import { canvasRoom } from '../../lib/canvasRoom'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { makePalette } from '../../lib/paletteMaker'
import { MOST_SIDE } from '../../lib/pictureSizes'
import { isColour } from '../../lib/prefs'
import { within } from '../../lib/shareLink'
import { sceneSvg, type SceneKind, type Spread } from '../../lib/shapeScenes'
import { blobSvg, patternSvg, placeholderSvg } from '../../lib/shapes'
import { svgPicture } from '../../lib/svgPicture'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemembered } from '../../lib/useRemembered'
import './shapes.css'

const KINDS = ['waves', 'peaks', 'blobs', 'blob', 'dots', 'grid', 'stripes', 'box'] as const
type Kind = (typeof KINDS)[number]

const side = (value: number) => Number.isInteger(value) && value >= 16 && value <= MOST_SIDE

export default function ShapesTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [kind, setKind] = useQueryMode<Kind>(KINDS, 'waves')
  const [seed, setSeed] = useState(1)
  const [fill, setFill] = useState('#c45b2d')
  const [to, setTo] = useState('#1d4e89')
  const [background, setBackground] = useState('#ffffff')
  const [clear, setClear] = useState(true)
  const [size, setSize] = useState({ width: 1920, height: 1080 })
  const [layers, setLayers] = useState(4)
  const [points, setPoints] = useState(3)
  const [wild, setWild] = useState(50)
  const [reach, setReach] = useState(60)
  const [top, setTop] = useState(false)
  const [spread, setSpread] = useState<Spread>('scattered')
  const [step, setStep] = useState(16)
  const [weight, setWeight] = useState(2)
  const [label, setLabel] = useState('')
  const [error, setError] = useState<string | null>(null)
  useRemembered('shapes', {
    seed: [seed, setSeed],
    fill: [fill, setFill, isColour],
    to: [to, setTo, isColour],
    background: [background, setBackground, isColour],
    clear: [clear, setClear],
    width: [size.width, (width) => setSize((now) => ({ ...now, width })), side],
    height: [size.height, (height) => setSize((now) => ({ ...now, height })), side],
    layers: [layers, setLayers, within(1, 10)],
    points: [points, setPoints, within(1, 10)],
    wild: [wild, setWild, within(0, 100)],
    reach: [reach, setReach, within(5, 100)],
    top: [top, setTop],
    spread: [spread, setSpread, ['scattered', 'corners', 'middle']],
    step: [step, setStep, within(4, 200)],
    weight: [weight, setWeight, within(1, 60)],
    label: [label, setLabel],
  })
  const { copied, copy } = useCopied()

  const scene = kind === 'waves' || kind === 'peaks' || kind === 'blobs'
  const pattern = kind === 'dots' || kind === 'grid' || kind === 'stripes'
  const { width, height } = kind === 'blob' ? { width: 1000, height: 1000 } : size
  const behind = clear ? null : background

  /** `code` is what is copied: a pattern is one tile there, and the whole picture in `full`. */
  const { code, full } = useMemo(() => {
    if (kind === 'waves' || kind === 'peaks' || kind === 'blobs') {
      const drawn = sceneSvg({
        ...{ kind: kind as SceneKind, ...size, layers, points, wild, reach, top, spread },
        ...{ from: fill, to, background: behind, seed },
      })
      return { code: drawn, full: drawn }
    }
    if (kind === 'blob') {
      const drawn = blobSvg(seed, fill)
      return { code: drawn, full: drawn }
    }
    if (kind === 'box') {
      const drawn = placeholderSvg(size.width, size.height, label, fill)
      return { code: drawn, full: drawn }
    }
    const look = { step, weight: Math.min(weight, step / 2), background: behind }
    return {
      code: patternSvg(kind, fill, { ...look, width: step, height: step }),
      full: patternSvg(kind, fill, { ...look, ...size }),
    }
  }, [kind, size, layers, points, wild, reach, top, spread, fill, to, behind, seed, label, step, weight])

  const url = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}`
  const picture = async () => {
    const room = canvasRoom(width, height)
    if (room < 1)
      throw new Error(
        L(
          `This device cannot draw a picture that large. Try ${Math.floor(width * room)} × ${Math.floor(height * room)}.`,
          `यह डिवाइस इतनी बड़ी तस्वीर नहीं बना सकता। ${Math.floor(width * room)} × ${Math.floor(height * room)} आज़माएँ।`,
        ),
      )
    return svgPicture(full, width, height)
  }

  const save = async (as: 'svg' | 'png') => {
    setError(null)
    try {
      const blob = as === 'svg' ? new Blob([code], { type: 'image/svg+xml' }) : await picture()
      await downloadNamed(blob, `${kind}.${as}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : L('The picture could not be made.', 'तस्वीर नहीं बन सकी।'))
    }
  }

  const another = () => setSeed((now) => now + 1)
  const recolour = () => {
    const [first, , last] = makePalette({ count: 3, harmony: 'any' })
    setFill(first)
    setTo(last)
  }

  const names: Record<Kind, string> = {
    waves: L('Waves', 'लहरें'),
    peaks: L('Peaks', 'पहाड़'),
    blobs: L('Blob scene', 'ब्लॉब दृश्य'),
    blob: L('One blob', 'एक ब्लॉब'),
    dots: L('Dots', 'बिंदियाँ'),
    grid: L('Grid', 'जाली'),
    stripes: L('Stripes', 'धारियाँ'),
    box: L('Placeholder', 'खाली बॉक्स'),
  }

  const range = (text: string, value: number, min: number, max: number, set: (value: number) => void, unit = '') => (
    <label className="field">
      <span>
        {text} · {value}
        {unit}
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(event) => set(Number(event.target.value))} />
    </label>
  )

  const buttons = (
    <>
      <button type="button" className="btn btn-primary btn-block" onClick={() => void save('svg')}>
        <Download size={16} aria-hidden="true" />
        SVG
      </button>
      <button type="button" className="btn btn-block" onClick={() => void save('png')}>
        <Download size={16} aria-hidden="true" />
        PNG
      </button>
    </>
  )

  return (
    <ToolLayout
      title="Wave and shape maker"
      lede="Layered waves, peaks, blobs and patterns for a page or a picture, as SVG or PNG."
    >
      <Segmented
        label={L('Shape', 'आकृति')}
        value={kind}
        options={KINDS.map((value) => ({ value, label: names[value] }))}
        onChange={setKind}
      />
      <div className="split">
        <section className="panel stack">
          <div className="shapes-view checker">
            <img
              alt={L(`Preview: ${names[kind]}`, `झलक: ${names[kind]}`)}
              src={url(full)}
              width={width}
              height={height}
              data-kind={kind}
            />
          </div>
          <div className="row">
            {scene || kind === 'blob' ? (
              <button type="button" className="btn" onClick={another}>
                <Shuffle size={16} aria-hidden="true" />
                {L('Another one', 'दूसरा बनाएँ')}
              </button>
            ) : null}
            <button type="button" className="btn" onClick={recolour}>
              <Shuffle size={16} aria-hidden="true" />
              {L('Other colours', 'दूसरे रंग')}
            </button>
          </div>
          <label className="field shapes-code">
            <span>SVG</span>
            <textarea className="code-area" rows={5} readOnly value={code} />
          </label>
          <div className="row">
            <button type="button" className="btn" onClick={() => void copy(code, 'svg')}>
              <Copy size={16} aria-hidden="true" />
              {copied === 'svg' ? L('Copied', 'कॉपी हो गया') : L('Copy SVG', 'SVG कॉपी करें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void copy(
                  `background: url("${url(code)}")${pattern ? '' : ` center ${top ? 'top' : 'bottom'} / 100% auto no-repeat`};`,
                  'css',
                )
              }
            >
              <Copy size={16} aria-hidden="true" />
              {copied === 'css' ? L('Copied', 'कॉपी हो गया') : L('Copy CSS', 'CSS कॉपी करें')}
            </button>
            <CopyImageButton image={picture} />
          </div>
          <ErrorText>{error}</ErrorText>
          <SendMade from="shapes" name={`${kind}.png`} make={picture} />
        </section>
        <aside className="panel stack">
          <HexInput
            label={scene ? L('First colour', 'पहला रंग') : L('Colour', 'रंग')}
            value={fill}
            onChange={setFill}
          />
          {scene && layers > 1 ? <HexInput label={L('Last colour', 'आखिरी रंग')} value={to} onChange={setTo} /> : null}
          {scene || pattern ? (
            <>
              <label className="shapes-check">
                <input type="checkbox" checked={clear} onChange={(event) => setClear(event.target.checked)} />
                {L('See-through background', 'पारदर्शी पृष्ठभूमि')}
              </label>
              {clear ? null : (
                <HexInput label={L('Background', 'पृष्ठभूमि')} value={background} onChange={setBackground} />
              )}
            </>
          ) : null}
          {scene ? (
            <>
              {range(kind === 'blobs' ? L('Blobs', 'ब्लॉब') : L('Layers', 'परतें'), layers, 1, 10, setLayers)}
              {range(
                kind === 'waves'
                  ? L('Waves across', 'आड़ी लहरें')
                  : kind === 'peaks'
                    ? L('Peaks across', 'आड़े पहाड़')
                    : L('Bumps', 'उभार'),
                points,
                1,
                10,
                setPoints,
              )}
              {range(L('Unevenness', 'ऊबड़-खाबड़'), wild, 0, 100, setWild, '%')}
              {range(
                kind === 'blobs' ? L('How large', 'कितने बड़े') : L('Height', 'ऊँचाई'),
                reach,
                5,
                100,
                setReach,
                '%',
              )}
              {kind === 'blobs' ? (
                <Segmented
                  label={L('Where they lie', 'कहाँ रखें')}
                  value={spread}
                  onChange={setSpread}
                  block
                  options={[
                    { value: 'scattered', label: L('Scattered', 'बिखरे') },
                    { value: 'corners', label: L('Corners', 'कोनों में') },
                    { value: 'middle', label: L('Middle', 'बीच में') },
                  ]}
                />
              ) : (
                <Segmented
                  label={L('They grow from', 'कहाँ से निकलें')}
                  value={top ? 'top' : 'bottom'}
                  onChange={(value) => setTop(value === 'top')}
                  block
                  options={[
                    { value: 'bottom', label: L('The bottom', 'नीचे से') },
                    { value: 'top', label: L('The top', 'ऊपर से') },
                  ]}
                />
              )}
            </>
          ) : null}
          {pattern ? (
            <>
              {range(L('Spacing', 'दूरी'), step, 4, 200, setStep, 'px')}
              {range(
                kind === 'dots' ? L('Dot size', 'बिंदी का आकार') : L('Line width', 'लकीर की मोटाई'),
                weight,
                1,
                60,
                setWeight,
                'px',
              )}
              <p className="hint">
                {L(
                  'The SVG is one tile that repeats without a seam. The PNG fills the size below.',
                  'SVG एक टुकड़ा है जो बिना जोड़ दिखे दोहराता है। PNG नीचे के पूरे आकार में बनती है।',
                )}
              </p>
            </>
          ) : null}
          {kind === 'blob' ? null : <PictureSize {...size} onChange={(w, h) => setSize({ width: w, height: h })} />}
          {kind === 'box' ? (
            <label className="field">
              <span>{L('Label (optional)', 'लेबल (ज़रूरी नहीं)')}</span>
              <input
                className="text-input"
                value={label}
                maxLength={120}
                onChange={(event) => setLabel(event.target.value)}
              />
            </label>
          ) : null}
          <SaveBar panel>{buttons}</SaveBar>
        </aside>
      </div>
      <SaveBar>{buttons}</SaveBar>
    </ToolLayout>
  )
}
