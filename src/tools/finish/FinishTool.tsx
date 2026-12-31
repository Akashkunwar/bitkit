import { Download, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { downloadNamed } from '../../lib/download'
import { applyFilenamePattern, mimeToExt } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { decodeToCanvas, encodeCanvas, type OutMime } from '../../lib/imagePixels'
import { NO_EDIT, PHOTO_SIZES, photoLayout, renderPhoto, savedSize, type PhotoEdit } from '../../lib/photoEdit'
import { useUndo } from '../../lib/undo'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useQueryMode } from '../../lib/useQueryMode'
import { CropStage } from './CropStage'
import { BorderPanel, ColourPanel, CropPanel, FilterPanel, TextPanel } from './Panels'
import './photoEditor.css'

/** Longest side of the picture on the screen. */
const PREVIEW = 1200
const PANELS = ['crop', 'colour', 'filters', 'text', 'border'] as const
type Panel = (typeof PANELS)[number]

type Photo = {
  file: File
  canvas: HTMLCanvasElement
  /** The same picture at preview size, so that every change shows quickly. */
  small: HTMLCanvasElement
  width: number
  height: number
  capped: boolean
}

async function openPhoto(file: File): Promise<Photo> {
  const { canvas, width, height, capped } = await decodeToCanvas(file)
  const small = document.createElement('canvas')
  const scale = Math.min(1, PREVIEW / Math.max(width, height))
  small.width = Math.max(1, Math.round(width * scale))
  small.height = Math.max(1, Math.round(height * scale))
  const ctx = small.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, small.width, small.height)
  return { file, canvas, small, width, height, capped }
}

export default function FinishTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [edit, setEdit] = useState<PhotoEdit>(NO_EDIT)
  const [shape, setShape] = useState<number | undefined>()
  const [mime, setMime] = useState<OutMime>('image/jpeg')
  const [panel, setPanel] = useQueryMode<Panel>(PANELS, 'crop')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [error, setError] = useState<string | null>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const latest = useRef(0)

  const changed = edit !== NO_EDIT
  useUnsavedWork(photo && changed ? edit : null)

  const change = (next: Partial<PhotoEdit>) => {
    setDone('')
    setEdit((now) => ({ ...now, ...next }))
    // JPEG cannot leave the corners around a circle empty.
    if (next.circle && mime === 'image/jpeg') setMime('image/png')
  }

  const load = async (file: File | undefined) => {
    if (!file) return
    const ticket = ++latest.current
    try {
      const next = await openPhoto(file)
      if (ticket !== latest.current) return
      setPhoto(next)
      setEdit(NO_EDIT)
      setShape(undefined)
      setMime(file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg')
      setDone('')
      setError(null)
    } catch (err) {
      if (ticket === latest.current)
        setError(err instanceof Error ? err.message : L('Could not open that photo.', 'यह फ़ोटो नहीं खुली।'))
    }
  }

  usePasteFiles((files) => void load(files[0]))
  useHandoff((payload) => void load(payload.files?.find((file) => file.type.startsWith('image/'))))

  const drawn: PhotoEdit = mime === 'image/jpeg' ? { ...edit, fill: edit.fill ?? '#ffffff' } : edit
  const cropping = panel === 'crop'
  useEffect(() => {
    if (!photo || cropping) return
    let stopped = false
    const timer = window.setTimeout(async () => {
      try {
        const result = await renderPhoto(photo.small, photo, drawn, PREVIEW, () => stopped)
        const canvas = preview.current
        if (!result || !canvas || stopped) return
        canvas.width = result.width
        canvas.height = result.height
        canvas.getContext('2d')?.drawImage(result, 0, 0)
      } catch (err) {
        if (!stopped) setError(err instanceof Error ? err.message : L('Could not draw the preview.', 'झलक नहीं बनी।'))
      }
    }, 30)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
    // `drawn` is made again on every render from these two.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, edit, mime, cropping])

  const render = async (type: OutMime): Promise<Blob | null> => {
    if (!photo) return null
    const result = await renderPhoto(photo.canvas, photo, type === mime ? drawn : edit)
    return result && encodeCanvas(result, type, 0.92)
  }

  const finished = async (): Promise<File | null> => {
    if (!photo) return null
    setBusy(true)
    setError(null)
    try {
      const blob = await render(mime)
      if (!blob) return null
      const name = applyFilenamePattern('{original}-edit', { original: photo.file.name, ext: mimeToExt(blob.type) })
      return new File([blob], name, { type: blob.type })
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Could not save that photo.', 'फ़ोटो सेव नहीं हुई।'))
      return null
    } finally {
      setBusy(false)
    }
  }

  const download = async () => {
    const file = await finished()
    if (file && (await downloadNamed(file, file.name)))
      setDone(L('Your edited photo is ready.', 'आपकी बदली हुई फ़ोटो तैयार है।'))
  }

  const startAgain = () => {
    const before = { edit, shape }
    setEdit(NO_EDIT)
    setShape(undefined)
    push({
      label: L('All changes removed', 'सारे बदलाव हटाए गए'),
      undo: () => {
        setEdit(before.edit)
        setShape(before.shape)
      },
    })
  }

  const names: Record<Panel, string> = {
    crop: L('Crop', 'क्रॉप'),
    colour: L('Colour', 'रंग'),
    filters: L('Filters', 'फ़िल्टर'),
    text: L('Text', 'टेक्स्ट'),
    border: L('Border and circle', 'बॉर्डर और गोल'),
  }
  const out = photo && savedSize(photoLayout(edit, photo).out)

  return (
    <ToolLayout
      title={L('Photo editor', 'फ़ोटो एडिटर')}
      lede={L(
        'Crop, turn, fix the colours, add a filter, text or a border, and save.',
        'क्रॉप करें, घुमाएँ, रंग सुधारें, फ़िल्टर, टेक्स्ट या बॉर्डर लगाएँ और सेव करें।',
      )}
    >
      <DropZone
        compact={!!photo}
        accept="image/*"
        label={
          photo
            ? L('Use another photo', 'दूसरी फ़ोटो लें')
            : L('Drop a photo, or paste one', 'फ़ोटो यहाँ छोड़ें या पेस्ट करें')
        }
        buttonLabel={L('Choose a photo', 'फ़ोटो चुनें')}
        onFiles={(files) => void load(files[0])}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {photo && out ? (
        <div className="split photo-editor">
          <section className="panel photo-view" aria-label={L('Photo', 'फ़ोटो')}>
            {cropping ? (
              <CropStage
                source={photo.small}
                full={photo}
                edit={edit}
                shape={shape}
                onCrop={(crop) => change({ crop })}
              />
            ) : (
              <canvas
                ref={preview}
                className="photo-result checker"
                role="img"
                aria-label={L('Your photo with the changes', 'बदलावों के साथ आपकी फ़ोटो')}
              />
            )}
            <p className="hint photo-size">
              {L('Saves at', 'सेव होगी')} {out.width} × {out.height} px
              {photo.capped
                ? L(
                    '. It was larger than this browser can hold, so it was made smaller.',
                    '। यह इस ब्राउज़र की सीमा से बड़ी थी, इसलिए छोटी की गई है।',
                  )
                : ''}
            </p>
          </section>
          <aside className="panel">
            <Segmented
              block
              hideLabel
              className="photo-tabs"
              label={L('What to change', 'क्या बदलना है')}
              value={panel}
              options={PANELS.map((value) => ({ value, label: names[value] }))}
              onChange={setPanel}
            />
            <div className="photo-panel" role="group" aria-label={names[panel]}>
              {panel === 'crop' ? (
                <CropPanel edit={edit} onEdit={change} full={photo} shape={shape} onShape={setShape} />
              ) : panel === 'colour' ? (
                <ColourPanel edit={edit} onEdit={change} />
              ) : panel === 'filters' ? (
                <FilterPanel edit={edit} onEdit={change} full={photo} source={photo.small} />
              ) : panel === 'text' ? (
                <TextPanel edit={edit} onEdit={change} />
              ) : (
                <BorderPanel edit={edit} onEdit={change} />
              )}
            </div>
            <button type="button" className="btn-ghost btn-block" disabled={!changed} onClick={startAgain}>
              <RotateCcw size={16} aria-hidden="true" />
              {L('Remove all changes', 'सारे बदलाव हटाएँ')}
            </button>
            <div className="photo-save">
              <label className="field">
                <span>{L('Size', 'आकार')}</span>
                <select value={edit.size} onChange={(event) => change({ size: event.target.value })}>
                  <option value="same">{L('Same as the photo', 'फ़ोटो जितना')}</option>
                  {PHOTO_SIZES.map((size) => (
                    <option key={size.id} value={size.id}>
                      {L(size.en, size.hi)} {size.width} × {size.height}
                    </option>
                  ))}
                </select>
              </label>
              <Segmented
                block
                label={L('Save as', 'किस रूप में सेव करें')}
                value={mime}
                options={[
                  { value: 'image/jpeg' as OutMime, label: 'JPEG' },
                  { value: 'image/png', label: 'PNG' },
                  { value: 'image/webp', label: 'WebP' },
                ]}
                onChange={setMime}
              />
              {mime === 'image/jpeg' ? null : (
                <label className="row photo-check">
                  <input
                    type="checkbox"
                    checked={!!edit.fill}
                    onChange={(event) => change({ fill: event.target.checked ? '#ffffff' : null })}
                  />
                  {L('Fill see-through parts', 'पारदर्शी हिस्से भरें')}
                </label>
              )}
              {drawn.fill ? (
                <label className="field">
                  <span>{L('Background colour', 'पृष्ठभूमि का रंग')}</span>
                  <input type="color" value={drawn.fill} onChange={(event) => change({ fill: event.target.value })} />
                </label>
              ) : null}
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={busy}
                onClick={() => void download()}
              >
                <Download size={16} aria-hidden="true" />
                {L('Download', 'डाउनलोड करें')}
              </button>
              <CopyImageButton className="btn btn-block" disabled={busy} image={() => render('image/png')} />
              <StatusText busy={busy && L('Making the full photo…', 'पूरी फ़ोटो बन रही है…')}>{done}</StatusText>
            </div>
            <SendTo
              from="finish"
              files={[photo.file]}
              prepare={async () => finished().then((file) => file && [file])}
            />
          </aside>
        </div>
      ) : null}
      <p className="hint">
        {L(
          'Saving again removes most camera details such as the place, but it does not remove watermarks or the marks that AI tools hide in a picture.',
          'दोबारा सेव करने से जगह जैसी कैमरे की ज़्यादातर जानकारी हट जाती है, पर वॉटरमार्क या AI टूल के छिपे निशान नहीं हटते।',
        )}
      </p>
    </ToolLayout>
  )
}
