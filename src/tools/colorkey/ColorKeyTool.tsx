import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { Download, Pipette } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { SendTo } from '../../components/SendTo'
import { triggerDownload } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { parseHex, rgbToHex, type Rgb } from '../../lib/contrast'
import { CAPPED_HINT } from '../../lib/image/safeCanvas'
import {
  canvasPixels,
  decodeToCanvas,
  nextFrame,
  pixelsToBlob,
  pixelsToCanvas,
  type Pixels,
} from '../../lib/imagePixels'
import {
  alphaBounds,
  applyKey,
  borderColor,
  clearedShare,
  cropPixels,
  deltaE,
  keyedName,
  padRect,
  screenColor,
  type InkColor,
  type KeyOptions,
  type Mode,
  type Screen,
} from '../../lib/colorKey'

const PREVIEW_MAX = 1200

type Source = { pixels: Pixels; scale: number; capped: boolean; fullWidth: number; fullHeight: number; name: string }
type Zoom = 'fit' | '2' | '4'

const MODE_DEFAULTS: Record<Mode, { tolerance: number; softness: number; defringe: boolean }> = {
  white: { tolerance: 4, softness: 8, defringe: true },
  solid: { tolerance: 8, softness: 10, defringe: true },
  chroma: { tolerance: 8, softness: 8, defringe: false },
  ink: { tolerance: 175, softness: 50, defringe: true },
}

function pickAt(pixels: Pixels, x: number, y: number): Rgb {
  const px = Math.max(0, Math.min(pixels.width - 1, Math.floor(x)))
  const py = Math.max(0, Math.min(pixels.height - 1, Math.floor(y)))
  const i = (py * pixels.width + px) * 4
  return { r: pixels.data[i], g: pixels.data[i + 1], b: pixels.data[i + 2] }
}

export default function ColorKeyTool() {
  const [source, setSource] = useState<Source | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [mode, setModeState] = useState<Mode>('white')
  const [key, setKey] = useState<Rgb>({ r: 255, g: 255, b: 255 })
  const [screen, setScreen] = useState<Screen>('green')
  const [tolerance, setTolerance] = useState(MODE_DEFAULTS.white.tolerance)
  const [softness, setSoftness] = useState(MODE_DEFAULTS.white.softness)
  const [erode, setErode] = useState(0)
  const [feather, setFeather] = useState(0)
  const [defringe, setDefringe] = useState(true)
  const [spill, setSpill] = useState(60)
  const [inkColor, setInkColor] = useState<InkColor>('keep')
  const [inkCustom, setInkCustom] = useState('#7a1f1f')
  const [autoCrop, setAutoCrop] = useState(false)
  const [cropPad, setCropPad] = useState(12)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [showOriginal, setShowOriginal] = useState(false)
  const [cleared, setCleared] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [output, setOutput] = useState<File | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const take = (next: File | undefined) => {
    if (!next) return
    if (!next.type.startsWith('image/') && !/\.(heic|heif|avif)$/i.test(next.name)) {
      setError('That file is not an image.')
      return
    }
    setFile(next)
  }

  useHandoff((payload) => take(payload.files?.find((f) => f.type.startsWith('image/'))))
  usePasteFiles((files) => take(files[0]))

  useEffect(() => {
    if (!file) return
    let live = true
    setError(null)
    setOutput(null)
    decodeToCanvas(file, PREVIEW_MAX)
      .then((decoded) => {
        if (!live) return
        const pixels = canvasPixels(decoded.canvas)
        setSource({
          pixels,
          scale: decoded.width / decoded.fullWidth,
          capped: decoded.capped,
          fullWidth: decoded.fullWidth,
          fullHeight: decoded.fullHeight,
          name: file.name,
        })
        setKey(borderColor(pixels))
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : 'Could not read this image.')
      })
    return () => {
      live = false
    }
  }, [file])

  const setMode = (next: Mode) => {
    setModeState(next)
    const d = MODE_DEFAULTS[next]
    setTolerance(d.tolerance)
    setSoftness(d.softness)
    setDefringe(d.defringe)
    setAutoCrop(next === 'ink')
    if (source && next === 'white') setKey(borderColor(source.pixels))
    if (source && next === 'chroma') {
      // Use the border when it looks like a screen; otherwise start from the preset.
      const border = borderColor(source.pixels)
      setKey(deltaE(border, screenColor(screen)) < 30 ? border : screenColor(screen))
    }
  }

  const options: KeyOptions = useMemo(
    () => ({
      mode,
      key,
      screen,
      tolerance,
      softness,
      erode,
      feather,
      defringe,
      spill,
      inkColor,
      inkCustom: parseHex(inkCustom) ?? { r: 0, g: 0, b: 0 },
    }),
    [mode, key, screen, tolerance, softness, erode, feather, defringe, spill, inkColor, inkCustom],
  )

  // Key the preview a beat after the last change.
  useEffect(() => {
    if (!source) return
    const timer = window.setTimeout(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      try {
        if (showOriginal) {
          pixelsToCanvas(source.pixels, canvas)
          return
        }
        let keyed = applyKey(source.pixels, options, source.scale)
        setCleared(clearedShare(keyed))
        if (autoCrop) {
          const box = alphaBounds(keyed)
          if (box)
            keyed = cropPixels(keyed, padRect(box, Math.round(cropPad * source.scale), keyed.width, keyed.height))
        }
        pixelsToCanvas(keyed, canvas)
        setOutput(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not key this image.')
      }
    }, 70)
    return () => window.clearTimeout(timer)
  }, [source, options, autoCrop, cropPad, showOriginal])

  const pick = (event: MouseEvent<HTMLCanvasElement>) => {
    if (!source || autoCrop || (mode !== 'solid' && mode !== 'chroma')) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * source.pixels.width
    const y = ((event.clientY - rect.top) / rect.height) * source.pixels.height
    setKey(pickAt(source.pixels, x, y))
  }

  const pickWithEyedropper = async () => {
    type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }
    const Ctor = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper
    if (!Ctor) return
    try {
      const result = await new Ctor().open()
      const rgb = parseHex(result.sRGBHex)
      if (rgb) setKey(rgb)
    } catch {
      /* The user pressed Escape. */
    }
  }
  const hasEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window

  const exportPng = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const decoded = await decodeToCanvas(file)
      await nextFrame()
      let keyed = applyKey(canvasPixels(decoded.canvas), options, 1)
      if (autoCrop) {
        const box = alphaBounds(keyed)
        if (!box) throw new Error('Nothing is left after keying. Lower the tolerance.')
        keyed = cropPixels(keyed, padRect(box, cropPad, keyed.width, keyed.height))
      }
      await nextFrame()
      const blob = await pixelsToBlob(keyed, 'image/png')
      const out = new File([blob], keyedName(file.name), { type: 'image/png' })
      setOutput(out)
      triggerDownload(out, out.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export the PNG.')
    } finally {
      setBusy(false)
    }
  }

  const colorMode = mode !== 'ink'
  const canPick = mode === 'solid' || mode === 'chroma'
  const zoomWidth = source && zoom !== 'fit' ? source.pixels.width * Number(zoom) : undefined

  return (
    <ToolLayout title="Color key" lede="Remove a white or solid background, a green screen, or lift a signature.">
      <p className="hint">
        Works on flat colours: white or plain backgrounds, a green or blue screen, a scanned signature. For photos with
        busy backgrounds, use <Link to="/cutout">Background cutout</Link>.
      </p>
      {!source ? (
        <DropZone
          accept="image/*"
          label="Drop a logo, product shot, screen capture, or signature scan."
          hint="Keyed in this tab and saved as a transparent PNG."
          onFiles={(files) => take(files[0])}
        />
      ) : (
        <div className="split">
          <section className="panel">
            <div className="toolbar">
              <div className="toolbar-group">
                <strong>{source.name}</strong>
                <span className="muted">
                  · {source.fullWidth} × {source.fullHeight}px
                </span>
              </div>
              <div className="toolbar-group">
                <Segmented
                  label="Zoom"
                  hideLabel
                  value={zoom}
                  onChange={setZoom}
                  options={[
                    { value: 'fit', label: 'Fit' },
                    { value: '2', label: '2×' },
                    { value: '4', label: '4×' },
                  ]}
                />
              </div>
            </div>
            <div className="preview-frame ck-stage" data-zoom={zoom}>
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={showOriginal ? 'Original image' : 'Keyed result on a checkerboard'}
                className={canPick && !autoCrop ? 'ck-pickable' : undefined}
                style={zoomWidth ? { width: zoomWidth, maxWidth: 'none' } : undefined}
                onClick={pick}
              />
            </div>
            <div className="row ck-meta">
              <label className="row">
                <input type="checkbox" checked={showOriginal} onChange={(e) => setShowOriginal(e.target.checked)} />
                Show original
              </label>
              {!showOriginal ? <span className="muted">{Math.round(cleared * 100)}% made transparent</span> : null}
            </div>
            {canPick ? (
              <p className="hint">
                {autoCrop
                  ? 'Turn off auto-crop to click the preview and pick a colour.'
                  : 'Click the preview to pick the colour to remove.'}
              </p>
            ) : null}
            {source.capped ? <p className="hint">{CAPPED_HINT}</p> : null}
            <div className="ck-more">
              <DropZone
                compact
                accept="image/*"
                label="Use another image"
                buttonLabel="Choose"
                onFiles={(f) => take(f[0])}
              />
            </div>
          </section>

          <aside className="panel">
            <label className="field">
              <span>Remove</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
                <option value="white">White background</option>
                <option value="solid">Solid colour</option>
                <option value="chroma">Green or blue screen</option>
                <option value="ink">Signature or ink on paper</option>
              </select>
            </label>

            {colorMode ? (
              <div className="ck-key">
                <span className="ck-swatch" style={{ background: rgbToHex(key) }} aria-hidden="true" />
                <div>
                  <strong>{rgbToHex(key)}</strong>
                  <p className="hint">
                    {mode === 'white'
                      ? 'Taken from the border of the image.'
                      : mode === 'chroma'
                        ? 'Taken from the border. Click the screen in the preview to repick.'
                        : 'Click the preview, or set it here.'}
                  </p>
                </div>
              </div>
            ) : null}
            {mode === 'solid' ? (
              <div className="row ck-key-row">
                <label className="field">
                  <span>Key colour</span>
                  <input type="color" value={rgbToHex(key)} onChange={(e) => setKey(parseHex(e.target.value) ?? key)} />
                </label>
                {hasEyeDropper ? (
                  <button type="button" className="btn btn-sm" onClick={() => void pickWithEyedropper()}>
                    <Pipette size={15} aria-hidden="true" />
                    Eyedropper
                  </button>
                ) : null}
              </div>
            ) : null}
            {mode === 'chroma' ? (
              <>
                <Segmented
                  label="Screen"
                  value={screen}
                  onChange={(next) => {
                    setScreen(next)
                    setKey(screenColor(next))
                  }}
                  block
                  options={[
                    { value: 'green', label: 'Green' },
                    { value: 'blue', label: 'Blue' },
                  ]}
                />
                <NumberSlider
                  label="Spill suppression"
                  value={spill}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={setSpill}
                />
              </>
            ) : null}

            {colorMode ? (
              <>
                <NumberSlider label="Tolerance" value={tolerance} min={0} max={60} step={0.5} onChange={setTolerance} />
                <NumberSlider label="Softness" value={softness} min={0} max={40} step={0.5} onChange={setSoftness} />
              </>
            ) : (
              <>
                <NumberSlider label="Ink threshold" value={tolerance} min={20} max={250} onChange={setTolerance} />
                <NumberSlider label="Edge softness" value={softness} min={1} max={120} onChange={setSoftness} />
                <Segmented
                  label="Ink colour"
                  value={inkColor}
                  onChange={setInkColor}
                  block
                  options={[
                    { value: 'keep', label: 'Keep' },
                    { value: 'black', label: 'Black' },
                    { value: 'blue', label: 'Blue' },
                    { value: 'custom', label: 'Custom' },
                  ]}
                />
                {inkColor === 'custom' ? (
                  <label className="field">
                    <span>Custom ink</span>
                    <input type="color" value={inkCustom} onChange={(e) => setInkCustom(e.target.value)} />
                  </label>
                ) : null}
              </>
            )}

            <NumberSlider label="Erode edge" value={erode} min={0} max={3} suffix="px" onChange={setErode} />
            <NumberSlider label="Feather" value={feather} min={0} max={4} suffix="px" onChange={setFeather} />
            <label className="row ck-check">
              <input type="checkbox" checked={defringe} onChange={(e) => setDefringe(e.target.checked)} />
              Defringe (remove the key colour from soft edges)
            </label>
            <label className="row ck-check">
              <input type="checkbox" checked={autoCrop} onChange={(e) => setAutoCrop(e.target.checked)} />
              Auto-crop to what is left
            </label>
            {autoCrop ? (
              <NumberSlider label="Crop padding" value={cropPad} min={0} max={80} suffix="px" onChange={setCropPad} />
            ) : null}

            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busy}
              onClick={() => void exportPng()}
            >
              <Download size={16} aria-hidden="true" />
              {busy ? 'Keying full size…' : 'Download transparent PNG'}
            </button>
            {error ? (
              <p className="status-bad" role="alert">
                {error}
              </p>
            ) : null}
            {output ? (
              <p className="hint">
                {output.name} · {formatBytes(output.size)}
              </p>
            ) : null}
            <SendTo from="colorkey" files={output ? [output] : file ? [file] : []} />
          </aside>
        </div>
      )}
      {!source && error ? (
        <p className="status-bad" role="alert">
          {error}
        </p>
      ) : null}
    </ToolLayout>
  )
}
