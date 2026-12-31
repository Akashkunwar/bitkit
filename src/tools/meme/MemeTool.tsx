import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { CopyImageButton } from '../../components/CopyImageButton'
import { triggerDownload } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { DEFAULT_MEME, MEME_STYLES, renderMeme, type MemeOptions, type MemeStyle } from '../../lib/meme'
import { CAPPED_HINT } from '../../lib/image/safeCanvas'
import { useDraft } from '../../lib/drafts'
import { useUnsavedWork } from '../../lib/unsaved'

export default function MemeTool() {
  const [file, setFile] = useState<File | null>(null)
  const [options, setOptions] = useState<MemeOptions>({
    ...DEFAULT_MEME,
    top: 'When the build passes',
    bottom: 'on the first try',
  })
  useDraft('meme', { top: options.top, bottom: options.bottom }, (saved) => setOptions((now) => ({ ...now, ...saved })))
  const [untouched] = useState(options)
  useUnsavedWork(file && options !== untouched ? options : null)
  const [url, setUrl] = useState<string | null>(null)
  const urlRef = useRef<string | null>(null)
  urlRef.current = url
  const [blob, setBlob] = useState<Blob | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [capped, setCapped] = useState(false)

  useHandoff((payload) => {
    const image = payload.files?.find((f) => f.type.startsWith('image/'))
    if (image) setFile(image)
  })

  // Re-render on any change; a meme is small enough that debouncing is not worth
  // the complexity, but the render is async so stale results are discarded.
  useEffect(() => {
    if (!file) return
    let live = true
    const id = window.setTimeout(() => {
      void renderMeme(file, options)
        .then((result) => {
          if (!live) return
          setBlob(result.blob)
          setCapped(result.capped)
          setUrl((old) => {
            if (old) URL.revokeObjectURL(old)
            return URL.createObjectURL(result.blob)
          })
          setError(null)
        })
        .catch((err: unknown) => {
          if (live) setError(err instanceof Error ? err.message : 'Could not render that.')
        })
    }, 120)
    return () => {
      live = false
      window.clearTimeout(id)
    }
  }, [file, options])

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [],
  )

  const set = <K extends keyof MemeOptions>(key: K, value: MemeOptions[K]) =>
    setOptions((current) => ({ ...current, [key]: value }))

  const style = MEME_STYLES.find((s) => s.value === options.style)

  return (
    <ToolLayout title="Meme generator" lede="Put top and bottom text over any picture.">
      <DropZone
        accept="image/*"
        compact={Boolean(file)}
        label={file ? 'Use another image' : 'Drop an image to caption.'}
        onFiles={(files) => {
          const image = files.find((f) => f.type.startsWith('image/'))
          if (image) setFile(image)
          else setError('That is not an image.')
        }}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {capped ? <p className="banner warn">{CAPPED_HINT}</p> : null}

      {file ? (
        <div className="split">
          <section className="panel">
            {url ? (
              <div className="preview-frame meme-preview">
                <img src={url} alt="Meme preview" />
              </div>
            ) : (
              <p className="muted">Drawing…</p>
            )}
          </section>
          <aside className="panel">
            <label className="field">
              <span>Top text</span>
              <textarea rows={2} value={options.top} onChange={(e) => set('top', e.target.value)} />
            </label>
            <label className="field">
              <span>Bottom text</span>
              <textarea rows={2} value={options.bottom} onChange={(e) => set('bottom', e.target.value)} />
            </label>
            <Segmented
              label="Style"
              value={options.style}
              options={MEME_STYLES.map((s) => ({ value: s.value, label: s.label }))}
              onChange={(value) => set('style', value as MemeStyle)}
            />
            {style ? <p className="hint meme-note">{style.note}</p> : null}
            <label className="field">
              <span>Text size · {Math.round(options.fontScale * 100)}%</span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={options.fontScale}
                onChange={(e) => set('fontScale', Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Outline · {Math.round(options.strokeScale * 100)}%</span>
              <input
                type="range"
                min={0}
                max={0.3}
                step={0.01}
                value={options.strokeScale}
                onChange={(e) => set('strokeScale', Number(e.target.value))}
              />
            </label>
            <div className="meme-colours">
              <label className="field">
                <span>Text colour</span>
                <input type="color" value={options.colour} onChange={(e) => set('colour', e.target.value)} />
              </label>
              <label className="field">
                <span>Outline colour</span>
                <input
                  type="color"
                  value={options.strokeColour}
                  onChange={(e) => set('strokeColour', e.target.value)}
                />
              </label>
            </div>
            <label className="row meme-check">
              <input type="checkbox" checked={options.uppercase} onChange={(e) => set('uppercase', e.target.checked)} />
              Uppercase
            </label>
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!blob}
              onClick={() => blob && triggerDownload(blob, 'meme.jpg')}
            >
              <Download size={16} aria-hidden="true" />
              Download JPG
            </button>
            <CopyImageButton className="btn btn-block" image={blob} />
            {blob ? <SendTo from="meme" files={[new File([blob], 'meme.jpg', { type: 'image/jpeg' })]} /> : null}
          </aside>
        </div>
      ) : null}
    </ToolLayout>
  )
}
