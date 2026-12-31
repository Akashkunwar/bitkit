import { useMemo, useState } from 'react'
import { Copy, Download, Plus, RotateCcw, Shuffle, X } from 'lucide-react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { ErrorText } from '../../components/ErrorText'
import { HexInput } from '../../components/HexInput'
import { NumberSlider } from '../../components/NumberSlider'
import { PictureSize } from '../../components/PictureSize'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { ToolLayout } from '../../components/ToolLayout'
import { canvasRoom } from '../../lib/canvasRoom'
import { blobRows, blobsFromRows, rowsAreBlobs, rowsAreStops, stopRows, stopsFromRows } from '../../lib/designState'
import { downloadNamed } from '../../lib/download'
import {
  defaultGradient,
  gradientCss,
  gradientCssRule,
  gradientSvg,
  paintGradient,
  uid,
  type GradientState,
  type GradientStop,
  type MeshBlob,
} from '../../lib/gradient'
import { useI18n } from '../../lib/i18n'
import { encodeCanvas } from '../../lib/imagePixels'
import { makePalette } from '../../lib/paletteMaker'
import { MOST_SIDE } from '../../lib/pictureSizes'
import { isColour } from '../../lib/prefs'
import { within } from '../../lib/shareLink'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemembered } from '../../lib/useRemembered'
import { useRemoval } from '../../lib/useRemoval'
import './gradient.css'

const RADIAL_POSITIONS: Record<string, [string, string]> = {
  center: ['Middle', 'बीच में'],
  'top left': ['Top left', 'ऊपर बाएँ'],
  top: ['Top', 'ऊपर'],
  'top right': ['Top right', 'ऊपर दाएँ'],
  left: ['Left', 'बाएँ'],
  right: ['Right', 'दाएँ'],
  'bottom left': ['Bottom left', 'नीचे बाएँ'],
  bottom: ['Bottom', 'नीचे'],
  'bottom right': ['Bottom right', 'नीचे दाएँ'],
}

const oneColour = () => makePalette({ count: 3, harmony: 'any' })[1]

export default function GradientTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [type, setType] = useQueryMode<GradientState['type']>(['linear', 'radial', 'conic', 'mesh'], 'linear', 'type')
  const [design, setState] = useState<GradientState>(defaultGradient)
  const [size, setSize] = useState({ width: 1920, height: 1080 })
  const [error, setError] = useState<string | null>(null)
  const state = useMemo(() => ({ ...design, type }), [design, type])
  const { copied, copy } = useCopied()

  const css = useMemo(() => gradientCss(state), [state])
  const rule = useMemo(() => gradientCssRule(state), [state])
  const ordered = useMemo(() => [...state.stops].sort((a, b) => a.position - b.position), [state.stops])

  const patch = (partial: Partial<GradientState>) => setState((prev) => ({ ...prev, ...partial }))

  const reset = useRemembered('gradient', {
    angle: [design.angle, (angle) => patch({ angle }), within(0, 360)],
    shape: [design.radialShape, (radialShape) => patch({ radialShape }), ['circle', 'ellipse']],
    position: [
      design.radialPosition,
      (radialPosition) => patch({ radialPosition }),
      (value: string) => Object.hasOwn(RADIAL_POSITIONS, value),
    ],
    stops: [stopRows(design.stops), (rows: string[][]) => patch({ stops: stopsFromRows(rows) }), rowsAreStops],
    background: [design.meshBackground, (meshBackground) => patch({ meshBackground }), isColour],
    points: [blobRows(design.meshBlobs), (rows: string[][]) => patch({ meshBlobs: blobsFromRows(rows) }), rowsAreBlobs],
    size: [
      [size.width, size.height],
      ([width, height]: number[]) => setSize({ width, height }),
      (sides: number[]) =>
        sides.length === 2 && sides.every((side) => Number.isInteger(side) && side >= 16 && side <= MOST_SIDE),
    ],
  })

  const updateStop = (id: string, partial: Partial<GradientStop>) =>
    patch({ stops: state.stops.map((s) => (s.id === id ? { ...s, ...partial } : s)) })

  const updateBlob = (id: string, partial: Partial<MeshBlob>) =>
    patch({ meshBlobs: state.meshBlobs.map((b) => (b.id === id ? { ...b, ...partial } : b)) })

  const randomize = () => {
    if (state.type === 'mesh') {
      const [base, ...colours] = makePalette({ count: state.meshBlobs.length + 1, harmony: 'any' })
      patch({
        meshBackground: base,
        meshBlobs: state.meshBlobs.map((b, i) => ({
          ...b,
          color: colours[i],
          x: Math.round(Math.random() * 100),
          y: Math.round(Math.random() * 100),
        })),
      })
    } else {
      const colours = makePalette({ count: state.stops.length, harmony: 'any' })
      patch({
        angle: Math.round(Math.random() * 360),
        stops: ordered.map((s, i) => ({ ...s, color: colours[i] })),
      })
    }
  }

  const picture = async (): Promise<Blob> => {
    const { width, height } = size
    const room = canvasRoom(width, height)
    if (room < 1)
      throw new Error(
        L(
          `This device cannot draw a picture that large. Try ${Math.floor(width * room)} × ${Math.floor(height * room)}.`,
          `यह डिवाइस इतनी बड़ी तस्वीर नहीं बना सकता। ${Math.floor(width * room)} × ${Math.floor(height * room)} आज़माएँ।`,
        ),
      )
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(L('The picture could not be made.', 'तस्वीर नहीं बन सकी।'))
    paintGradient(ctx, state, width, height)
    return encodeCanvas(canvas, 'image/png')
  }

  const name = `gradient-${size.width}x${size.height}`
  const save = async (kind: 'png' | 'svg') => {
    setError(null)
    try {
      const blob =
        kind === 'png'
          ? await picture()
          : new Blob([gradientSvg(state, size.width, size.height)], { type: 'image/svg+xml' })
      await downloadNamed(blob, `${name}.${kind}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : L('The picture could not be made.', 'तस्वीर नहीं बन सकी।'))
    }
  }

  const buttons = (
    <>
      <button type="button" className="btn btn-primary btn-block" onClick={() => void copy(rule, 'css')}>
        <Copy size={16} aria-hidden="true" />
        {copied === 'css' ? L('Copied', 'कॉपी हो गया') : L('Copy CSS', 'CSS कॉपी करें')}
      </button>
      <button type="button" className="btn btn-block" onClick={() => void save('png')}>
        <Download size={16} aria-hidden="true" />
        PNG
      </button>
    </>
  )

  return (
    <ToolLayout
      title="Gradient builder"
      lede="Linear, radial, conic and mesh gradients, as CSS to copy or a picture of any size."
    >
      <div className="split">
        <section className="panel stack">
          <div className="gradient-stage checker">
            <div
              className="gradient-sheet"
              role="img"
              aria-label={L('Preview of the gradient', 'ग्रेडिएंट की झलक')}
              style={{ background: css, aspectRatio: `${size.width} / ${size.height}` }}
            />
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={randomize}>
              <Shuffle size={16} aria-hidden="true" />
              {L('Surprise me', 'अचानक कोई रंग')}
            </button>
            <button type="button" className="btn" onClick={reset}>
              <RotateCcw size={16} aria-hidden="true" />
              {L('Start again', 'फिर से शुरू करें')}
            </button>
          </div>
          <label className="field">
            <span>CSS</span>
            <textarea className="code-area gradient-code" rows={state.type === 'mesh' ? 7 : 3} readOnly value={rule} />
          </label>
          <PictureSize {...size} onChange={(width, height) => setSize({ width, height })} />
          <div className="row">
            <button type="button" className="btn" onClick={() => void save('png')}>
              <Download size={16} aria-hidden="true" />
              {L('Download PNG', 'PNG डाउनलोड करें')}
            </button>
            <button type="button" className="btn" onClick={() => void save('svg')}>
              <Download size={16} aria-hidden="true" />
              {L('Download SVG', 'SVG डाउनलोड करें')}
            </button>
            <CopyImageButton image={picture} />
          </div>
          <ErrorText>{error}</ErrorText>
          <SendMade from="gradient" name={`${name}.png`} make={picture} />
        </section>
        <aside className="panel stack">
          <Segmented
            label={L('Type', 'प्रकार')}
            value={state.type}
            options={[
              { value: 'linear', label: L('Linear', 'सीधा') },
              { value: 'radial', label: L('Radial', 'गोल') },
              { value: 'conic', label: L('Conic', 'शंकु') },
              { value: 'mesh', label: L('Mesh', 'मेश') },
            ]}
            onChange={setType}
          />

          {state.type === 'linear' || state.type === 'conic' ? (
            <NumberSlider
              label={L('Angle', 'कोण')}
              value={state.angle}
              min={0}
              max={360}
              suffix="°"
              onChange={(angle) => patch({ angle: Math.max(0, angle) })}
            />
          ) : null}

          {state.type === 'radial' ? (
            <Segmented
              label={L('Shape', 'आकार')}
              value={state.radialShape}
              options={[
                { value: 'circle', label: L('Circle', 'गोला') },
                { value: 'ellipse', label: L('Ellipse', 'अंडाकार') },
              ]}
              onChange={(radialShape) => patch({ radialShape })}
            />
          ) : null}

          {state.type === 'radial' || state.type === 'conic' ? (
            <label className="field">
              <span>{L('Centre', 'केंद्र')}</span>
              <select
                className="text-input"
                value={state.radialPosition}
                onChange={(e) => patch({ radialPosition: e.target.value })}
              >
                {Object.entries(RADIAL_POSITIONS).map(([position, [en, hi]]) => (
                  <option key={position} value={position}>
                    {L(en, hi)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {state.type !== 'mesh' ? (
            <>
              {state.stops.map((stop, i) => (
                <fieldset key={stop.id} className="gradient-stop">
                  <legend className="visually-hidden">{L(`Colour ${i + 1}`, `रंग ${i + 1}`)}</legend>
                  <div className="gradient-stop-head">
                    <HexInput
                      label={L(`Colour ${i + 1}`, `रंग ${i + 1}`)}
                      value={stop.color}
                      onChange={(color) => updateStop(stop.id, { color })}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={L(`Remove colour ${i + 1}`, `रंग ${i + 1} हटाएँ`)}
                      disabled={state.stops.length <= 2}
                      onClick={() =>
                        takeOut(
                          state.stops,
                          (change) => setState((prev) => ({ ...prev, stops: change(prev.stops) })),
                          state.stops.filter((s) => s.id !== stop.id),
                          { name: stop.color },
                        )
                      }
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <NumberSlider
                    label={L('Position', 'जगह')}
                    value={stop.position}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(position) => updateStop(stop.id, { position: Math.max(0, position) })}
                  />
                  <NumberSlider
                    label={L('Opacity', 'गाढ़ापन')}
                    value={stop.alpha ?? 100}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(alpha) => updateStop(stop.id, { alpha: Math.max(0, alpha) })}
                  />
                </fieldset>
              ))}
              <button
                type="button"
                className="btn"
                disabled={state.stops.length >= 8}
                onClick={() => patch({ stops: [...state.stops, { id: uid(), color: oneColour(), position: 50 }] })}
              >
                <Plus size={16} aria-hidden="true" />
                {L('Add a colour', 'रंग जोड़ें')}
              </button>
            </>
          ) : (
            <>
              <HexInput
                label={L('Base colour', 'मूल रंग')}
                value={state.meshBackground}
                onChange={(meshBackground) => patch({ meshBackground })}
              />
              {state.meshBlobs.map((blob, i) => (
                <fieldset key={blob.id} className="gradient-stop">
                  <legend className="visually-hidden">{L(`Glow ${i + 1}`, `चमक ${i + 1}`)}</legend>
                  <div className="gradient-stop-head">
                    <HexInput
                      label={L(`Glow ${i + 1}`, `चमक ${i + 1}`)}
                      value={blob.color}
                      onChange={(color) => updateBlob(blob.id, { color })}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={L(`Remove glow ${i + 1}`, `चमक ${i + 1} हटाएँ`)}
                      disabled={state.meshBlobs.length <= 1}
                      onClick={() =>
                        takeOut(
                          state.meshBlobs,
                          (change) => setState((prev) => ({ ...prev, meshBlobs: change(prev.meshBlobs) })),
                          state.meshBlobs.filter((b) => b.id !== blob.id),
                          { name: blob.color },
                        )
                      }
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <NumberSlider
                    label={L('Across', 'आड़ा')}
                    value={blob.x}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(x) => updateBlob(blob.id, { x: Math.max(0, x) })}
                  />
                  <NumberSlider
                    label={L('Down', 'नीचे')}
                    value={blob.y}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(y) => updateBlob(blob.id, { y: Math.max(0, y) })}
                  />
                  <NumberSlider
                    label={L('Spread', 'फैलाव')}
                    value={blob.radius}
                    min={10}
                    max={100}
                    suffix="%"
                    onChange={(radius) => updateBlob(blob.id, { radius: Math.max(1, radius) })}
                  />
                  <NumberSlider
                    label={L('Opacity', 'गाढ़ापन')}
                    value={blob.alpha ?? 100}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(alpha) => updateBlob(blob.id, { alpha: Math.max(0, alpha) })}
                  />
                </fieldset>
              ))}
              <button
                type="button"
                className="btn"
                disabled={state.meshBlobs.length >= 6}
                onClick={() =>
                  patch({
                    meshBlobs: [...state.meshBlobs, { id: uid(), color: oneColour(), x: 50, y: 50, radius: 50 }],
                  })
                }
              >
                <Plus size={16} aria-hidden="true" />
                {L('Add a glow', 'चमक जोड़ें')}
              </button>
            </>
          )}
          <SaveBar panel>{buttons}</SaveBar>
        </aside>
      </div>
      <SaveBar>{buttons}</SaveBar>
    </ToolLayout>
  )
}
