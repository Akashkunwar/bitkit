import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, RotateCcw, X } from 'lucide-react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { FillControl } from '../../components/FillControl'
import { HexInput } from '../../components/HexInput'
import { JobProgress } from '../../components/JobProgress'
import { PresetBar } from '../../components/PresetBar'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { WholeInput } from '../../components/WholeInput'
import { canvasToBlob, FONT_STACKS, type FontStackId } from '../../lib/canvasPaint'
import { canvasPicture } from '../../lib/copyImage'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { releaseImage } from '../../lib/image/useReleaseImage'
import { readSettings, writeSettings } from '../../lib/prefs'
import { within } from '../../lib/shareLink'
import { designFields, FIRST_DESIGN, isKeptPicture, type SocialDesign, type TextStyle } from '../../lib/socialDesign'
import { TEMPLATES, type TemplateId } from '../../lib/socialImage'
import {
  CUSTOM_SIZE,
  customSize,
  LARGEST_SIDE,
  SMALLEST_SIDE,
  SOCIAL_PLATFORMS,
  SOCIAL_SIZES,
  sizeById,
  sizeSlug,
  sizeWord,
  type SocialSize,
} from '../../lib/socialSizes'
import { useUndo } from '../../lib/undo'
import { useHandoff } from '../../lib/useHandoff'
import { useRemembered } from '../../lib/useRemembered'
import { useRemoval } from '../../lib/useRemoval'
import { zipStore } from '../../lib/zip'
import { drawGuides, drawSocial } from './drawSocial'
import { SizePicker, SizeThumb } from './SizePicker'
import { TextControls } from './TextControls'
import { usePicture } from './usePicture'
import './socialimg.css'

const FORMATS = ['png', 'jpeg'] as const
/** Pictures are kept apart from the design, so that a share link stays short. */
const PICTURES = 'socialimg:pictures'
type Kept = { photo: string; photoName: string; logo: string; logoName: string }
const NOTHING: Kept = { photo: '', photoName: '', logo: '', logoName: '' }

const LAYOUTS_HI: Record<TemplateId, string> = {
  center: 'बीच में',
  left: 'बाएँ',
  split: 'दो हिस्से',
  bar: 'नीचे पट्टी',
  quote: 'उद्धरण',
}
const FONTS_HI: Record<FontStackId, string> = {
  sans: 'सादा (Sans)',
  serif: 'किताबी (Serif)',
  mono: 'टाइपराइटर (Mono)',
  rounded: 'गोल',
  condensed: 'सँकरा',
}

const firstDesign = (hindi: boolean): SocialDesign =>
  hindi
    ? {
        ...FIRST_DESIGN,
        heading: { ...FIRST_DESIGN.heading, text: 'अपनी बात बड़े अक्षरों में', lineHeight: 1.3 },
        sub: { ...FIRST_DESIGN.sub, text: 'एक छोटी लाइन, जो बताए कि यह किस बारे में है।', lineHeight: 1.5 },
      }
    : FIRST_DESIGN

export default function SocialImageTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const { push } = useUndo()
  const [sizeId, setSizeId] = useState('ig-post')
  const [ownWidth, setOwnWidth] = useState(1200)
  const [ownHeight, setOwnHeight] = useState(800)
  const [design, setDesign] = useState<SocialDesign>(() => firstDesign(language === 'hi'))
  const [guides, setGuides] = useState(true)
  const [format, setFormat] = useState<(typeof FORMATS)[number]>('png')
  const [chosen, setChosen] = useState<string[]>(['ig-tall', 'story', 'x-post', 'og'])
  const [many, setMany] = useState(false)
  const [status, setStatus] = useState<{ headingSize: number; overflow: boolean } | null>(null)
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const photo = usePicture(2048, 'image/jpeg')
  const logo = usePicture(640, 'image/png')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stopped = useRef(false)
  useEffect(() => () => void (stopped.current = true), [])

  const size = useMemo(
    () => (sizeId === CUSTOM_SIZE ? customSize(ownWidth, ownHeight) : sizeById(sizeId)),
    [sizeId, ownWidth, ownHeight],
  )
  const set = (patch: Partial<SocialDesign>) => setDesign((now) => ({ ...now, ...patch }))
  const setText = (key: 'heading' | 'sub' | 'label') => (patch: Partial<TextStyle>) =>
    setDesign((now) => ({ ...now, [key]: { ...now[key], ...patch } }))

  const side = within(SMALLEST_SIDE, LARGEST_SIDE)
  const known = (id: string) => id === CUSTOM_SIZE || SOCIAL_SIZES.some((one) => one.id === id)
  const fields = {
    ...designFields(design, setDesign),
    size: [sizeId, setSizeId, known] as const,
    ownWidth: [ownWidth, setOwnWidth, side] as const,
    ownHeight: [ownHeight, setOwnHeight, side] as const,
    chosen: [chosen, setChosen, (ids: string[]) => ids.every((id) => id !== CUSTOM_SIZE && known(id))] as const,
    format: [format, setFormat, FORMATS] as const,
  }
  const reset = useRemembered('socialimg', fields)

  // The photo and the logo come back too, as smaller copies. A design from a link brings none of its own.
  const fromLink = useRef(window.location.hash.startsWith('#share='))
  const { bringBack: photoBack } = photo
  const { bringBack: logoBack } = logo
  const touched = useRef(false)
  useEffect(() => {
    let live = true
    void (async () => {
      const kept = fromLink.current ? NOTHING : await readSettings(PICTURES, NOTHING).catch(() => NOTHING)
      if (!live) return
      if (!touched.current) {
        if (kept.photo && isKeptPicture(kept.photo)) await photoBack(kept.photo, kept.photoName)
        if (live && kept.logo && isKeptPicture(kept.logo)) await logoBack(kept.logo, kept.logoName)
      }
    })()
    return () => {
      live = false
    }
  }, [photoBack, logoBack])
  const pictures: Kept = {
    photo: photo.loaded?.kept ?? '',
    photoName: photo.loaded?.name ?? '',
    logo: logo.loaded?.kept ?? '',
    logoName: logo.loaded?.name ?? '',
  }
  const keepPictures = useRef(pictures)
  keepPictures.current = pictures
  useEffect(() => {
    // Until the visitor touches them there is nothing new to keep.
    if (!touched.current) return
    void writeSettings(PICTURES, keepPictures.current).catch(() => undefined)
  }, [photo.loaded, logo.loaded])

  const takePhoto = (files: File[]) => {
    touched.current = true
    set({ bgMode: 'image' })
    return photo.take(files)
  }
  useHandoff((payload) => {
    if (payload.files?.length) void takePhoto(payload.files)
  })

  /** Pictures are part of a named design. Its fields come one after another, so they are opened together at the end. */
  const coming = useRef<Partial<Kept>>({})
  const bringPicture = (part: keyof Kept) => (value: string) => {
    if (!Object.keys(coming.current).length)
      queueMicrotask(() => {
        const next = { ...NOTHING, ...coming.current }
        coming.current = {}
        touched.current = true
        void photo.bringBack(next.photo, next.photoName)
        void logo.bringBack(next.logo, next.logoName)
      })
    coming.current[part] = value
  }
  const shortName = (name: string) => name.length < 300
  const presetFields = {
    ...fields,
    photo: [pictures.photo, bringPicture('photo'), isKeptPicture] as const,
    photoName: [pictures.photoName, bringPicture('photoName'), shortName] as const,
    logo: [pictures.logo, bringPicture('logo'), isKeptPicture] as const,
    logoName: [pictures.logoName, bringPicture('logoName'), shortName] as const,
  }

  const takeBack = (label: string) => {
    const before = { design, sizeId, ownWidth, ownHeight, chosen, format, pictures }
    push({
      label,
      undo: () => {
        setDesign(before.design)
        setSizeId(before.sizeId)
        setOwnWidth(before.ownWidth)
        setOwnHeight(before.ownHeight)
        setChosen(before.chosen)
        setFormat(before.format)
        void photo.bringBack(before.pictures.photo, before.pictures.photoName)
        void logo.bringBack(before.pictures.logo, before.pictures.logoName)
      },
    })
  }
  const startAgain = () => {
    takeBack(L('Started a new design', 'नया डिज़ाइन शुरू हुआ'))
    touched.current = true
    reset()
    void photo.bringBack('', '')
    void logo.bringBack('', '')
  }

  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, at: SocialSize) => drawSocial(ctx, at, design, photo.picture, logo.picture),
    [design, photo.picture, logo.picture],
  )
  // How wide the preview stands on the page: the names on the guides are drawn to suit it.
  const [shown, setShown] = useState(500)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const watch = new ResizeObserver(() => setShown(Math.max(80, Math.round(canvas.clientWidth))))
    watch.observe(canvas)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const scale = Math.min(1, 1100 / Math.max(size.width, size.height))
    canvas.width = Math.round(size.width * scale)
    canvas.height = Math.round(size.height * scale)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    const result = paint(ctx, size)
    if (guides && size.guides.length) drawGuides(ctx, size.guides, shown / size.width, language)
    setStatus(result)
    setDone(null)
  }, [size, paint, guides, language, shown])

  const drawFull = (at: SocialSize) => {
    const canvas = document.createElement('canvas')
    canvas.width = at.width
    canvas.height = at.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable.')
    paint(ctx, at)
    return canvas
  }
  const type = format === 'png' ? 'image/png' : 'image/jpeg'
  const nameFor = (at: SocialSize) => `${sizeSlug(at)}.${format === 'png' ? 'png' : 'jpg'}`
  const makeFile = async (at: SocialSize) => {
    const canvas = drawFull(at)
    const blob = await canvasToBlob(canvas, type, 0.92)
    // Safari counts the memory of a canvas until it is emptied.
    canvas.width = canvas.height = 0
    return blob
  }
  const failed = (problem: unknown) =>
    setError(
      problem instanceof Error && problem.message
        ? problem.message
        : L('The picture could not be made.', 'तस्वीर नहीं बन सकी।'),
    )

  const saveOne = async () => {
    setError(null)
    try {
      await downloadNamed(await makeFile(size), nameFor(size))
    } catch (problem) {
      failed(problem)
    }
  }

  const ticked = SOCIAL_SIZES.filter((one) => chosen.includes(one.id))
  const saveMany = async () => {
    setError(null)
    setDone(null)
    stopped.current = false
    try {
      const entries = []
      for (const [at, one] of ticked.entries()) {
        setBusy({ done: at, total: ticked.length })
        const blob = await makeFile(one)
        entries.push({ name: nameFor(one), data: new Uint8Array(await blob.arrayBuffer()) })
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (stopped.current) return
      }
      const saved = await downloadNamed(
        new Blob([zipStore(entries) as BlobPart], { type: 'application/zip' }),
        'social-images.zip',
      )
      if (saved)
        setDone(L(`${entries.length} pictures saved in ${saved}.`, `${entries.length} तस्वीरें ${saved} में सेव हुईं।`))
    } catch (problem) {
      failed(problem)
    } finally {
      setBusy(null)
    }
  }

  // The words are measured once more for each ticked size, to say where they do not fit.
  const tooLong = useMemo(() => {
    if (!many) return new Set<string>()
    const ctx = document.createElement('canvas').getContext('2d')
    return new Set(
      SOCIAL_SIZES.filter((one) => chosen.includes(one.id) && ctx && paint(ctx, one).overflow).map((one) => one.id),
    )
  }, [many, chosen, paint])

  const usesImage = design.bgMode === 'image'
  const percent = (value: number) => `${Math.round(value * 100)}%`
  const range = (
    key: 'blur' | 'darken' | 'focusX' | 'focusY' | 'logoSize',
    label: string,
    min: number,
    max: number,
    step: number,
  ) => (
    <label className="field">
      <span>
        {label} · {percent(design[key])}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={design[key]}
        onChange={(event) => set({ [key]: Number(event.target.value) })}
      />
    </label>
  )
  const pictureBox = (part: typeof photo, drop: string, choose: string, take: (files: File[]) => void) => (
    <>
      {part.loaded ? (
        <div className="toolbar">
          <span className="simg-name" dir="auto">
            {part.loaded.name}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            aria-label={L(`Remove ${part.loaded.name}`, `${part.loaded.name} हटाएँ`)}
            onClick={() => {
              touched.current = true
              takeOut(part.loaded, part.setLoaded, null, {
                name: part.loaded?.name,
                expire: () => releaseImage(part.loaded?.image),
              })
            }}
          >
            <X size={15} aria-hidden="true" />
            {L('Remove', 'हटाएँ')}
          </button>
        </div>
      ) : (
        <DropZone compact accept="image/*" label={drop} buttonLabel={choose} onFiles={take} />
      )}
      <ErrorText>
        {part.failed
          ? L('This picture could not be opened. Try another one.', 'यह तस्वीर नहीं खुली। कोई और आज़माएँ।')
          : null}
      </ErrorText>
    </>
  )
  const title = sizeId === CUSTOM_SIZE ? L('Own size', 'अपना आकार') : `${size.platform} ${sizeWord(size, language)}`
  const actions = (
    <>
      <button type="button" className="btn btn-primary" onClick={() => void saveOne()}>
        <Download size={16} aria-hidden="true" />
        {L(`Download ${size.width}×${size.height}`, `${size.width}×${size.height} डाउनलोड करें`)}
      </button>
      <CopyImageButton image={() => canvasPicture(drawFull(size))} />
    </>
  )

  return (
    <ToolLayout
      title="Social image maker"
      lede="Posts, stories, banners, and thumbnails at each platform’s exact size."
    >
      <div className="split">
        <section className="panel stack pf-stack">
          <div className="soc-inline">
            <label className="field">
              <span>{L('Size', 'आकार')}</span>
              <select value={sizeId} onChange={(event) => setSizeId(event.target.value)}>
                <option value={CUSTOM_SIZE}>{L('Own width and height', 'अपनी चौड़ाई और ऊँचाई')}</option>
                {SOCIAL_PLATFORMS.map((platform) => (
                  <optgroup key={platform} label={platform}>
                    {SOCIAL_SIZES.filter((one) => one.platform === platform).map((one) => (
                      <option key={one.id} value={one.id}>
                        {platform} {sizeWord(one, language)} · {one.width}×{one.height}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{L('Layout', 'लेआउट')}</span>
              <select value={design.template} onChange={(event) => set({ template: event.target.value as TemplateId })}>
                {TEMPLATES.map((one) => (
                  <option key={one.id} value={one.id}>
                    {L(one.label, LAYOUTS_HI[one.id])}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {sizeId === CUSTOM_SIZE ? (
            <>
              <div className="simg-own">
                <WholeInput
                  min={SMALLEST_SIDE}
                  max={LARGEST_SIDE}
                  label={L('Width in pixels', 'चौड़ाई, पिक्सेल में')}
                  value={ownWidth}
                  onChange={setOwnWidth}
                />
                <WholeInput
                  min={SMALLEST_SIDE}
                  max={LARGEST_SIDE}
                  label={L('Height in pixels', 'ऊँचाई, पिक्सेल में')}
                  value={ownHeight}
                  onChange={setOwnHeight}
                />
              </div>
              <p className="hint">
                {L(
                  `From ${SMALLEST_SIDE} to ${LARGEST_SIDE} on each side.`,
                  `हर तरफ़ ${SMALLEST_SIDE} से ${LARGEST_SIDE} तक।`,
                )}
              </p>
            </>
          ) : null}
          <div className="preview-frame soc-stage">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={L(
                `${title}, ${size.width} by ${size.height}. It says: ${design.heading.text}`,
                `${title}, ${size.width} × ${size.height}। इस पर लिखा है: ${design.heading.text}`,
              )}
            />
          </div>
          {size.guides.length ? (
            <label className="row simg-tick">
              <input type="checkbox" checked={guides} onChange={(event) => setGuides(event.target.checked)} />
              <span>
                {L(
                  'Show what gets covered or cut. These lines are not in the file.',
                  'क्या ढकता या कटता है, दिखाएँ। ये लाइनें फ़ाइल में नहीं आतीं।',
                )}
              </span>
            </label>
          ) : null}
          {status?.overflow ? (
            <ErrorText report={false}>
              {L(
                'The heading is too long for this size. Shorten it.',
                'इस आकार के लिए शीर्षक बहुत लंबा है। इसे छोटा करें।',
              )}
            </ErrorText>
          ) : null}
          <ErrorText>{error}</ErrorText>
          <SendMade from="socialimg" name={nameFor(size)} type={type} make={() => makeFile(size)} />

          <details
            className="simg-many"
            open={many}
            onToggle={(event) => setMany((event.target as HTMLDetailsElement).open)}
          >
            <summary>{L('Several sizes at once', 'एक साथ कई आकार')}</summary>
            {many ? (
              <div className="stack">
                <p className="hint">
                  {L(
                    'Tick the sizes you need. The words and the photo are laid out again for each one.',
                    'जो आकार चाहिए उन पर निशान लगाएँ। हर आकार के लिए शब्द और फ़ोटो फिर से जमाए जाते हैं।',
                  )}
                </p>
                {ticked.length ? (
                  <div className="simg-thumbs">
                    {ticked.map((one) => (
                      <SizeThumb
                        key={one.id}
                        size={one}
                        draw={paint}
                        note={tooLong.has(one.id) ? L('Heading too long', 'शीर्षक बहुत लंबा') : undefined}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="hint">{L('Tick at least one size.', 'कम से कम एक आकार चुनें।')}</p>
                )}
                {busy ? (
                  <JobProgress
                    label={L(
                      `Drawing ${busy.done + 1} of ${busy.total}`,
                      `${busy.total} में से ${busy.done + 1} बन रही है`,
                    )}
                    value={busy.done / busy.total}
                    onStop={() => (stopped.current = true)}
                  />
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!ticked.length}
                    onClick={() => void saveMany()}
                  >
                    <Download size={16} aria-hidden="true" />
                    {L(`Download ${ticked.length} sizes (ZIP)`, `${ticked.length} आकार डाउनलोड करें (ZIP)`)}
                  </button>
                )}
                <StatusText>{done}</StatusText>
                <SizePicker chosen={chosen} onChange={setChosen} />
              </div>
            ) : null}
          </details>
          <PresetBar
            toolId="socialimg"
            title={L('My designs', 'मेरे डिज़ाइन')}
            example={L('Weekly offer', 'हफ़्ते का ऑफ़र')}
            note={L(
              'Photo and logo are kept with the design on this device, at up to 2048 px.',
              'फ़ोटो और लोगो भी डिज़ाइन के साथ इस डिवाइस पर रहते हैं, 2048 px तक।',
            )}
            fields={presetFields}
            onUse={(name) => takeBack(L(`Opened ${name}`, `${name} खुला`))}
          />
        </section>

        <aside className="panel stack pf-stack">
          <h2>{L('Background', 'पृष्ठभूमि')}</h2>
          <Segmented
            label={L('Fill with', 'किससे भरें')}
            value={design.bgMode}
            onChange={(bgMode) => set({ bgMode })}
            block
            options={[
              { value: 'fill', label: L('Colour', 'रंग') },
              { value: 'image', label: L('Photo', 'फ़ोटो') },
            ]}
          />
          <FillControl
            label={usesImage ? L('Behind the photo', 'फ़ोटो के पीछे') : L('Colour', 'रंग')}
            value={design.background}
            onChange={(background) => set({ background })}
            allowNone={false}
          />
          {usesImage ? (
            <>
              {pictureBox(
                photo,
                L('Drop a background photo', 'पृष्ठभूमि की फ़ोटो यहाँ छोड़ें'),
                L('Choose photo', 'फ़ोटो चुनें'),
                (files) => void takePhoto(files),
              )}
              {design.template !== 'split' ? range('blur', L('Blur', 'धुंधलापन'), 0, 1, 0.05) : null}
              {range('darken', L('Darken', 'गहरा करें'), 0, 0.85, 0.05)}
              {range('focusX', L('Keep in view, left to right', 'दिखता हिस्सा, बाएँ से दाएँ'), 0, 1, 0.01)}
              {range('focusY', L('Keep in view, top to bottom', 'दिखता हिस्सा, ऊपर से नीचे'), 0, 1, 0.01)}
            </>
          ) : null}
          {design.template === 'split' || design.template === 'bar' || design.template === 'quote' ? (
            <HexInput
              label={
                design.template === 'split'
                  ? L('Panel colour', 'हिस्से का रंग')
                  : design.template === 'bar'
                    ? L('Bar colour', 'पट्टी का रंग')
                    : L('Quote mark colour', 'उद्धरण चिह्न का रंग')
              }
              value={design.accent}
              onChange={(accent) => set({ accent })}
            />
          ) : null}

          <h2>{L('Text', 'टेक्स्ट')}</h2>
          <label className="field">
            <span>{L('Font', 'फ़ॉन्ट')}</span>
            <select value={design.font} onChange={(event) => set({ font: event.target.value as FontStackId })}>
              {FONT_STACKS.map((font) => (
                <option key={font.id} value={font.id}>
                  {L(font.label, FONTS_HI[font.id])}
                </option>
              ))}
            </select>
          </label>
          <TextControls
            title={L('Heading', 'शीर्षक')}
            value={design.heading}
            onChange={setText('heading')}
            multiline
            shrinks
            maxSize={30}
          />
          <p className="hint">
            {L(
              `The heading shrinks on its own until it fits. Now ${status?.headingSize ?? 0} px.`,
              `शीर्षक अपने आप छोटा होकर बैठ जाता है। अभी ${status?.headingSize ?? 0} px।`,
            )}
          </p>
          <TextControls
            title={L('Subheading', 'उपशीर्षक')}
            value={design.sub}
            onChange={setText('sub')}
            multiline
            maxSize={12}
          />
          <TextControls
            title={L('Label or handle', 'लेबल या हैंडल')}
            value={design.label}
            onChange={setText('label')}
            maxSize={8}
          />
          <Segmented
            label={L('Label goes', 'लेबल कहाँ रहे')}
            value={design.labelPlace}
            onChange={(labelPlace) => set({ labelPlace })}
            block
            options={[
              { value: 'above', label: L('Above heading', 'शीर्षक के ऊपर') },
              { value: 'below', label: L('At the end', 'आखिर में') },
            ]}
          />

          <h2>{L('Logo', 'लोगो')}</h2>
          {pictureBox(
            logo,
            L('Drop a logo (optional)', 'लोगो यहाँ छोड़ें (ज़रूरी नहीं)'),
            L('Choose logo', 'लोगो चुनें'),
            (files) => {
              touched.current = true
              void logo.take(files)
            },
          )}
          {logo.loaded ? (
            <>
              <label className="field">
                <span>{L('Corner', 'कोना')}</span>
                <select
                  value={design.logoCorner}
                  onChange={(event) => set({ logoCorner: event.target.value as SocialDesign['logoCorner'] })}
                >
                  <option value="tl">{L('Top left', 'ऊपर बाएँ')}</option>
                  <option value="tr">{L('Top right', 'ऊपर दाएँ')}</option>
                  <option value="bl">{L('Bottom left', 'नीचे बाएँ')}</option>
                  <option value="br">{L('Bottom right', 'नीचे दाएँ')}</option>
                </select>
              </label>
              {range('logoSize', L('Logo size', 'लोगो का आकार'), 0.04, 0.4, 0.01)}
            </>
          ) : null}

          <h2>{L('File', 'फ़ाइल')}</h2>
          <Segmented
            label={L('File type', 'फ़ाइल का प्रकार')}
            value={format}
            onChange={setFormat}
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpeg', label: 'JPG' },
            ]}
          />
          <button type="button" className="btn" onClick={startAgain}>
            <RotateCcw size={16} aria-hidden="true" />
            {L('Start a new design', 'नया डिज़ाइन शुरू करें')}
          </button>
          <p className="hint">
            {L(
              'Your design is kept on this device as you work, so it is here next time.',
              'आपका डिज़ाइन काम करते-करते इसी डिवाइस पर रहता है और अगली बार यहीं मिलेगा।',
            )}
          </p>
          <SaveBar panel>{actions}</SaveBar>
        </aside>
      </div>
      <SaveBar>{actions}</SaveBar>
    </ToolLayout>
  )
}
