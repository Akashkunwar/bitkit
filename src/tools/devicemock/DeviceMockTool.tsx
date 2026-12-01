import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { FillControl } from '../../components/FillControl'
import { decodeImage } from '../../lib/image/compress'
import { copyBlob } from '../../lib/clipboard'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useToolSettings } from '../../lib/prefs'
import { canCopyImages, canvasToBlob, sourceSize, type Fill } from '../../lib/canvasPaint'
import { DEVICES, FINISHES, exportScale, isWindow, type DeviceId, type Finish } from '../../lib/deviceMock'
import { drawMockup, mockLayout, type MockOptions } from './drawDevice'

const DEFAULTS: MockOptions & { scale: number } = {
  device: 'phone',
  finish: 'black',
  landscape: false,
  theme: 'light',
  url: 'example.com',
  tabTitle: 'My page',
  windowTitle: '',
  fit: 'cover',
  posX: 0,
  posY: -100,
  zoom: 100,
  background: { kind: 'gradient', color: '#f3f4f6', stops: ['#6366f1', '#8b5cf6', '#d946ef'], angle: 135 },
  shadow: 0.5,
  padding: 80,
  tilt: 0,
  scale: 2,
}

type Loaded = { name: string; image: ImageBitmap | HTMLImageElement; width: number; height: number }

export default function DeviceMockTool() {
  const { settings, update } = useToolSettings('devicemock', DEFAULTS)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const spec = DEVICES.find((d) => d.id === settings.device) ?? DEVICES[0]
  const windowFrame = isWindow(settings.device)

  const take = async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith('image/'))
    if (!file) {
      setError('Drop an image. A screenshot works best.')
      return
    }
    try {
      const image = await decodeImage(file)
      const size = sourceSize(image)
      setLoaded({ name: file.name.replace(/\.[^.]+$/, '') || 'screenshot', image, ...size })
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that image.')
    }
  }

  useEffect(
    () => () => {
      if (loaded && 'close' in loaded.image) loaded.image.close()
    },
    [loaded],
  )

  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })
  usePasteFiles((files) => void take(files))

  const image = useMemo(
    () => (loaded ? { source: loaded.image as CanvasImageSource, width: loaded.width, height: loaded.height } : null),
    [loaded],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const layout = mockLayout(settings, image)
    const preview = Math.min(1, 1100 / Math.max(layout.width, layout.height))
    drawMockup(canvas, settings, image, preview)
  }, [settings, image])

  const render = async (): Promise<Blob | null> => {
    const canvas = document.createElement('canvas')
    const scale = exportScale(mockLayout(settings, image), settings.scale)
    drawMockup(canvas, settings, image, scale)
    return canvasToBlob(canvas, 'image/png')
  }

  const fileName = `${loaded?.name ?? 'mockup'}-${settings.device}@${settings.scale}x.png`

  const download = async () => {
    setBusy(true)
    try {
      const blob = await render()
      if (blob) await downloadNamed(blob, fileName)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not make the PNG.')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      const blob = await render()
      if (!blob) return
      await copyBlob(blob)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setError('This browser will not copy images. Download it instead.')
    }
  }

  const setFill = (background: Fill) => update({ background })

  return (
    <ToolLayout title="Device mockups" lede="A screenshot inside a phone, laptop, browser, or desktop window.">
      <div className="split">
        <section className="panel stack">
          {loaded ? (
            <div className="toolbar">
              <strong>
                {loaded.name}{' '}
                <span className="muted">
                  · {loaded.width} × {loaded.height}
                </span>
              </strong>
              <button type="button" className="btn btn-sm" onClick={() => setLoaded(null)}>
                <X size={15} aria-hidden="true" />
                Remove
              </button>
            </div>
          ) : (
            <DropZone
              compact
              accept="image/*"
              label="Drop a screenshot, or paste it"
              hint="It is drawn into the frame in this tab."
              buttonLabel="Choose image"
              onFiles={(files) => void take(files)}
            />
          )}
          {error ? <p className="status-bad">{error}</p> : null}
          <div className="preview-frame soc-stage">
            <canvas ref={canvasRef} role="img" aria-label={`${spec.label} mockup preview`} />
          </div>
          <p className="hint">Frames are drawn, not photos, and carry no brand names or logos.</p>
        </section>
        <aside className="panel stack">
          <h2>Frame</h2>
          <label className="field">
            <span>Device</span>
            <select value={settings.device} onChange={(e) => update({ device: e.target.value as DeviceId })}>
              <optgroup label="Devices">
                {DEVICES.filter((d) => d.group === 'Device').map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Windows">
                {DEVICES.filter((d) => d.group === 'Window').map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          {windowFrame ? (
            <Segmented
              label="Theme"
              value={settings.theme}
              onChange={(theme) => update({ theme })}
              block
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          ) : (
            <Segmented
              label="Finish"
              value={settings.finish}
              onChange={(finish) => update({ finish: finish as Finish })}
              block
              options={(Object.keys(FINISHES) as Finish[]).map((f) => ({ value: f, label: FINISHES[f].label }))}
            />
          )}
          {spec.rotates ? (
            <Segmented
              label="Orientation"
              value={settings.landscape ? 'landscape' : 'portrait'}
              onChange={(v) => update({ landscape: v === 'landscape' })}
              block
              options={[
                { value: 'portrait', label: 'Portrait' },
                { value: 'landscape', label: 'Landscape' },
              ]}
            />
          ) : null}
          {settings.device === 'browser' ? (
            <>
              <label className="field">
                <span>Address</span>
                <input
                  className="text-input"
                  value={settings.url}
                  onChange={(e) => update({ url: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>Tab title</span>
                <input
                  className="text-input"
                  value={settings.tabTitle}
                  onChange={(e) => update({ tabTitle: e.target.value })}
                />
              </label>
            </>
          ) : null}
          {settings.device === 'window-mac' || settings.device === 'window-win' ? (
            <label className="field">
              <span>Window title</span>
              <input
                className="text-input"
                value={settings.windowTitle}
                placeholder="Optional"
                onChange={(e) => update({ windowTitle: e.target.value })}
              />
            </label>
          ) : null}

          <h2>Screenshot</h2>
          {windowFrame ? (
            <p className="hint">Windows take the screenshot’s own shape, so it always fills.</p>
          ) : (
            <Segmented
              label="Fit"
              value={settings.fit}
              onChange={(fit) => update({ fit })}
              block
              options={[
                { value: 'cover', label: 'Fill screen' },
                { value: 'contain', label: 'Show all' },
              ]}
            />
          )}
          <label className="field">
            <span>Horizontal position · {settings.posX}</span>
            <input
              type="range"
              min={-100}
              max={100}
              value={settings.posX}
              onChange={(e) => update({ posX: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>Vertical position · {settings.posY}</span>
            <input
              type="range"
              min={-100}
              max={100}
              value={settings.posY}
              onChange={(e) => update({ posY: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>Zoom · {settings.zoom}%</span>
            <input
              type="range"
              min={100}
              max={300}
              step={5}
              value={settings.zoom}
              onChange={(e) => update({ zoom: Number(e.target.value) })}
            />
          </label>

          <h2>Output</h2>
          <FillControl label="Background" value={settings.background} onChange={setFill} />
          <label className="field">
            <span>Padding · {settings.padding}px</span>
            <input
              type="range"
              min={0}
              max={300}
              step={5}
              value={settings.padding}
              onChange={(e) => update({ padding: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>Shadow · {Math.round(settings.shadow * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.shadow}
              onChange={(e) => update({ shadow: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>Tilt · {settings.tilt}°</span>
            <input
              type="range"
              min={-12}
              max={12}
              step={1}
              value={settings.tilt}
              onChange={(e) => update({ tilt: Number(e.target.value) })}
            />
          </label>
          <Segmented
            label="Export size"
            value={String(settings.scale)}
            onChange={(scale) => update({ scale: Number(scale) })}
            block
            options={[
              { value: '1', label: '1×' },
              { value: '2', label: '2×' },
              { value: '3', label: '3×' },
            ]}
          />
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={!loaded || busy}
            onClick={() => void download()}
          >
            <Download size={16} aria-hidden="true" />
            {busy ? 'Drawing…' : 'Download PNG'}
          </button>
          {canCopyImages() ? (
            <button type="button" className="btn btn-block" disabled={!loaded} onClick={() => void copy()}>
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy image'}
            </button>
          ) : null}
          {!loaded ? <p className="hint">Add a screenshot to download.</p> : null}
        </aside>
      </div>
    </ToolLayout>
  )
}
