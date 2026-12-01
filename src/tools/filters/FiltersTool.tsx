import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowDown, ArrowUp, Download, Plus, Trash2, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { SendTo } from '../../components/SendTo'
import { triggerDownload } from '../../lib/download'
import { formatBytes, mimeToExt } from '../../lib/format'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { CAPPED_HINT } from '../../lib/image/safeCanvas'
import {
  canvasPixels,
  decodeToCanvas,
  encodeCanvas,
  nextFrame,
  pixelsToCanvas,
  type OutMime,
  zipBlob,
  type Pixels,
} from '../../lib/imagePixels'
import {
  FILTERS,
  applyStack,
  applyStackSync,
  defaultParams,
  filterDef,
  filteredName,
  type FilterKind,
  type FilterParams,
  type FilterStep,
  type ParamSpec,
  type ParamValue,
} from '../../lib/photoFilters'

const PREVIEW_MAX = 1200
const GROUPS = ['Color', 'Tone', 'Effect'] as const

type Mode = 'single' | 'stack'
type Format = 'png' | 'jpeg' | 'webp'
type Preview = { pixels: Pixels; scale: number; capped: boolean; fullWidth: number; fullHeight: number }

const MIME: Record<Format, OutMime> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }

let stepCounter = 0
function makeStep(kind: FilterKind): FilterStep {
  stepCounter += 1
  return { id: `step-${stepCounter}`, kind, params: defaultParams(kind) }
}

function FilterPicker({
  value,
  onChange,
  label,
}: {
  value: FilterKind
  onChange: (kind: FilterKind) => void
  label: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as FilterKind)}>
        {GROUPS.map((group) => (
          <optgroup key={group} label={group}>
            {FILTERS.filter((f) => f.group === group).map((f) => (
              <option key={f.kind} value={f.kind}>
                {f.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

function ParamControl({
  spec,
  value,
  onChange,
}: {
  spec: ParamSpec
  value: ParamValue | undefined
  onChange: (value: ParamValue) => void
}) {
  if (spec.type === 'range') {
    return (
      <NumberSlider
        label={spec.label}
        value={typeof value === 'number' ? value : spec.default}
        min={spec.min}
        max={spec.max}
        step={spec.step ?? 1}
        suffix={spec.suffix}
        onChange={(next) => onChange(Math.max(spec.min, Math.min(spec.max, next)))}
      />
    )
  }
  if (spec.type === 'color') {
    return (
      <label className="field">
        <span>{spec.label}</span>
        <input
          type="color"
          value={typeof value === 'string' ? value : spec.default}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    )
  }
  return (
    <label className="row flt-toggle">
      <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
      {spec.label}
    </label>
  )
}

function StepParams({ step, onParams }: { step: FilterStep; onParams: (params: FilterParams) => void }) {
  const def = filterDef(step.kind)
  if (!def.params.length) return <p className="hint">This filter has no settings.</p>
  const colors = def.params.filter((p) => p.type === 'color')
  const rest = def.params.filter((p) => p.type !== 'color')
  return (
    <div className="flt-params">
      {colors.length ? (
        <div className="row flt-colors">
          {colors.map((spec) => (
            <ParamControl
              key={spec.key}
              spec={spec}
              value={step.params[spec.key]}
              onChange={(v) => onParams({ ...step.params, [spec.key]: v })}
            />
          ))}
        </div>
      ) : null}
      {rest.map((spec) => (
        <ParamControl
          key={spec.key}
          spec={spec}
          value={step.params[spec.key]}
          onChange={(v) => onParams({ ...step.params, [spec.key]: v })}
        />
      ))}
    </div>
  )
}

export default function FiltersTool() {
  const [files, setFiles] = useState<File[]>([])
  const [current, setCurrent] = useState(0)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [mode, setMode] = useState<Mode>('single')
  const [single, setSingle] = useState<FilterStep>(() => makeStep('duotone'))
  const [stack, setStack] = useState<FilterStep[]>(() => [makeStep('saturation'), makeStep('vignette')])
  const [addKind, setAddKind] = useState<FilterKind>('grain')
  const [openStep, setOpenStep] = useState<string | null>(null)
  const [comparing, setComparing] = useState(false)
  const [format, setFormat] = useState<Format>('jpeg')
  const [quality, setQuality] = useState(90)
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [output, setOutput] = useState<File | null>(null)
  const [rendering, setRendering] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const originalRef = useRef<HTMLCanvasElement | null>(null)
  const filteredRef = useRef<HTMLCanvasElement | null>(null)

  const steps = useMemo(() => (mode === 'single' ? [single] : stack), [mode, single, stack])
  const file = files[current] ?? null

  const addFiles = (incoming: File[]) => {
    const images = incoming.filter((f) => f.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(f.name))
    if (!images.length) {
      setError('Those files are not images.')
      return
    }
    setError(null)
    setFiles((list) => {
      if (!list.length) setCurrent(0)
      return [...list, ...images]
    })
  }

  useHandoff((payload) => {
    if (payload.files?.length) addFiles(payload.files)
  })
  usePasteFiles(addFiles)

  // Decode the selected file once into a preview-sized buffer.
  useEffect(() => {
    if (!file) {
      setPreview(null)
      return
    }
    let live = true
    setOutput(null)
    decodeToCanvas(file, PREVIEW_MAX)
      .then((decoded) => {
        if (!live) return
        originalRef.current = decoded.canvas
        setPreview({
          pixels: canvasPixels(decoded.canvas),
          scale: decoded.width / decoded.fullWidth,
          capped: decoded.capped,
          fullWidth: decoded.fullWidth,
          fullHeight: decoded.fullHeight,
        })
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : 'Could not read this image.')
      })
    return () => {
      live = false
    }
  }, [file])

  // Re-run the stack on the preview, a beat after the last change.
  useEffect(() => {
    if (!preview) return
    setRendering(true)
    const timer = window.setTimeout(() => {
      try {
        filteredRef.current = pixelsToCanvas(
          applyStackSync(preview.pixels, steps, preview.scale),
          filteredRef.current ?? undefined,
        )
        setError(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'That filter failed on this image.')
      }
      setRendering(false)
      setOutput(null)
    }, 90)
    return () => window.clearTimeout(timer)
  }, [preview, steps])

  // Paint whichever version is showing.
  useEffect(() => {
    const canvas = canvasRef.current
    const source = comparing ? originalRef.current : filteredRef.current
    if (!canvas || !source || (rendering && !comparing)) return
    canvas.width = source.width
    canvas.height = source.height
    const ctx = canvas.getContext('2d')
    ctx?.clearRect(0, 0, canvas.width, canvas.height)
    ctx?.drawImage(source, 0, 0)
  }, [comparing, rendering, preview])

  const updateStep = (id: string, patch: Partial<FilterStep>) => {
    if (mode === 'single') setSingle((s) => ({ ...s, ...patch }))
    else setStack((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }

  const moveStep = (index: number, delta: number) => {
    setStack((list) => {
      const to = index + delta
      if (to < 0 || to >= list.length) return list
      const next = [...list]
      const [item] = next.splice(index, 1)
      next.splice(to, 0, item)
      return next
    })
  }

  const renderFull = async (source: File, label: string): Promise<Blob> => {
    const decoded = await decodeToCanvas(source)
    await nextFrame()
    const result = await applyStack(canvasPixels(decoded.canvas), steps, 1, async (done, total) => {
      setBusy(`${label} · filter ${done} of ${total}`)
      await nextFrame()
    })
    return encodeCanvas(pixelsToCanvas(result), MIME[format], quality / 100)
  }

  const exportCurrent = async () => {
    if (!file) return
    setError(null)
    setProgress(0)
    setBusy('Rendering full size…')
    try {
      const blob = await renderFull(file, 'Full size')
      const out = new File([blob], filteredName(file.name, mimeToExt(blob.type)), { type: blob.type })
      setOutput(out)
      triggerDownload(out, out.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not render this image.')
    } finally {
      setBusy(null)
    }
  }

  const exportAll = async () => {
    if (!files.length) return
    setError(null)
    const entries: { name: string; data: Uint8Array }[] = []
    const used = new Set<string>()
    try {
      for (let i = 0; i < files.length; i += 1) {
        setProgress(i / files.length)
        const blob = await renderFull(files[i], `Image ${i + 1} of ${files.length}`)
        let name = filteredName(files[i].name, mimeToExt(blob.type))
        for (let n = 2; used.has(name); n += 1) name = name.replace(/(-\d+)?(\.\w+)$/, `-${n}$2`)
        used.add(name)
        entries.push({ name, data: new Uint8Array(await blob.arrayBuffer()) })
      }
      setProgress(1)
      triggerDownload(zipBlob(entries), 'filtered-images.zip')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not render every image.')
    } finally {
      setBusy(null)
    }
  }

  const compareKeys = (event: KeyboardEvent, down: boolean) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault()
    setComparing(down)
  }

  const removeFile = (index: number) => {
    setFiles((list) => list.filter((_, i) => i !== index))
    setCurrent((c) => (index < c ? c - 1 : index === c ? 0 : c))
  }

  return (
    <ToolLayout title="Photo filters" lede="Duotone, posterize, sketch, edges, emboss, hue, gamma, and ten more.">
      {!files.length ? (
        <DropZone
          multiple
          accept="image/*"
          label="Drop one or more photos, or paste."
          hint="Filters run in this tab. Add several photos to apply the same look to all of them."
          buttonLabel="Choose photos"
          onFiles={addFiles}
        />
      ) : (
        <div className="split">
          <section className="panel">
            <div className="toolbar">
              <div className="toolbar-group">
                <strong>{file?.name}</strong>
                {preview ? (
                  <span className="muted">
                    · {preview.fullWidth} × {preview.fullHeight}px
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onPointerDown={() => setComparing(true)}
                onPointerUp={() => setComparing(false)}
                onPointerLeave={() => setComparing(false)}
                onPointerCancel={() => setComparing(false)}
                onKeyDown={(e) => compareKeys(e, true)}
                onKeyUp={(e) => compareKeys(e, false)}
                onBlur={() => setComparing(false)}
                aria-pressed={comparing}
              >
                Hold to compare
              </button>
            </div>
            <div className="preview-frame flt-stage">
              {preview ? (
                <canvas ref={canvasRef} role="img" aria-label={comparing ? 'Original photo' : 'Filtered preview'} />
              ) : (
                <span className="spinner" aria-label="Loading image" />
              )}
              {comparing ? <span className="flt-badge">Original</span> : null}
            </div>
            <p className="hint">
              The preview is scaled to {PREVIEW_MAX}px on its long side. Downloads are full size.
              {preview?.capped ? ` ${CAPPED_HINT}` : ''}
            </p>

            {files.length > 1 ? (
              <>
                <h2 className="flt-sub">Photos ({files.length})</h2>
                <ul className="flt-files">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`} data-current={i === current}>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost flt-file-name"
                        aria-pressed={i === current}
                        onClick={() => setCurrent(i)}
                      >
                        {f.name}
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        aria-label={`Remove ${f.name}`}
                        onClick={() => removeFile(i)}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <div className="row flt-more">
              <DropZone compact multiple accept="image/*" label="Add photos" buttonLabel="Add" onFiles={addFiles} />
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  setFiles([])
                  setCurrent(0)
                  setOutput(null)
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                Clear
              </button>
            </div>
          </section>

          <aside className="panel">
            <Segmented
              label="Filters"
              value={mode}
              onChange={setMode}
              block
              options={[
                { value: 'single', label: 'One filter' },
                { value: 'stack', label: 'Stack' },
              ]}
            />
            {mode === 'single' ? (
              <>
                <FilterPicker label="Filter" value={single.kind} onChange={(kind) => setSingle(makeStep(kind))} />
                <StepParams step={single} onParams={(params) => updateStep(single.id, { params })} />
              </>
            ) : (
              <>
                <ol className="flt-stack" aria-label="Filter stack, applied top to bottom">
                  {stack.map((step, index) => {
                    const def = filterDef(step.kind)
                    const open = openStep === step.id
                    return (
                      <li key={step.id} className="flt-step">
                        <div className="flt-step-head">
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost flt-step-name"
                            aria-expanded={open}
                            onClick={() => setOpenStep(open ? null : step.id)}
                          >
                            {index + 1}. {def.label}
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            aria-label={`Move ${def.label} up`}
                            disabled={index === 0}
                            onClick={() => moveStep(index, -1)}
                          >
                            <ArrowUp size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            aria-label={`Move ${def.label} down`}
                            disabled={index === stack.length - 1}
                            onClick={() => moveStep(index, 1)}
                          >
                            <ArrowDown size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn-sm"
                            aria-label={`Remove ${def.label}`}
                            onClick={() => setStack((list) => list.filter((s) => s.id !== step.id))}
                          >
                            <X size={14} aria-hidden="true" />
                          </button>
                        </div>
                        {open ? (
                          <StepParams step={step} onParams={(params) => updateStep(step.id, { params })} />
                        ) : null}
                      </li>
                    )
                  })}
                </ol>
                {!stack.length ? <p className="hint">The stack is empty, so the photo is unchanged.</p> : null}
                <div className="flt-add">
                  <FilterPicker label="Add a filter" value={addKind} onChange={setAddKind} />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={stack.length >= 12}
                    onClick={() => {
                      const step = makeStep(addKind)
                      setStack((list) => [...list, step])
                      setOpenStep(step.id)
                    }}
                  >
                    <Plus size={15} aria-hidden="true" />
                    Add to stack
                  </button>
                </div>
              </>
            )}

            <div className="panel-section">
              <Segmented
                label="Save as"
                value={format}
                onChange={setFormat}
                block
                options={[
                  { value: 'jpeg', label: 'JPEG' },
                  { value: 'png', label: 'PNG' },
                  { value: 'webp', label: 'WebP' },
                ]}
              />
              {format !== 'png' ? (
                <NumberSlider label="Quality" value={quality} min={40} max={100} suffix="%" onChange={setQuality} />
              ) : null}
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={!file || !!busy}
                onClick={() => void exportCurrent()}
              >
                <Download size={16} aria-hidden="true" />
                Download this photo
              </button>
              {files.length > 1 ? (
                <button
                  type="button"
                  className="btn btn-block flt-zip"
                  disabled={!!busy}
                  onClick={() => void exportAll()}
                >
                  Download all {files.length} as ZIP
                </button>
              ) : null}
              {busy ? (
                <div className="flt-progress" role="status">
                  <span>{busy}</span>
                  {files.length > 1 ? (
                    <div className="progress">
                      <span style={{ width: `${Math.round(progress * 100)}%` }} />
                    </div>
                  ) : null}
                </div>
              ) : null}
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
              <SendTo from="filters" files={output ? [output] : file ? [file] : []} />
            </div>
          </aside>
        </div>
      )}
    </ToolLayout>
  )
}
