import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, X } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { FillControl } from '../../components/FillControl'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { SaveBar } from '../../components/SaveBar'
import { SendMade } from '../../components/SendMade'
import { useI18n } from '../../lib/i18n'
import { decodeImage } from '../../lib/image/compress'
import { downloadNamed } from '../../lib/download'
import { framedSvg, svgBox, withDarkRule, type DarkRule } from '../../lib/iconSvg'
import { isColour, useToolSettings, type SettingRules } from '../../lib/prefs'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import { zipStore } from '../../lib/zip'
import { canvasToBlob, FONT_STACKS, fontStack, sourceSize, type Fill, type FontStackId } from '../../lib/canvasPaint'
import { releaseImage, useReleaseImage } from '../../lib/image/useReleaseImage'
import { useRemoval } from '../../lib/useRemoval'
import { headLinks, manifestIcons, textIconSvg, type IconShape } from '../../lib/appIcons'
import { buildIconSet, drawIco } from './buildSet'
import { IconScenes, type SceneIcons } from './IconScenes'
import { renderAdaptivePreview, renderIcon, type IconSource } from './renderIcon'
import './appicons.css'

type Loaded = {
  name: string
  image: ImageBitmap | HTMLImageElement
  width: number
  height: number
  /** The file itself, when it is a drawing that can stay one. */
  svg: string | null
}
type Thumb = { key: string; label: string; size: number; url: string; safe?: 'maskable' | 'adaptive' }

const MODES: IconSource['mode'][] = ['letters', 'emoji', 'image']
const KINDS = ['all', 'web'] as const

const BG_DEFAULT: Fill = { kind: 'gradient', color: '#1c5e41', stops: ['#06b6d4', '#3b82f6'], angle: 135 }
/** A finished logo needs nothing behind or around it. */
const LOGO_BG: Fill = { ...BG_DEFAULT, kind: 'none', color: '#ffffff' }

const DEFAULTS = {
  text: 'B',
  emoji: '🚀',
  imageFit: 'contain' as IconSource['imageFit'],
  background: BG_DEFAULT,
  foreground: '#ffffff',
  font: 'sans' as FontStackId,
  weight: 700,
  padding: 0.14,
  logoBackground: LOGO_BG,
  logoPadding: 0,
  shape: 'rounded' as IconShape,
  ios: true,
  android: true,
  web: true,
  appName: '',
  shortName: '',
  theme: '#1c5e41',
  splash: '#ffffff',
  keepSvg: true,
  dark: 'same' as DarkRule['kind'],
  darkColour: '#ffffff',
}

const isFill = (fill: Fill) =>
  ['none', 'solid', 'gradient'].includes(fill.kind) &&
  isColour(fill.color) &&
  fill.stops.length > 1 &&
  fill.stops.every(isColour)

const RULES: SettingRules<typeof DEFAULTS> = {
  text: (value) => value.length <= 12,
  emoji: (value) => value.length <= 40,
  imageFit: ['contain', 'cover'],
  background: isFill,
  foreground: isColour,
  font: FONT_STACKS.map((entry) => entry.id),
  weight: [400, 700, 900],
  padding: { min: 0, max: 0.35 },
  logoBackground: isFill,
  logoPadding: { min: 0, max: 0.35 },
  shape: ['square', 'rounded', 'circle'],
  theme: isColour,
  splash: isColour,
  dark: ['same', 'colour', 'invert'],
  darkColour: isColour,
}

const picture = (canvas: HTMLCanvasElement) => canvas.toDataURL('image/png')
const drawing = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`

export default function AppIconsTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [mode, setMode] = useQueryMode<IconSource['mode']>(MODES, 'letters')
  const [kind, setKind] = useQueryMode<(typeof KINDS)[number]>(KINDS, 'all', 'for')
  const { settings, update } = useToolSettings('appicons', DEFAULTS, RULES)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [thumbs, setThumbs] = useState<Thumb[]>([])
  const [scenes, setScenes] = useState<SceneIcons | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const job = useRef<AbortController | null>(null)
  const { copied, copy } = useCopied()
  useEffect(() => () => job.current?.abort(), [])

  const ios = kind === 'all' && settings.ios
  const android = kind === 'all' && settings.android
  const web = kind === 'web' || settings.web

  const take = async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith('image/') || /\.(?:svg|hei[cf])$/i.test(f.name))
    if (!file) {
      setError(L('That is not a picture. Choose a PNG or SVG logo.', 'यह तस्वीर नहीं है। PNG या SVG लोगो चुनें।'))
      return
    }
    try {
      const image = await decodeImage(file)
      const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
      const text = isSvg ? await file.text() : null
      setLoaded({
        name: file.name.replace(/\.[^.]+$/, '') || 'icon',
        image,
        ...sourceSize(image),
        svg: text && svgBox(text) ? text : null,
      })
      setMode('image')
      setError(null)
    } catch {
      setError(L('This picture could not be opened. Try a PNG or SVG.', 'यह तस्वीर नहीं खुल सकी। PNG या SVG आज़माएँ।'))
    }
  }

  useReleaseImage(loaded?.image ?? null)
  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })
  usePasteFiles((files) => void take(files))

  const { text, emoji, imageFit, foreground, font, weight, shape } = settings
  // Kept apart, so a logo on nothing does not leave the white letter on nothing too.
  const isLogo = mode === 'image'
  const background = isLogo ? settings.logoBackground : settings.background
  const padding = isLogo ? settings.logoPadding : settings.padding
  const spec = useMemo<IconSource>(
    () => ({
      mode,
      image: loaded ? { source: loaded.image as CanvasImageSource, width: loaded.width, height: loaded.height } : null,
      text: mode === 'emoji' ? emoji : text,
      imageFit,
      background,
      foreground,
      font,
      weight,
      padding,
      shape,
    }),
    [mode, loaded, emoji, text, imageFit, background, foreground, font, weight, padding, shape],
  )
  const ready = mode === 'image' ? !!loaded : spec.text.trim().length > 0

  const { keepSvg, darkColour } = settings
  // One colour over a filled background is only a blank square.
  const filled = background.kind !== 'none' && !(isLogo && keepSvg)
  const dark = filled && settings.dark === 'colour' ? 'same' : settings.dark
  const svg = useMemo(() => {
    if (!ready) return null
    const made =
      spec.mode !== 'image'
        ? textIconSvg({
            text: spec.text.trim(),
            background: spec.background,
            foreground: spec.foreground,
            fontFamily: fontStack(spec.font),
            fontWeight: spec.weight,
            shape: spec.shape,
            padding: spec.padding,
            emoji: spec.mode === 'emoji',
          })
        : loaded?.svg
          ? keepSvg
            ? loaded.svg
            : framedSvg(loaded.svg, { ...spec, fit: spec.imageFit })
          : null
    if (!made) return null
    const rule: DarkRule = { kind: dark, colour: darkColour }
    return { file: withDarkRule(made, rule), light: made, dark: withDarkRule(made, rule, true) }
  }, [ready, spec, loaded, keepSvg, dark, darkColour])

  // Drawing every size takes a moment, so it waits until a slider rests.
  useEffect(() => {
    if (!ready) {
      setScenes(null)
      setThumbs([])
      return undefined
    }
    const handle = window.setTimeout(() => {
      const png = picture(renderIcon(spec, 64, 'tile'))
      setScenes({
        tab: svg ? drawing(svg.light) : png,
        tabDark: svg ? drawing(svg.dark) : png,
        android: picture(renderAdaptivePreview(spec, 156)),
        apple: picture(renderIcon(spec, 156, 'square')),
        tiny: picture(renderIcon(spec, 16, 'tile')),
      })
      const list: Thumb[] = []
      const add = (key: string, label: string, size: number, canvas: HTMLCanvasElement, safe?: Thumb['safe']) =>
        list.push({ key, label, size, url: picture(canvas), safe })
      if (web) {
        if (svg) list.push({ key: 'web-svg', label: 'favicon.svg', size: 96, url: drawing(svg.light) })
        for (const s of [48, 32, 16]) add(`web-${s}`, `favicon ${s}`, s, renderIcon(spec, s, 'tile'))
        add('web-180', 'apple-touch-icon 180', 180, renderIcon(spec, 90, 'square'))
        add('web-512', 'icon-512, icon-192', 512, renderIcon(spec, 128, 'tile'))
        add('web-mask', 'icon-maskable-512', 512, renderIcon(spec, 128, 'maskable'), 'maskable')
      }
      if (ios) {
        add('ios-1024', 'iOS 1024 (App Store)', 1024, renderIcon(spec, 128, 'square'))
        add('ios-180', 'iOS 180 (60 pt @3x)', 180, renderIcon(spec, 90, 'square'))
        add('ios-40', 'iOS 40 (20 pt @2x)', 40, renderIcon(spec, 40, 'square'))
      }
      if (android) {
        add('and-legacy', 'Android 192', 192, renderIcon(spec, 96, 'tile'))
        add('and-round', 'Android 192 round', 192, renderIcon(spec, 96, 'round'))
        add('and-adaptive', 'Adaptive', 432, renderAdaptivePreview(spec, 96))
        add('and-fg', 'Adaptive foreground', 432, renderIcon(spec, 108, 'foreground'), 'adaptive')
      }
      setThumbs(list)
    }, 150)
    return () => window.clearTimeout(handle)
  }, [ready, spec, svg, ios, android, web])

  const app = {
    name: settings.appName,
    shortName: settings.shortName,
    theme: settings.theme,
    background: settings.splash,
  }
  const base = (loaded && mode === 'image' ? loaded.name : settings.appName.trim()) || 'app'
  const nothing = !ios && !android && !web
  const busy = progress !== null

  const save = async () => {
    const control = new AbortController()
    job.current = control
    setError(null)
    setDone(null)
    setProgress(0)
    try {
      const entries = await buildIconSet(
        spec,
        { ios, android, web, svg: svg?.file ?? null, app },
        setProgress,
        control.signal,
      )
      if (!entries) return
      const zip = new Blob([zipStore(entries).slice().buffer], { type: 'application/zip' })
      setProgress(null)
      await downloadNamed(zip, `${base}-icons.zip`)
      setDone(L(`${entries.length} files packed.`, `${entries.length} फ़ाइलें बनीं।`))
    } catch {
      setError(L('The icons could not be made. Try once more.', 'आइकन नहीं बन सके। एक बार फिर कोशिश करें।'))
    } finally {
      setProgress(null)
    }
  }

  const saveIco = async () => {
    setError(null)
    try {
      const ico = await drawIco(spec)
      await downloadNamed(new Blob([ico.slice().buffer], { type: 'image/x-icon' }), 'favicon.ico')
    } catch {
      setError(L('The icon could not be made. Try once more.', 'आइकन नहीं बन सका। एक बार फिर कोशिश करें।'))
    }
  }

  const buttons = (
    <>
      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={!ready || nothing || busy}
        onClick={() => void save()}
      >
        <Download size={16} aria-hidden="true" />
        {L('Download icons', 'आइकन डाउनलोड करें')}
      </button>
      {web ? (
        <button type="button" className="btn btn-block" disabled={!ready || busy} onClick={() => void saveIco()}>
          {L('Only favicon.ico', 'सिर्फ़ favicon.ico')}
        </button>
      ) : null}
      {busy ? (
        <JobProgress
          label={L('Drawing the icons', 'आइकन बन रहे हैं')}
          value={progress}
          onStop={() => job.current?.abort()}
        />
      ) : null}
      {done ? (
        <p className="hint" role="status">
          {done}
        </p>
      ) : null}
      {!ready || nothing ? (
        <p className="hint">
          {nothing
            ? L('Choose at least one kind of icon.', 'कम से कम एक तरह का आइकन चुनें।')
            : mode === 'image'
              ? L('Add an image first.', 'पहले तस्वीर जोड़ें।')
              : L('Type a letter or an emoji.', 'अक्षर या इमोजी लिखें।')}
        </p>
      ) : null}
    </>
  )

  return (
    <ToolLayout title="Favicon and app icons" lede="Favicons and app icons from a logo, a letter or an emoji.">
      <div className="split">
        <div className="stack">
          <section className="panel stack">
            <Segmented
              label={L('Make it from', 'किससे बनाएँ')}
              value={mode}
              onChange={setMode}
              block
              options={[
                { value: 'image', label: L('Image', 'तस्वीर') },
                { value: 'letters', label: L('Letters', 'अक्षर') },
                { value: 'emoji', label: L('Emoji', 'इमोजी') },
              ]}
            />
            {mode === 'image' ? (
              loaded ? (
                <div className="toolbar">
                  <span>
                    {loaded.name}{' '}
                    <span className="muted">
                      {loaded.width} × {loaded.height}
                    </span>
                  </span>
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
              ) : (
                <DropZone
                  sample="photo"
                  compact
                  accept="image/*,.heic,.heif"
                  label={L('Drop a logo, or paste it', 'लोगो यहाँ डालें या पेस्ट करें')}
                  hint={L(
                    'An SVG, or a square picture of 512 px or more, looks best.',
                    'SVG, या 512 px से बड़ी चौकोर तस्वीर सबसे अच्छी रहती है।',
                  )}
                  buttonLabel={L('Choose image', 'तस्वीर चुनें')}
                  onFiles={(files) => void take(files)}
                />
              )
            ) : null}
            {mode === 'letters' ? (
              <label className="field">
                <span>{L('Letters (1 to 3)', 'अक्षर (1 से 3)')}</span>
                <input
                  className="text-input"
                  value={text}
                  maxLength={12}
                  onChange={(e) => update({ text: [...e.target.value].slice(0, 3).join('') })}
                />
              </label>
            ) : null}
            {mode === 'emoji' ? (
              <label className="field">
                <span>{L('Emoji', 'इमोजी')}</span>
                <input
                  className="text-input"
                  value={emoji}
                  maxLength={40}
                  onChange={(e) => update({ emoji: e.target.value })}
                />
              </label>
            ) : null}
            {mode === 'emoji' ? (
              <p className="hint">
                {L(
                  'Emoji are drawn with this device’s own font, so they look different on others.',
                  'इमोजी इसी डिवाइस के फ़ॉन्ट से बनते हैं, इसलिए दूसरे डिवाइस पर अलग दिखते हैं।',
                )}
              </p>
            ) : null}
            {error ? <ErrorText>{error}</ErrorText> : null}
          </section>

          {scenes ? (
            <section className="panel stack">
              <h2>{L('How it will look', 'यह कैसा दिखेगा')}</h2>
              <IconScenes icons={scenes} name={settings.appName} shortName={settings.shortName} />
              <details className="ico-all">
                <summary>{L('See each file', 'हर फ़ाइल देखें')}</summary>
                <ul className="soc-icon-grid" aria-label={L('Files', 'फ़ाइलें')}>
                  {thumbs.map((t) => (
                    <li key={t.key}>
                      <span className="soc-icon-thumb checker" data-safe={t.safe}>
                        <img src={t.url} alt="" width={Math.min(96, t.size)} height={Math.min(96, t.size)} />
                      </span>
                      <span className="soc-icon-label">{t.label}</span>
                    </li>
                  ))}
                </ul>
                <p className="hint">
                  {L(
                    'Keep the logo inside the dashed circles. Phones may cut off what is outside.',
                    'लोगो को टूटी रेखा वाले गोले के अंदर रखें। बाहर का हिस्सा फ़ोन काट सकते हैं।',
                  )}
                </p>
              </details>
            </section>
          ) : null}
        </div>

        <aside className="panel stack pf-stack">
          <h2>{L('Look', 'रूप')}</h2>
          {mode === 'image' ? (
            <Segmented
              label={L('Image fit', 'तस्वीर')}
              value={imageFit}
              onChange={(next) => update({ imageFit: next })}
              block
              options={[
                { value: 'contain', label: L('Show all', 'पूरी दिखाएँ') },
                { value: 'cover', label: L('Fill', 'भर दें') },
              ]}
            />
          ) : null}
          {mode === 'letters' ? (
            <>
              <label className="field">
                <span>{L('Font', 'फ़ॉन्ट')}</span>
                <select value={font} onChange={(e) => update({ font: e.target.value as FontStackId })}>
                  {FONT_STACKS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
              <Segmented
                label={L('Weight', 'मोटाई')}
                value={String(weight)}
                onChange={(v) => update({ weight: Number(v) })}
                block
                options={[
                  { value: '400', label: L('Regular', 'सामान्य') },
                  { value: '700', label: L('Bold', 'मोटा') },
                  { value: '900', label: L('Black', 'बहुत मोटा') },
                ]}
              />
              <label className="field soc-color-field">
                <span>{L('Letter colour', 'अक्षर का रंग')}</span>
                <input type="color" value={foreground} onChange={(e) => update({ foreground: e.target.value })} />
              </label>
            </>
          ) : null}
          <FillControl
            label={L('Background', 'पृष्ठभूमि')}
            value={background}
            onChange={(next) => update(isLogo ? { logoBackground: next } : { background: next })}
          />
          {background.kind === 'none' ? (
            <p className="hint">
              {L(
                'iPhone and Android icons cannot be see-through, so those go on white.',
                'iPhone और Android के आइकन पारदर्शी नहीं हो सकते, इसलिए वे सफ़ेद पर बनते हैं।',
              )}
            </p>
          ) : null}
          <Segmented
            label={L('Shape', 'आकार')}
            value={shape}
            onChange={(next) => update({ shape: next })}
            block
            options={[
              { value: 'square', label: L('Square', 'चौकोर') },
              { value: 'rounded', label: L('Rounded', 'गोल कोने') },
              { value: 'circle', label: L('Circle', 'गोल') },
            ]}
          />
          <label className="field">
            <span>
              {L('Space around it', 'चारों ओर जगह')} {Math.round(padding * 100)}%
            </span>
            <input
              type="range"
              min={0}
              max={0.35}
              step={0.01}
              value={padding}
              onChange={(e) => update({ [isLogo ? 'logoPadding' : 'padding']: Number(e.target.value) })}
            />
          </label>

          {web && (svg || loaded?.svg) ? (
            <>
              <h2>favicon.svg</h2>
              {mode === 'image' && loaded?.svg ? (
                <label className="row soc-check">
                  <input type="checkbox" checked={keepSvg} onChange={(e) => update({ keepSvg: e.target.checked })} />
                  {L(
                    'Keep my SVG as it is, without the background, shape and space',
                    'मेरा SVG जैसा है वैसा रखें, पृष्ठभूमि, आकार और जगह के बिना',
                  )}
                </label>
              ) : null}
              <Segmented
                label={L('In a dark browser', 'गहरे ब्राउज़र में')}
                value={dark}
                onChange={(next) => update({ dark: next })}
                block
                options={[
                  { value: 'same', label: L('Same', 'वही') },
                  ...(filled ? [] : [{ value: 'colour' as const, label: L('One colour', 'एक रंग') }]),
                  { value: 'invert', label: L('Inverted', 'उल्टे रंग') },
                ]}
              />
              {dark === 'colour' ? (
                <label className="field soc-color-field">
                  <span>{L('Colour in the dark', 'गहरे में रंग')}</span>
                  <input type="color" value={darkColour} onChange={(e) => update({ darkColour: e.target.value })} />
                </label>
              ) : null}
            </>
          ) : null}

          <h2>{L('What to make', 'क्या बनाएँ')}</h2>
          <Segmented
            label={L('Icons for', 'किसके लिए')}
            value={kind}
            onChange={setKind}
            block
            options={[
              { value: 'web', label: L('Website only', 'सिर्फ़ वेबसाइट') },
              { value: 'all', label: L('Website and apps', 'वेबसाइट और ऐप') },
            ]}
          />
          {kind === 'all' ? (
            <div className="stack soc-checks">
              {(
                [
                  ['web', L('Website: favicon, home screen and manifest', 'वेबसाइट: favicon, होम स्क्रीन और manifest')],
                  ['ios', L('iPhone and iPad: AppIcon.appiconset', 'iPhone और iPad: AppIcon.appiconset')],
                  ['android', L('Android: mipmaps and adaptive layers', 'Android: mipmap और adaptive परतें')],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="row soc-check">
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) => update({ [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
          ) : null}
          <div className="ico-names">
            <label className="field">
              <span>{L('App or site name', 'ऐप या साइट का नाम')}</span>
              <input
                className="text-input"
                value={settings.appName}
                maxLength={80}
                placeholder={L('My app', 'मेरा ऐप')}
                onChange={(e) => update({ appName: e.target.value })}
              />
            </label>
            <label className="field">
              <span>{L('Short name under the icon', 'आइकन के नीचे छोटा नाम')}</span>
              <input
                className="text-input"
                value={settings.shortName}
                maxLength={30}
                placeholder={settings.appName || L('My app', 'मेरा ऐप')}
                onChange={(e) => update({ shortName: e.target.value })}
              />
            </label>
            {settings.shortName.trim().length > 12 ? (
              <p className="hint">
                {L('Phones often cut names after 12 letters.', 'फ़ोन अक्सर 12 अक्षरों के बाद नाम काट देते हैं।')}
              </p>
            ) : null}
          </div>
          {web ? (
            <div className="row">
              <label className="field soc-color-field">
                <span>{L('Theme colour', 'थीम का रंग')}</span>
                <input type="color" value={settings.theme} onChange={(e) => update({ theme: e.target.value })} />
              </label>
              <label className="field soc-color-field">
                <span>{L('Opening screen', 'खुलने वाली स्क्रीन')}</span>
                <input type="color" value={settings.splash} onChange={(e) => update({ splash: e.target.value })} />
              </label>
            </div>
          ) : null}
          <SendMade
            from="appicons"
            name={`${base}-icon-1024.png`}
            make={ready ? () => canvasToBlob(renderIcon(spec, 1024, 'tile'), 'image/png') : null}
          />
          <SaveBar panel>{buttons}</SaveBar>
        </aside>
      </div>

      {web && ready ? (
        <section className="panel stack pf-stack">
          <h2>{L('Put them on your site', 'अपनी साइट पर लगाएँ')}</h2>
          <p className="hint">
            {L(
              'Copy the files from the web folder to the top folder of your site, and put the first piece of code in the head of each page. Both are in the ZIP too.',
              'web फ़ोल्डर की फ़ाइलें अपनी साइट के सबसे ऊपर वाले फ़ोल्डर में रखें, और पहला कोड हर पेज के head में डालें। दोनों ZIP में भी हैं।',
            )}
          </p>
          <div className="ico-snippets">
            {[
              { key: 'head', label: 'HTML head', body: headLinks(!!svg, settings.theme) },
              { key: 'manifest', label: 'manifest.webmanifest', body: manifestIcons(app) },
            ].map((snippet) => (
              <div className="soc-snippet" key={snippet.key}>
                <div className="toolbar">
                  <span>{snippet.label}</span>
                  <button type="button" className="btn btn-sm" onClick={() => void copy(snippet.body, snippet.key)}>
                    {copied === snippet.key ? (
                      <Check size={15} aria-hidden="true" />
                    ) : (
                      <Copy size={15} aria-hidden="true" />
                    )}
                    {copied === snippet.key ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
                  </button>
                </div>
                <pre>{snippet.body}</pre>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      <SaveBar>{buttons}</SaveBar>
    </ToolLayout>
  )
}
