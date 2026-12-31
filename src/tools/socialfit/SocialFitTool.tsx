import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Download, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { SaveBar } from '../../components/SaveBar'
import { useI18n } from '../../lib/i18n'
import { SendMade } from '../../components/SendMade'
import { decodeImage } from '../../lib/image/compress'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { zipStore } from '../../lib/zip'
import { canvasToBlob, sourceSize } from '../../lib/canvasPaint'
import { SOCIAL_SIZES, sizeSlug, sizeWord } from '../../lib/socialSizes'
import { useQueryMode } from '../../lib/useQueryMode'
import { releaseImage, useReleaseImage } from '../../lib/image/useReleaseImage'
import { useRemoval } from '../../lib/useRemoval'
import { drawAvatar, drawFit, type AvatarOptions, type FitOptions, type Source } from './drawFit'
import { CopyImageButton } from '../../components/CopyImageButton'
import { canvasPicture } from '../../lib/copyImage'

type Loaded = { name: string; image: ImageBitmap | HTMLImageElement; width: number; height: number }

const PLATFORMS = [...new Set(SOCIAL_SIZES.map((s) => s.platform))]

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** A small drawing of the source with a draggable focal point. */
function FocusPicker({
  src,
  x,
  y,
  onChange,
  label,
}: {
  src: Source
  x: number
  y: number
  onChange: (x: number, y: number) => void
  label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dragging = useRef(false)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const scale = Math.min(1, 640 / Math.max(src.width, src.height))
    canvas.width = Math.max(1, Math.round(src.width * scale))
    canvas.height = Math.max(1, Math.round(src.height * scale))
    canvas.getContext('2d')?.drawImage(src.source, 0, 0, canvas.width, canvas.height)
  }, [src])
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100
    onChange(clamp((event.clientX - rect.left) / rect.width), clamp((event.clientY - rect.top) / rect.height))
  }
  return (
    <div
      className="soc-focus"
      onPointerDown={(e) => {
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        pick(e)
      }}
      onPointerMove={(e) => {
        if (dragging.current) pick(e)
      }}
      onPointerUp={() => {
        dragging.current = false
      }}
      onPointerCancel={() => {
        dragging.current = false
      }}
    >
      <canvas ref={ref} role="img" aria-label={label} />
      <span className="soc-focus-dot" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} aria-hidden="true" />
    </div>
  )
}

function OutputThumb({
  src,
  w,
  h,
  options,
  label,
}: {
  src: Source
  w: number
  h: number
  options: FitOptions
  label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    drawFit(canvas, src, w, h, options, Math.min(1, 260 / Math.max(w, h)))
  }, [src, w, h, options])
  return (
    <figure className="soc-thumb">
      <div className="soc-thumb-box">
        <canvas ref={ref} role="img" aria-label={label} />
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

export default function SocialFitTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [mode, setMode] = useQueryMode<'resize' | 'avatar'>(['resize', 'avatar'], 'resize')
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string[]>(['ig-post', 'ig-portrait', 'story'])
  const [fit, setFit] = useState<FitOptions>({
    mode: 'cover',
    focusX: 0.5,
    focusY: 0.5,
    zoom: 1,
    fill: 'blur',
    color: '#ffffff',
    blur: 0.6,
    margin: 0,
  })
  const [format, setFormat] = useState<'jpeg' | 'png'>('jpeg')
  const [avatar, setAvatar] = useState<AvatarOptions>({
    shape: 'circle',
    zoom: 1,
    focusX: 0.5,
    focusY: 0.4,
    ring: 0.04,
    ringGradient: true,
    ringColor: '#f59e0b',
    ringColor2: '#db2777',
    gap: 0.015,
    background: '#ffffff',
  })
  const [avatarSize, setAvatarSize] = useState(800)
  const [progress, setProgress] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const avatarRef = useRef<HTMLCanvasElement>(null)

  const take = async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name))
    if (!file) {
      setError(L('That is not a picture. Choose an image file.', 'यह तस्वीर नहीं है। कोई तस्वीर चुनें।'))
      return
    }
    try {
      const image = await decodeImage(file)
      setLoaded({ name: file.name.replace(/\.[^.]+$/, '') || 'photo', image, ...sourceSize(image) })
      setError(null)
      setProgress(null)
    } catch {
      setError(L('This picture could not be opened. Try a PNG or JPG.', 'यह तस्वीर नहीं खुल सकी। PNG या JPG आज़माएँ।'))
    }
  }
  useReleaseImage(loaded?.image ?? null)
  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })
  usePasteFiles((files) => void take(files))

  const src = useMemo<Source | null>(
    () => (loaded ? { source: loaded.image as CanvasImageSource, width: loaded.width, height: loaded.height } : null),
    [loaded],
  )
  const sizes = SOCIAL_SIZES.filter((s) => chosen.includes(s.id))
  const setF = (patch: Partial<FitOptions>) => setFit((f) => ({ ...f, ...patch }))
  const setA = (patch: Partial<AvatarOptions>) => setAvatar((a) => ({ ...a, ...patch }))

  useEffect(() => {
    const canvas = avatarRef.current
    if (!canvas || !src || mode !== 'avatar') return
    drawAvatar(canvas, src, 400, avatar)
  }, [src, avatar, mode])

  const toggle = (id: string, on: boolean) =>
    setChosen((list) => (on ? [...list, id].filter((v, i, a) => a.indexOf(v) === i) : list.filter((v) => v !== id)))

  const type = format === 'png' ? 'image/png' : 'image/jpeg'
  const ext = format === 'png' ? 'png' : 'jpg'
  const fitName = (size: (typeof sizes)[number]) => `${loaded?.name}-${sizeSlug(size)}.${ext}`

  const drawSizes = async (): Promise<File[] | null> => {
    if (!src) return null
    try {
      const files: File[] = []
      for (let i = 0; i < sizes.length; i += 1) {
        const s = sizes[i]
        setBusy(true)
        setProgress(L(`Drawing ${i + 1} of ${sizes.length}`, `${sizes.length} में से ${i + 1} बन रही है`))
        await tick()
        const canvas = document.createElement('canvas')
        drawFit(canvas, src, s.width, s.height, fit)
        files.push(new File([await canvasToBlob(canvas, type, 0.9)], fitName(s), { type }))
      }
      return files
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const exportResized = async () => {
    if (!loaded || !sizes.length) return
    setError(null)
    try {
      const files = await drawSizes()
      if (!files) return
      if (files.length === 1) {
        await downloadNamed(files[0], files[0].name)
      } else {
        const zip = zipStore(
          await Promise.all(
            files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })),
          ),
        )
        await downloadNamed(new Blob([zip.slice().buffer], { type: 'application/zip' }), `${loaded.name}-social.zip`)
      }
      setProgress(
        L(
          `${files.length} ${files.length === 1 ? 'picture' : 'pictures'} saved.`,
          `${files.length} तस्वीरें सहेजी गईं।`,
        ),
      )
    } catch {
      setError(L('The pictures could not be made. Try fewer sizes.', 'तस्वीरें नहीं बन सकीं। कम आकार चुनें।'))
      setProgress(null)
    }
  }

  const avatarName = `${loaded?.name}-profile-${avatarSize}.png`
  const drawAvatarFile = async () => {
    if (!src) return null
    const canvas = document.createElement('canvas')
    drawAvatar(canvas, src, avatarSize, avatar)
    return canvasToBlob(canvas, 'image/png')
  }

  const exportAvatar = async () => {
    setError(null)
    try {
      const blob = await drawAvatarFile()
      if (blob) await downloadNamed(blob, avatarName)
    } catch {
      setError(L('The picture could not be made. Try once more.', 'तस्वीर नहीं बन सकी। एक बार फिर कोशिश करें।'))
    }
  }

  const resizeButtons = (
    <>
      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={!sizes.length || busy}
        onClick={() => void exportResized()}
      >
        <Download size={16} aria-hidden="true" />
        {sizes.length > 1
          ? L(`Download ${sizes.length} as ZIP`, `${sizes.length} तस्वीरें ZIP में`)
          : L('Download', 'डाउनलोड करें')}
      </button>
      <CopyImageButton
        className="btn btn-block"
        disabled={busy}
        image={
          src && sizes.length === 1
            ? () => {
                const canvas = document.createElement('canvas')
                drawFit(canvas, src, sizes[0].width, sizes[0].height, fit)
                return canvasPicture(canvas)
              }
            : null
        }
      />
      {progress ? (
        <p className="hint" role="status">
          {progress}
        </p>
      ) : null}
    </>
  )
  const avatarButtons = (
    <>
      <button type="button" className="btn btn-primary btn-block" onClick={() => void exportAvatar()}>
        <Download size={16} aria-hidden="true" />
        {L('Download PNG', 'PNG डाउनलोड करें')}
      </button>
      <CopyImageButton
        className="btn btn-block"
        image={
          src
            ? () => {
                const canvas = document.createElement('canvas')
                drawAvatar(canvas, src, avatarSize, avatar)
                return canvasPicture(canvas)
              }
            : null
        }
      />
    </>
  )

  return (
    <ToolLayout title="Social resizer" lede="Fit a photo to platform sizes, or cut a round profile picture.">
      <Segmented
        label={L('Mode', 'क्या करना है')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'resize', label: L('Resize for platforms', 'अलग-अलग ऐप के लिए') },
          { value: 'avatar', label: L('Profile picture', 'प्रोफ़ाइल फ़ोटो') },
        ]}
      />
      {!loaded ? (
        <DropZone
          accept="image/*,.heic,.heif"
          label={L('Drop a photo, or paste it', 'फ़ोटो यहाँ डालें या पेस्ट करें')}
          hint={L('You get it in every size you pick.', 'आप जो आकार चुनेंगे, सब मिलेंगे।')}
          buttonLabel={L('Choose photo', 'फ़ोटो चुनें')}
          onFiles={(files) => void take(files)}
        />
      ) : (
        <div className="toolbar">
          <strong>
            {loaded.name}{' '}
            <span className="muted">
              · {loaded.width} × {loaded.height}
            </span>
          </strong>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              takeOut(loaded, setLoaded, null, { name: loaded.name, expire: () => releaseImage(loaded.image) })
            }
          >
            <X size={15} aria-hidden="true" />
            {L('Remove', 'हटाएँ')}
          </button>
        </div>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}

      {src && mode === 'resize' ? (
        <div className="split">
          <section className="panel stack pf-stack">
            <h2>{L('Your pictures', 'आपकी तस्वीरें')}</h2>
            {sizes.length ? (
              <div className="soc-thumbs">
                {sizes.map((s) => (
                  <OutputThumb
                    key={s.id}
                    src={src}
                    w={s.width}
                    h={s.height}
                    options={fit}
                    label={`${s.platform} ${sizeWord(s, language)} · ${s.width}×${s.height}`}
                  />
                ))}
              </div>
            ) : (
              <p className="hint">{L('Pick at least one size.', 'कम से कम एक आकार चुनें।')}</p>
            )}
          </section>
          <aside className="panel stack pf-stack">
            <h2>{L('Sizes', 'आकार')}</h2>
            <div className="soc-size-list">
              {PLATFORMS.map((p) => (
                <fieldset key={p} className="soc-fieldset">
                  <legend>{p}</legend>
                  {SOCIAL_SIZES.filter((s) => s.platform === p).map((s) => (
                    <label key={s.id} className="row soc-check">
                      <input
                        type="checkbox"
                        checked={chosen.includes(s.id)}
                        onChange={(e) => toggle(s.id, e.target.checked)}
                      />
                      {sizeWord(s, language)} <span className="muted">{`${s.width}×${s.height}`}</span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <Segmented
              label={L('Fit', 'कैसे बैठे')}
              value={fit.mode}
              onChange={(m) => setF({ mode: m })}
              block
              options={[
                { value: 'cover', label: L('Fill and crop', 'भरें और काटें') },
                { value: 'contain', label: L('Fit whole photo', 'पूरी फ़ोटो') },
              ]}
            />
            {fit.mode === 'cover' ? (
              <>
                <div className="field">
                  <span>
                    {L('Press the part of the photo to keep in view', 'फ़ोटो का जो हिस्सा दिखना चाहिए, उस पर दबाएँ')}
                  </span>
                  <FocusPicker
                    src={src}
                    x={fit.focusX}
                    y={fit.focusY}
                    onChange={(focusX, focusY) => setF({ focusX, focusY })}
                    label={L('Source photo with focal point', 'आपकी फ़ोटो और चुनी हुई जगह')}
                  />
                </div>
                <label className="field">
                  <span>
                    {L('Across', 'आड़ा')} · {Math.round(fit.focusX * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={fit.focusX}
                    onChange={(e) => setF({ focusX: Number(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>
                    {L('Down', 'नीचे')} · {Math.round(fit.focusY * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={fit.focusY}
                    onChange={(e) => setF({ focusY: Number(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>
                    {L('Zoom', 'ज़ूम')} · {fit.zoom.toFixed(2)}×
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={fit.zoom}
                    onChange={(e) => setF({ zoom: Number(e.target.value) })}
                  />
                </label>
              </>
            ) : (
              <>
                <Segmented
                  label={L('Fill the rest with', 'बाकी जगह में')}
                  value={fit.fill}
                  onChange={(fill) => setF({ fill })}
                  block
                  options={[
                    { value: 'blur', label: L('Blurred photo', 'धुंधली फ़ोटो') },
                    { value: 'solid', label: L('Colour', 'रंग') },
                  ]}
                />
                {fit.fill === 'solid' ? (
                  <label className="field soc-color-field">
                    <span>{L('Colour', 'रंग')}</span>
                    <input type="color" value={fit.color} onChange={(e) => setF({ color: e.target.value })} />
                  </label>
                ) : (
                  <label className="field">
                    <span>
                      {L('Blur', 'धुंधलापन')} · {Math.round(fit.blur * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={fit.blur}
                      onChange={(e) => setF({ blur: Number(e.target.value) })}
                    />
                  </label>
                )}
                <label className="field">
                  <span>
                    {L('Margin', 'किनारा')} · {Math.round(fit.margin * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={0.2}
                    step={0.01}
                    value={fit.margin}
                    onChange={(e) => setF({ margin: Number(e.target.value) })}
                  />
                </label>
              </>
            )}
            <Segmented
              label={L('File type', 'फ़ाइल का प्रकार')}
              value={format}
              onChange={setFormat}
              block
              options={[
                { value: 'jpeg', label: 'JPEG' },
                { value: 'png', label: 'PNG' },
              ]}
            />
            <SendMade
              from="socialfit"
              name={sizes[0] ? fitName(sizes[0]) : 'image.png'}
              type={type}
              count={sizes.length}
              make={src && sizes.length ? drawSizes : null}
            />
            <SaveBar panel>{resizeButtons}</SaveBar>
          </aside>
        </div>
      ) : null}

      {src && mode === 'avatar' ? (
        <div className="split">
          <section className="panel stack pf-stack">
            <h2>{L('Preview', 'झलक')}</h2>
            <div className="soc-avatar checker">
              <canvas ref={avatarRef} role="img" aria-label={L('Profile picture preview', 'प्रोफ़ाइल फ़ोटो की झलक')} />
            </div>
            <div className="field">
              <span>{L('Press the middle of the face', 'चेहरे के बीच में दबाएँ')}</span>
              <FocusPicker
                src={src}
                x={avatar.focusX}
                y={avatar.focusY}
                onChange={(focusX, focusY) => setA({ focusX, focusY })}
                label={L('Source photo with centre point', 'आपकी फ़ोटो और बीच की जगह')}
              />
            </div>
          </section>
          <aside className="panel stack pf-stack">
            <Segmented
              label={L('Shape', 'आकार')}
              value={avatar.shape}
              onChange={(shape) => setA({ shape })}
              block
              options={[
                { value: 'circle', label: L('Circle', 'गोल') },
                { value: 'square', label: L('Square', 'चौकोर') },
              ]}
            />
            <label className="field">
              <span>
                {L('Zoom', 'ज़ूम')} · {avatar.zoom.toFixed(2)}×
              </span>
              <input
                type="range"
                min={1}
                max={4}
                step={0.05}
                value={avatar.zoom}
                onChange={(e) => setA({ zoom: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>
                {L('Across', 'आड़ा')} · {Math.round(avatar.focusX * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={avatar.focusX}
                onChange={(e) => setA({ focusX: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>
                {L('Down', 'नीचे')} · {Math.round(avatar.focusY * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={avatar.focusY}
                onChange={(e) => setA({ focusY: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>
                {L('Ring', 'घेरा')} · {Math.round(avatar.ring * 1000) / 10}%
              </span>
              <input
                type="range"
                min={0}
                max={0.12}
                step={0.005}
                value={avatar.ring}
                onChange={(e) => setA({ ring: Number(e.target.value) })}
              />
            </label>
            {avatar.ring > 0 ? (
              <>
                <label className="row soc-check">
                  <input
                    type="checkbox"
                    checked={avatar.ringGradient}
                    onChange={(e) => setA({ ringGradient: e.target.checked })}
                  />
                  {L('Two colours in the ring', 'घेरे में दो रंग')}
                </label>
                <div className="soc-inline">
                  <label className="field soc-color-field">
                    <span>{avatar.ringGradient ? L('Ring from', 'घेरा शुरू') : L('Ring colour', 'घेरे का रंग')}</span>
                    <input
                      type="color"
                      value={avatar.ringColor}
                      onChange={(e) => setA({ ringColor: e.target.value })}
                    />
                  </label>
                  {avatar.ringGradient ? (
                    <label className="field soc-color-field">
                      <span>{L('Ring to', 'घेरा अंत')}</span>
                      <input
                        type="color"
                        value={avatar.ringColor2}
                        onChange={(e) => setA({ ringColor2: e.target.value })}
                      />
                    </label>
                  ) : null}
                </div>
                <label className="field">
                  <span>
                    {L('Gap', 'खाली जगह')} · {Math.round(avatar.gap * 1000) / 10}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={0.05}
                    step={0.005}
                    value={avatar.gap}
                    onChange={(e) => setA({ gap: Number(e.target.value) })}
                  />
                </label>
              </>
            ) : null}
            <label className="field soc-color-field">
              <span>
                {L(
                  'Background, seen in the gap and behind clear photos',
                  'पृष्ठभूमि, खाली जगह और पारदर्शी फ़ोटो के पीछे',
                )}
              </span>
              <input type="color" value={avatar.background} onChange={(e) => setA({ background: e.target.value })} />
            </label>
            <Segmented
              label={L('Output size', 'फ़ोटो का आकार')}
              value={String(avatarSize)}
              onChange={(v) => setAvatarSize(Number(v))}
              block
              options={[
                { value: '400', label: '400' },
                { value: '800', label: '800' },
                { value: '1080', label: '1080' },
              ]}
            />
            <SendMade from="socialfit" name={avatarName} make={src ? drawAvatarFile : null} />
            {avatar.shape === 'circle' ? (
              <p className="hint">
                {L('Corners outside the circle are transparent.', 'गोले के बाहर के कोने पारदर्शी रहते हैं।')}
              </p>
            ) : null}
            <SaveBar panel>{avatarButtons}</SaveBar>
          </aside>
        </div>
      ) : null}
      {src ? <SaveBar>{mode === 'resize' ? resizeButtons : avatarButtons}</SaveBar> : null}
    </ToolLayout>
  )
}
