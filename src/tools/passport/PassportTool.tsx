import { useEffect, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { triggerDownload } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { decodeImage } from '../../lib/image/compress'
import { workingBitmap } from '../../lib/image/safeCanvas'
import { PASSPORT_PX, passportLayout, type SheetKind } from '../../lib/passport'
import { useI18n } from '../../lib/i18n'
import { useUnsavedWork } from '../../lib/unsaved'
import { usePreviewUrl } from '../../lib/image/usePreviewUrl'
import { CopyImageButton } from '../../components/CopyImageButton'

export default function PassportTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [file, setFile] = useState<File | null>(null)
  const { url } = usePreviewUrl(file)
  const [kind, setKind] = useState<SheetKind>('4x6')
  const [copies, setCopies] = useState(6)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sheet, setSheet] = useState<File | null>(null)
  useUnsavedWork(sheet)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const load = (next: File) => {
    setFile(next)
    setSheet(null)
    setError(null)
  }

  useHandoff((payload) => {
    const image = payload.files?.find((f) => f.type.startsWith('image/'))
    if (image) load(image)
  })

  usePasteFiles((files) => {
    if (files[0]) load(files[0])
  })

  const render = async (file: File, kind: SheetKind, copies: number) => {
    setBusy(true)
    setError(null)
    try {
      const layout = passportLayout(kind, copies)
      const source = await decodeImage(file)
      const sw = 'naturalWidth' in source && source.naturalWidth ? source.naturalWidth : source.width
      const sh = 'naturalHeight' in source && source.naturalHeight ? source.naturalHeight : source.height
      const work = workingBitmap(source as CanvasImageSource, sw, sh)
      const scale = Math.max(PASSPORT_PX / work.width, PASSPORT_PX / work.height)
      const tw = work.width * scale
      const th = work.height * scale
      const sx = (tw - PASSPORT_PX) / 2 / scale
      const sy = (th - PASSPORT_PX) / 2 / scale
      const canvas = canvasRef.current ?? document.createElement('canvas')
      canvas.width = layout.pageW
      canvas.height = layout.pageH
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas is unavailable.')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, layout.pageW, layout.pageH)
      for (const cell of layout.cells) {
        ctx.drawImage(work.source, sx, sy, PASSPORT_PX / scale, PASSPORT_PX / scale, cell.x, cell.y, cell.w, cell.h)
        ctx.strokeStyle = '#dddddd'
        ctx.strokeRect(cell.x + 0.5, cell.y + 0.5, cell.w - 1, cell.h - 1)
      }
      if ('close' in source) source.close()
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encode failed.'))), 'image/jpeg', 0.92)
      })
      const out = new File([blob], `passport-sheet-${kind}.jpg`, { type: 'image/jpeg' })
      setSheet(out)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the sheet.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (file) void render(file, kind, copies)
  }, [file, kind, copies])

  const layout = passportLayout(kind, copies)
  const maxCopies = kind === '4x6' ? 6 : 12

  return (
    <ToolLayout
      title="Passport photo sheet"
      lede="Cover-crop to 600 × 600, then tile onto a 4×6 or A4 print sheet. Check the destination country’s rules before you print."
    >
      <DropZone
        camera
        sample="portrait"
        onFiles={(files) => files[0] && load(files[0])}
        compact={Boolean(file)}
        label={file ? 'Use another photo' : undefined}
        hint={file ? undefined : 'Center the face. Cover crop matches the compress passport preset.'}
      />
      <div className="split">
        <section className="panel">
          {url ? (
            <div className="passport-source">
              <img src={url} alt="Cropped source" />
              <p className="hint">Each photo is cropped to this square from the centre.</p>
            </div>
          ) : (
            <p className="muted">Add a portrait photo. The print sheet shows here.</p>
          )}
          <canvas ref={canvasRef} className="paper-preview passport-sheet" hidden={!sheet} />
        </section>
        <aside className="panel">
          <Segmented
            label="Sheet"
            value={kind}
            options={[
              { value: '4x6', label: '4 × 6 in' },
              { value: 'a4', label: 'A4' },
            ]}
            onChange={(next) => {
              setKind(next)
              setCopies((c) => Math.min(c, next === '4x6' ? 6 : 12))
            }}
          />
          <label className="field">
            <span>
              Copies · {layout.cells.length} of {maxCopies}
            </span>
            <input
              type="range"
              min={1}
              max={maxCopies}
              value={copies}
              onChange={(e) => setCopies(Number(e.target.value))}
            />
          </label>
          {sheet || busy ? (
            <div className="row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => sheet && triggerDownload(sheet, sheet.name)}
              >
                {busy ? 'Building sheet…' : 'Download sheet'}{' '}
              </button>{' '}
              <CopyImageButton disabled={busy} image={sheet} />
            </div>
          ) : null}
          <StatusText busy={busy && L('Making the sheet…', 'शीट बन रही है…')}>
            {sheet ? L('The photo sheet is ready to save.', 'फ़ोटो शीट सहेजने के लिए तैयार है।') : null}
          </StatusText>
          {error ? <ErrorText>{error}</ErrorText> : null}
          <p className="hint">
            4×6 holds six 2-inch photos at 300 dpi. This is a print aid, not a guarantee of visa acceptance.
          </p>
          <SendTo from="passport" share={!!sheet} files={sheet ? [sheet] : file ? [file] : undefined} />
        </aside>
      </div>
    </ToolLayout>
  )
}
