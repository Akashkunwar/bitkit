import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, FileArchive } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { LabelSheet } from '../../components/LabelSheet'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { CopyImageButton } from '../../components/CopyImageButton'
import { openCapture } from '../../lib/capture'
import { triggerDownload } from '../../lib/download'
import { isColour, useToolSettings, type SettingRules } from '../../lib/prefs'
import { useCopied } from '../../lib/useCopied'
import { zipStore } from '../../lib/zip'
import { BarcodeError, SYMBOLOGIES, barcodeSvg, encodeBarcode, type Encoded, type Symbology } from '../../lib/barcode'
import { fileKind, handoffText } from '../../lib/handoff'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { useI18n } from '../../lib/i18n'
import { useDraft } from '../../lib/drafts'

const DEFAULTS = {
  symbology: 'code128' as Symbology,
  value: 'BITKIT-2026-0042',
  moduleWidth: 2,
  height: 80,
  showText: true,
  foreground: '#000000',
  background: '#ffffff',
  batch: false,
}

const RULES: SettingRules<typeof DEFAULTS> = {
  symbology: SYMBOLOGIES.map((entry) => entry.id),
  moduleWidth: { min: 1, max: 5 },
  height: { min: 30, max: 200 },
  foreground: isColour,
  background: isColour,
}

function svgToPng(svg: string, scale = 2): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.width * scale
      canvas.height = image.height * scale
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('Canvas is unavailable.'))
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encode failed.'))), 'image/png')
    }
    image.onerror = () => reject(new Error('Could not draw the barcode.'))
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

type Settings = typeof DEFAULTS
type Problem = { en: string; hi: string }

const problemOf = (err: unknown): Problem =>
  err instanceof BarcodeError
    ? { en: err.message, hi: err.hi }
    : { en: 'No barcode can be made from that.', hi: 'इससे बारकोड नहीं बन सकता।' }

function renderSvg(encoded: Encoded, settings: Settings): string {
  // EAN/UPC scanners need about 11 blank modules either side; 10 suits the rest.
  const quietZone = settings.symbology === 'code128' || settings.symbology === 'code39' ? 10 : 11
  return barcodeSvg(encoded, {
    moduleWidth: settings.moduleWidth,
    height: settings.height,
    quietZone,
    showText: settings.showText,
    foreground: settings.foreground,
    background: settings.background,
  })
}

const MOST_AT_ONCE = 500

const CANNOT_SAVE: Problem = {
  en: 'The picture could not be made. Try narrower bars or a shorter value.',
  hi: 'तस्वीर नहीं बन सकी। पतली पट्टियाँ या छोटा मान आज़माएँ।',
}

function fileSafe(value: string): string {
  return (
    value
      .replace(/[^\w.-]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'barcode'
  )
}

export default function BarcodeTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings('barcode', DEFAULTS, RULES)
  const [panel, setPanel] = useQueryMode<'make' | 'scan'>(['make', 'scan'], 'make')
  const [batchText, setBatchText] = useState('SKU-0001\nSKU-0002\nSKU-0003')
  useDraft('barcode', batchText, setBatchText)
  const [busy, setBusy] = useState(false)
  const [exportError, setExportError] = useState<Problem | null>(null)
  /** A picture sent here from another tool, to be read. */
  const [picture, setPicture] = useState<File | null>(null)
  const [outputs, setOutputs] = useState<File[]>([])
  const { copied, copy } = useCopied(1400)
  useHandoff((payload) => {
    const image = payload.files?.find((file) => fileKind(file) === 'image')
    if (image) {
      setPicture(image)
      setPanel('scan')
      return
    }
    void handoffText(payload).then((sent) => {
      const lines = sent?.split(/\r?\n/).filter((line) => line.trim()) ?? []
      if (!lines.length) return
      setPanel('make')
      if (lines.length > 1) setBatchText(lines.join('\n'))
      update(lines.length > 1 ? { batch: true } : { batch: false, value: lines[0].trim() })
    })
  })
  const info = SYMBOLOGIES.find((s) => s.id === settings.symbology) ?? SYMBOLOGIES[0]
  const single = useMemo(() => {
    try {
      const encoded = encodeBarcode(settings.symbology, settings.value)
      return { svg: renderSvg(encoded, settings), text: encoded.text, error: null }
    } catch (err) {
      return { svg: null, text: '', error: problemOf(err) }
    }
  }, [settings])

  const lines = useMemo(
    () =>
      batchText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    [batchText],
  )
  const batch = useMemo(() => {
    if (!settings.batch) return []
    return lines.slice(0, MOST_AT_ONCE).map((line) => {
      try {
        const encoded = encodeBarcode(settings.symbology, line)
        return { line, svg: renderSvg(encoded, settings), text: encoded.text, error: null as Problem | null }
      } catch (err) {
        return { line, svg: null, text: '', error: problemOf(err) }
      }
    })
  }, [settings, lines])

  const downloadSingle = async (kind: 'svg' | 'png') => {
    if (!single.svg) return
    const name = `${fileSafe(single.text)}.${kind}`
    setExportError(null)
    try {
      const blob = kind === 'svg' ? new Blob([single.svg], { type: 'image/svg+xml' }) : await svgToPng(single.svg)
      const file = new File([blob], name, { type: blob.type })
      setOutputs([file])
      triggerDownload(file, name)
    } catch {
      setExportError(CANNOT_SAVE)
    }
  }

  const downloadBatch = async () => {
    const valid = batch.filter((row) => row.svg)
    if (!valid.length) return
    setBusy(true)
    setExportError(null)
    try {
      const files: File[] = []
      for (const row of valid) {
        const blob = await svgToPng(row.svg!)
        files.push(new File([blob], `${fileSafe(row.text)}.png`, { type: 'image/png' }))
      }
      const entries = await Promise.all(
        files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })),
      )
      const zip = zipStore(entries)
      triggerDownload(new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }), 'barcodes.zip')
      setOutputs(files)
    } catch {
      setExportError(CANNOT_SAVE)
    } finally {
      setBusy(false)
    }
  }

  const invalid = batch.filter((row) => row.error).length

  return (
    <ToolLayout
      title="Barcode generator"
      lede={L(
        'Code 128, EAN, UPC and Code 39. Make one, or read a code from a picture or the camera.',
        'Code 128, EAN, UPC और Code 39 बनाएँ, या तस्वीर या कैमरे से पढ़ें।',
      )}
    >
      <Segmented
        label={L('What do you want to do?', 'आप क्या करना चाहते हैं?')}
        value={panel}
        options={[
          { value: 'make', label: L('Make', 'बनाएँ') },
          { value: 'scan', label: L('Scan', 'स्कैन करें') },
        ]}
        onChange={setPanel}
      />
      {panel === 'scan' ? (
        <BarcodeScan sent={picture} />
      ) : (
        <div className="split">
          <section className="panel">
            <Segmented
              block
              label={L('Type', 'प्रकार')}
              value={settings.symbology}
              onChange={(symbology) => {
                const next = SYMBOLOGIES.find((s) => s.id === symbology)!
                update({ symbology, value: next.example })
              }}
              options={SYMBOLOGIES.map((s) => ({ value: s.id, label: s.label, title: s.hint[language] }))}
            />
            <p className="hint" style={{ marginTop: '-0.5rem' }}>
              {info.hint[language]}
            </p>

            <label className="switch" style={{ margin: '0.5rem 0 1rem' }}>
              <input type="checkbox" checked={settings.batch} onChange={(e) => update({ batch: e.target.checked })} />
              {L('Make many at once, one value per line', 'एक साथ कई बनाएँ, हर लाइन पर एक')}
            </label>

            {settings.batch ? (
              <>
                <label className="field">
                  <span>{L('Values', 'मान')}</span>
                  <textarea
                    className="code-area"
                    rows={8}
                    value={batchText}
                    onChange={(e) => setBatchText(e.target.value)}
                  />
                </label>
                <p className="hint" role="status">
                  {L(`${batch.length} ${batch.length === 1 ? 'barcode' : 'barcodes'}`, `${batch.length} बारकोड`)}
                  {invalid
                    ? L(`, ${invalid} with a problem, shown below`, `, ${invalid} में दिक़्क़त, नीचे देखें`)
                    : ''}
                </p>
                <ul className="barcode-batch">
                  {batch.slice(0, 60).map((row, i) => (
                    <li key={`${row.line}-${i}`}>
                      {row.svg ? (
                        <div className="barcode-mini" dangerouslySetInnerHTML={{ __html: row.svg }} />
                      ) : (
                        <p className="status-bad">
                          {row.line}: {row.error?.[language]}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
                {lines.length > MOST_AT_ONCE ? (
                  <ErrorText>
                    {L(
                      `Only the first ${MOST_AT_ONCE} of ${lines.length} lines are used. Make the rest in a second go.`,
                      `${lines.length} में से सिर्फ़ पहली ${MOST_AT_ONCE} लाइनें ली गई हैं। बाकी दूसरी बार में बनाएँ।`,
                    )}
                  </ErrorText>
                ) : null}
                {batch.length > 60 ? (
                  <p className="hint">
                    {L('These are the first 60. The ZIP has them all.', 'ये पहले 60 हैं। ZIP में सब होंगे।')}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <label className="field">
                  <span>{L('Value', 'मान')}</span>
                  <input
                    value={settings.value}
                    onChange={(e) => update({ value: e.target.value })}
                    placeholder={info.example}
                    aria-invalid={!!single.error}
                    spellCheck={false}
                  />
                </label>
                {single.error ? <ErrorText>{single.error[language]}</ErrorText> : null}
                <div className="barcode-stage">
                  {single.svg ? (
                    <div
                      className="barcode-preview"
                      role="img"
                      aria-label={L(
                        `${info.label} barcode for ${single.text}`,
                        `${single.text} का ${info.label} बारकोड`,
                      )}
                      dangerouslySetInnerHTML={{ __html: single.svg }}
                    />
                  ) : (
                    <p className="muted">
                      {L('Correct the value to see the barcode.', 'बारकोड देखने के लिए मान ठीक करें।')}
                    </p>
                  )}
                </div>
              </>
            )}
          </section>

          <aside className="panel">
            <label className="field">
              <span>{L(`Bar width: ${settings.moduleWidth} px`, `पट्टी की चौड़ाई: ${settings.moduleWidth} px`)}</span>
              <input
                type="range"
                min={1}
                max={5}
                value={settings.moduleWidth}
                onChange={(e) => update({ moduleWidth: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>{L(`Height: ${settings.height} px`, `ऊँचाई: ${settings.height} px`)}</span>
              <input
                type="range"
                min={30}
                max={200}
                step={5}
                value={settings.height}
                onChange={(e) => update({ height: Number(e.target.value) })}
              />
            </label>
            <div className="barcode-pair">
              <label className="field">
                <span>{L('Bars', 'पट्टियाँ')}</span>
                <input
                  type="color"
                  value={settings.foreground}
                  onChange={(e) => update({ foreground: e.target.value })}
                />
              </label>
              <label className="field">
                <span>{L('Background', 'पृष्ठभूमि')}</span>
                <input
                  type="color"
                  value={settings.background}
                  onChange={(e) => update({ background: e.target.value })}
                />
              </label>
            </div>
            <label className="switch" style={{ marginBottom: '1rem' }}>
              <input
                type="checkbox"
                checked={settings.showText}
                onChange={(e) => update({ showText: e.target.checked })}
              />
              {L('Print the value under the bars', 'पट्टियों के नीचे मान छापें')}
            </label>
            <p className="hint">
              {L(
                'Keep dark bars on a light background. Most scanners cannot read light bars on dark.',
                'हल्की पृष्ठभूमि पर गहरी पट्टियाँ रखें। ज़्यादातर स्कैनर गहरे पर हल्की पट्टियाँ नहीं पढ़ पाते।',
              )}
            </p>

            {settings.batch ? (
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block barcode-actions"
                disabled={busy || !batch.some((row) => row.svg)}
                onClick={() => void downloadBatch()}
              >
                {busy ? <span className="spinner" aria-hidden="true" /> : <FileArchive size={18} aria-hidden="true" />}
                {L(`Download ${batch.length - invalid} PNGs (ZIP)`, `${batch.length - invalid} PNG डाउनलोड करें (ZIP)`)}
              </button>
            ) : (
              <div className="stack barcode-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-block"
                  disabled={!single.svg}
                  onClick={() => void downloadSingle('png')}
                >
                  <Download size={18} aria-hidden="true" /> {L('Download PNG', 'PNG डाउनलोड करें')}
                </button>
                <CopyImageButton
                  className="btn btn-block"
                  image={single.svg ? () => svgToPng(single.svg ?? '') : null}
                />
                <div className="barcode-pair">
                  <button
                    type="button"
                    className="btn"
                    disabled={!single.svg}
                    onClick={() => void downloadSingle('svg')}
                  >
                    SVG
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={!single.svg}
                    onClick={() => single.svg && void copy(single.svg)}
                  >
                    {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                    {copied ? L('Copied', 'कॉपी हुआ') : L('Copy SVG', 'SVG कॉपी करें')}
                  </button>
                </div>
              </div>
            )}
            <StatusText busy={busy && L('Making the barcodes…', 'बारकोड बन रहे हैं…')}>
              {settings.batch && outputs.length
                ? L(
                    `Saved ${outputs.length} ${outputs.length === 1 ? 'barcode' : 'barcodes'} in one ZIP file.`,
                    `${outputs.length} बारकोड एक ZIP फ़ाइल में सहेजे गए।`,
                  )
                : null}
            </StatusText>
            {exportError ? <ErrorText>{exportError[language]}</ErrorText> : null}
            <LabelSheet
              sample={settings.value}
              renderPng={async (value) => {
                const encoded = encodeBarcode(settings.symbology, value)
                return svgToPng(renderSvg(encoded, settings))
              }}
            />
            <SendTo from="barcode" files={outputs} />
          </aside>
        </div>
      )}
    </ToolLayout>
  )
}

/** The barcode reader is larger than the rest of the tool, so it is fetched when the Scan tab opens. */
const loadReader = () => import('../../lib/barcodeScan')

const SCAN_PROBLEMS = {
  reader: {
    en: 'The barcode reader did not load. Check your connection and reload the page.',
    hi: 'बारकोड रीडर लोड नहीं हुआ। इंटरनेट देखें और पेज रीलोड करें।',
  },
  camera: { en: 'The camera was not allowed.', hi: 'कैमरे की अनुमति नहीं मिली।' },
  picture: { en: 'Could not read that image.', hi: 'यह तस्वीर नहीं खुली।' },
  none: { en: 'No barcode in that picture.', hi: 'इस तस्वीर में बारकोड नहीं मिला।' },
}

function BarcodeScan({ sent }: { sent: File | null }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [text, setText] = useState<string | null>(null)
  const { copied, copy } = useCopied()
  const [error, setError] = useState<keyof typeof SCAN_PROBLEMS | null>(null)
  const [cameraOn, setCameraOn] = useState(false)

  useEffect(() => {
    void loadReader().catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!cameraOn) return
    const run = new AbortController()
    let reader: Awaited<ReturnType<typeof loadReader>> | null = null
    // The camera must not stay on when nothing is being scanned.
    const giveUp = (problem: 'reader' | 'camera') => {
      if (run.signal.aborted) return
      setError(problem)
      setCameraOn(false)
    }
    setError(null)
    void loadReader()
      .then((loaded) => {
        reader = loaded
      })
      .catch(() => giveUp('reader'))
    const frame = { id: 0 }
    const tick = () => {
      const video = videoRef.current
      if (reader && video && video.videoWidth > 0) {
        const canvas = document.createElement('canvas')
        const width = Math.min(video.videoWidth, 800)
        const height = Math.round(video.videoHeight * (width / video.videoWidth))
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (ctx) {
          ctx.drawImage(video, 0, 0, width, height)
          const found = reader.decodeBarcodeRgba(ctx.getImageData(0, 0, width, height).data, width, height)
          if (found) setText(found)
        }
      }
      frame.id = window.requestAnimationFrame(tick)
    }
    void openCapture({ picture: 'camera', microphone: false, camera: { facingMode: 'environment' } }, run.signal)
      .then(({ tracks }) => {
        if (run.signal.aborted) return
        if (videoRef.current) videoRef.current.srcObject = new MediaStream(tracks)
        frame.id = window.requestAnimationFrame(tick)
      })
      .catch(() => giveUp('camera'))
    return () => {
      run.abort()
      window.cancelAnimationFrame(frame.id)
    }
  }, [cameraOn])

  useEffect(() => {
    if (sent) void readFile(sent)
  }, [sent])

  const readFile = async (file: File) => {
    setError(null)
    setText(null)
    const reader = await loadReader().catch(() => null)
    if (!reader) return setError('reader')
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('unreadable'))
        image.src = url
      })
      const width = Math.min(image.naturalWidth, 1200)
      const height = Math.round(image.naturalHeight * (width / image.naturalWidth))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('no canvas')
      ctx.drawImage(image, 0, 0, width, height)
      const found = reader.decodeBarcodeRgba(ctx.getImageData(0, 0, width, height).data, width, height)
      setText(found)
      if (!found) setError('none')
    } catch {
      setError('picture')
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  return (
    <div className="split">
      <section className="panel">
        <DropZone
          sample="barcode"
          accept="image/*"
          label={L('Drop a barcode photo.', 'बारकोड की तस्वीर डालें।')}
          onFiles={(files) => files[0] && void readFile(files[0])}
        />
        <video ref={videoRef} autoPlay playsInline muted className="paper-preview" hidden={!cameraOn} />
        <button type="button" className="btn btn-primary" onClick={() => setCameraOn((on) => !on)}>
          {cameraOn ? L('Stop camera', 'कैमरा बंद करें') : L('Open camera', 'कैमरा खोलें')}
        </button>
        {error ? <ErrorText>{SCAN_PROBLEMS[error][language]}</ErrorText> : null}
      </section>
      <aside className="panel">
        <p className="lede">{text ?? L('Nothing read yet.', 'अभी कुछ नहीं पढ़ा गया।')}</p>
        {text ? (
          <button type="button" className="btn btn-primary" onClick={() => void copy(text, 'scan')}>
            {copied === 'scan' ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
          </button>
        ) : null}
      </aside>
    </div>
  )
}
