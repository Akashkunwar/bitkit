import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../lib/i18n'
import { Download, Pipette } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { CopyImageButton } from '../../components/CopyImageButton'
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
import { useQueryMode } from '../../lib/useQueryMode'

const PREVIEW_MAX = 1200

type Source = { pixels: Pixels; scale: number; capped: boolean; fullWidth: number; fullHeight: number; name: string }
type Zoom = 'fit' | '2' | '4'

const MODE_IDS: Mode[] = ['white', 'solid', 'chroma', 'ink']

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
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [source, setSource] = useState<Source | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [mode, setModeState] = useQueryMode(MODE_IDS, 'white')
  const [key, setKey] = useState<Rgb>({ r: 255, g: 255, b: 255 })
  const [screen, setScreen] = useState<Screen>('green')
  // The address can open any of the four jobs, each with settings of its own.
  const [tolerance, setTolerance] = useState(MODE_DEFAULTS[mode].tolerance)
  const [softness, setSoftness] = useState(MODE_DEFAULTS[mode].softness)
  const [erode, setErode] = useState(0)
  const [feather, setFeather] = useState(0)
  const [defringe, setDefringe] = useState(MODE_DEFAULTS[mode].defringe)
  const [spill, setSpill] = useState(60)
  const [inkColor, setInkColor] = useState<InkColor>('keep')
  const [inkCustom, setInkCustom] = useState('#7a1f1f')
  const [autoCrop, setAutoCrop] = useState(mode === 'ink')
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
      setError(L('That file is not a picture.', 'यह फ़ाइल तस्वीर नहीं है।'))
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
        if (live) setError(err instanceof Error ? err.message : String(err))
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
        setError(err instanceof Error ? err.message : String(err))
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

  const keyFull = async (picture: File) => {
    const decoded = await decodeToCanvas(picture)
    await nextFrame()
    let keyed = applyKey(canvasPixels(decoded.canvas), options, 1)
    if (autoCrop) {
      const box = alphaBounds(keyed)
      if (!box)
        throw new Error(
          L('Nothing is left of the picture. Remove less of the colour.', 'तस्वीर में कुछ नहीं बचा। रंग कम हटाएँ।'),
        )
      keyed = cropPixels(keyed, padRect(box, cropPad, keyed.width, keyed.height))
    }
    await nextFrame()
    return pixelsToBlob(keyed, 'image/png')
  }

  const exportPng = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const blob = await keyFull(file)
      const out = new File([blob], keyedName(file.name), { type: 'image/png' })
      setOutput(out)
      triggerDownload(out, out.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Could not save the PNG.', 'PNG सेव नहीं हुई।'))
    } finally {
      setBusy(false)
    }
  }

  const colorMode = mode !== 'ink'
  const canPick = mode === 'solid' || mode === 'chroma'
  const zoomWidth = source && zoom !== 'fit' ? source.pixels.width * Number(zoom) : undefined

  return (
    <ToolLayout
      title="Remove white or green background"
      lede="Take out a white or plain colour, a green screen, or lift a signature off paper."
    >
      {!source ? (
        <DropZone
          sample={mode === 'chroma' ? 'green-screen' : mode === 'ink' ? 'receipt' : 'photo'}
          accept="image/*"
          label={L(
            'Drop a logo, product shot, screen capture, or signature scan.',
            'लोगो, प्रोडक्ट की फ़ोटो, स्क्रीनशॉट या हस्ताक्षर का स्कैन यहाँ छोड़ें।',
          )}
          hint={L('Saved as a transparent PNG.', 'पारदर्शी PNG में सेव होती है।')}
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
                  label={L('Zoom', 'ज़ूम')}
                  hideLabel
                  value={zoom}
                  onChange={setZoom}
                  options={[
                    { value: 'fit', label: L('Fit', 'पूरी') },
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
                aria-label={
                  showOriginal
                    ? L('The photo as it was', 'असली तस्वीर')
                    : L('The picture without its background', 'पृष्ठभूमि हटी हुई तस्वीर')
                }
                className={canPick && !autoCrop ? 'ck-pickable' : undefined}
                style={zoomWidth ? { width: zoomWidth, maxWidth: 'none' } : undefined}
                onClick={pick}
              />
            </div>
            <div className="row ck-meta">
              <label className="row">
                <input type="checkbox" checked={showOriginal} onChange={(e) => setShowOriginal(e.target.checked)} />
                {L('Show original', 'असली दिखाएँ')}
              </label>
              {!showOriginal ? (
                <span className="muted">
                  {Math.round(cleared * 100)}% {L('made transparent', 'पारदर्शी हुआ')}
                </span>
              ) : null}
            </div>
            {canPick ? (
              <p className="hint">
                {autoCrop
                  ? L(
                      'Turn off “Crop to what is left” to pick a colour.',
                      'रंग चुनने के लिए “बचे हिस्से तक क्रॉप करें” बंद करें।',
                    )
                  : L('Press the colour to remove in the picture.', 'तस्वीर में वह रंग दबाएँ जिसे हटाना है।')}
              </p>
            ) : null}
            {source.capped ? (
              <p className="hint">{L(CAPPED_HINT, 'यह तस्वीर इस ब्राउज़र की सीमा से बड़ी थी, इसलिए छोटी की गई है।')}</p>
            ) : null}
            <div className="ck-more">
              <DropZone
                compact
                accept="image/*"
                label={L('Use another image', 'दूसरी तस्वीर लें')}
                buttonLabel={L('Choose', 'चुनें')}
                onFiles={(f) => take(f[0])}
              />
            </div>
          </section>

          <aside className="panel">
            <label className="field">
              <span>{L('What to remove', 'क्या हटाना है')}</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
                <option value="white">{L('White background', 'सफ़ेद पृष्ठभूमि')}</option>
                <option value="solid">{L('One colour', 'एक रंग')}</option>
                <option value="chroma">{L('Green or blue screen', 'हरी या नीली स्क्रीन')}</option>
                <option value="ink">
                  {L('Paper, and keep the signature or ink', 'काग़ज़ (हस्ताक्षर या स्याही बचाएँ)')}
                </option>
              </select>
            </label>

            {colorMode ? (
              <div className="ck-key">
                <span className="ck-swatch" style={{ background: rgbToHex(key) }} aria-hidden="true" />
                <div>
                  <strong>{rgbToHex(key)}</strong>
                  <p className="hint">
                    {mode === 'white'
                      ? L('Taken from the edge of the picture.', 'तस्वीर के किनारे से लिया गया।')
                      : mode === 'chroma'
                        ? L(
                            'Taken from the edge. Press the screen in the picture to pick again.',
                            'किनारे से लिया गया। फिर चुनने के लिए तस्वीर में स्क्रीन दबाएँ।',
                          )
                        : L('Press the picture, or set it here.', 'तस्वीर में दबाएँ, या यहाँ चुनें।')}
                  </p>
                </div>
              </div>
            ) : null}
            {mode === 'solid' ? (
              <div className="row ck-key-row">
                <label className="field">
                  <span>{L('Colour to remove', 'हटाने का रंग')}</span>
                  <input type="color" value={rgbToHex(key)} onChange={(e) => setKey(parseHex(e.target.value) ?? key)} />
                </label>
                {hasEyeDropper ? (
                  <button type="button" className="btn btn-sm" onClick={() => void pickWithEyedropper()}>
                    <Pipette size={15} aria-hidden="true" />
                    {L('Pick from the screen', 'स्क्रीन से चुनें')}
                  </button>
                ) : null}
              </div>
            ) : null}
            {mode === 'chroma' ? (
              <>
                <Segmented
                  label={L('Screen', 'स्क्रीन')}
                  value={screen}
                  onChange={(next) => {
                    setScreen(next)
                    setKey(screenColor(next))
                  }}
                  block
                  options={[
                    { value: 'green', label: L('Green', 'हरी') },
                    { value: 'blue', label: L('Blue', 'नीली') },
                  ]}
                />
                <NumberSlider
                  label={L('Remove the green or blue glow', 'बचे हुए हरे या नीले रंग को घटाएँ')}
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
                <NumberSlider
                  label={L('How much to remove', 'कितने मिलते-जुलते रंग हटें')}
                  value={tolerance}
                  min={0}
                  max={60}
                  step={0.5}
                  onChange={setTolerance}
                />
                <NumberSlider
                  label={L('Soft edges', 'नरम किनारे')}
                  value={softness}
                  min={0}
                  max={40}
                  step={0.5}
                  onChange={setSoftness}
                />
              </>
            ) : (
              <>
                <NumberSlider
                  label={L('Keep fainter ink', 'हल्की स्याही भी रखें')}
                  value={tolerance}
                  min={20}
                  max={250}
                  onChange={setTolerance}
                />
                <NumberSlider
                  label={L('Soft edges', 'नरम किनारे')}
                  value={softness}
                  min={1}
                  max={120}
                  onChange={setSoftness}
                />
                <Segmented
                  label={L('Ink colour', 'स्याही का रंग')}
                  value={inkColor}
                  onChange={setInkColor}
                  block
                  options={[
                    { value: 'keep', label: L('Keep', 'जैसी है') },
                    { value: 'black', label: L('Black', 'काली') },
                    { value: 'blue', label: L('Blue', 'नीली') },
                    { value: 'custom', label: L('Custom', 'अपनी') },
                  ]}
                />
                {inkColor === 'custom' ? (
                  <label className="field">
                    <span>{L('Your ink colour', 'आपकी स्याही का रंग')}</span>
                    <input type="color" value={inkCustom} onChange={(e) => setInkCustom(e.target.value)} />
                  </label>
                ) : null}
              </>
            )}

            <NumberSlider
              label={L('Trim the edge', 'किनारा छाँटें')}
              value={erode}
              min={0}
              max={3}
              suffix="px"
              onChange={setErode}
            />
            <NumberSlider
              label={L('Blur the edge', 'किनारा धुँधला करें')}
              value={feather}
              min={0}
              max={4}
              suffix="px"
              onChange={setFeather}
            />
            <label className="row ck-check">
              <input type="checkbox" checked={defringe} onChange={(e) => setDefringe(e.target.checked)} />
              {L('Clean the old colour off soft edges', 'नरम किनारों से पुराना रंग साफ़ करें')}
            </label>
            <label className="row ck-check">
              <input type="checkbox" checked={autoCrop} onChange={(e) => setAutoCrop(e.target.checked)} />
              {L('Crop to what is left', 'बचे हिस्से तक क्रॉप करें')}
            </label>
            {autoCrop ? (
              <NumberSlider
                label={L('Space around it', 'चारों ओर की जगह')}
                value={cropPad}
                min={0}
                max={80}
                suffix="px"
                onChange={setCropPad}
              />
            ) : null}

            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busy}
              onClick={() => void exportPng()}
            >
              <Download size={16} aria-hidden="true" />
              {busy
                ? L('Making the full picture…', 'पूरी तस्वीर बन रही है…')
                : L('Download transparent PNG', 'पारदर्शी PNG डाउनलोड करें')}
            </button>
            <CopyImageButton className="btn btn-block" disabled={busy} image={file ? () => keyFull(file) : null} />
            {error ? <ErrorText>{error}</ErrorText> : null}
            {output ? (
              <p className="hint">
                {output.name} · {formatBytes(output.size)}
              </p>
            ) : null}
            <SendTo from="colorkey" share={!!output} files={output ? [output] : file ? [file] : []} />
          </aside>
        </div>
      )}
      {!source && error ? <ErrorText>{error}</ErrorText> : null}
      <p className="hint">
        {L(
          'Works on flat colours: white or plain backgrounds, a green or blue screen, a scanned signature. For photos with busy backgrounds, use ',
          'यह एक जैसे रंग पर काम करता है: सफ़ेद या सादी पृष्ठभूमि, हरी या नीली स्क्रीन, स्कैन किए हस्ताक्षर। भरी-भरी पृष्ठभूमि वाली फ़ोटो के लिए यह खोलें: ',
        )}
        <Link to="/cutout">{L('Remove background', 'पृष्ठभूमि हटाएँ')}</Link>
        {L('.', '')}
      </p>
    </ToolLayout>
  )
}
