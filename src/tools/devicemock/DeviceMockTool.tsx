import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Download, X } from 'lucide-react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { ToolLayout } from '../../components/ToolLayout'
import { canvasRoom } from '../../lib/canvasRoom'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { canvasPixels, encodeCanvas } from '../../lib/imagePixels'
import { packPng } from '../../lib/image/pngPack'
import { useOpenPicture } from '../../lib/image/useOpenPicture'
import { drawMockup, mockupPixels, planMockup, type Look, type MockImage, type Mockup } from '../../lib/mockPaint'
import { canvasSize } from '../../lib/mockScene'
import { useToolSettings } from '../../lib/prefs'
import { pictureBackgrounds } from '../../lib/screenColours'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemoval } from '../../lib/useRemoval'
import { LookFields } from './LookFields'
import { SceneFields } from './SceneFields'
import { DEFAULTS, DEVICE_IDS, RULES, type MockSettings, type Slot } from './mockSettings'
import './devicemock.css'

const isPicture = (file: File) => file.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(file.name)

const imageOf = (picture: { canvas: HTMLCanvasElement; width: number; height: number } | null): MockImage =>
  picture ? { source: picture.canvas, width: picture.width, height: picture.height } : null

export default function DeviceMockTool() {
  const [params] = useSearchParams()
  // Screenshot frame, which this tool took in, had cards for quotes and code.
  const old = params.get('mode')
  if (old === 'quote') return <Navigate to="/social-image" replace />
  if (old === 'code') return <Navigate to="/code-to-image" replace />
  return <MockupTool />
}

function MockupTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const { settings: saved, update } = useToolSettings<MockSettings>('devicemock', DEFAULTS, RULES)
  const [device, showDevice] = useQueryMode(DEVICE_IDS, saved.device, 'frame')
  const settings = useMemo(() => ({ ...saved, device }), [saved, device])
  const shots = [useOpenPicture(), useOpenPicture(), useOpenPicture()]
  const wall = useOpenPicture()
  const [chosen, setChosen] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const { count } = settings
  const at = Math.min(chosen, count - 1)
  const slots: Slot[] = [
    {
      device,
      landscape: settings.landscape,
      fit: settings.fit,
      posX: settings.posX,
      posY: settings.posY,
      zoom: settings.zoom,
    },
    ...settings.others,
  ]

  const setSlot = (patch: Partial<Slot>) => {
    if (at === 0) {
      update(patch)
      if (patch.device) showDevice(patch.device)
    } else update({ others: settings.others.map((one, i) => (i === at - 1 ? { ...one, ...patch } : one)) })
  }

  /** Several pictures at once fill the devices from the chosen one on. */
  const take = (files: File[], from = at) => {
    const pictures = files.filter(isPicture).slice(0, 3)
    if (pictures.length < 2) {
      void shots[from].open(files)
      return
    }
    const start = Math.min(from, 3 - pictures.length)
    if (start + pictures.length > count) update({ count: start + pictures.length })
    pictures.forEach((file, i) => void shots[start + i].open([file]))
  }

  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files, 0)
  })
  usePasteFiles((files) => take(files))

  const [one, two, three] = shots.map((shot) => shot.picture)
  const images = useMemo(() => [one, two, three].slice(0, count).map(imageOf), [one, two, three, count])
  const main = one ?? two ?? three
  const any = images.some(Boolean)
  const suggested = useMemo(() => (main ? pictureBackgrounds(main.canvas, main.width, main.height) : []), [main])

  const empty = L('Your screenshot', 'आपका स्क्रीनशॉट')
  const size = canvasSize(settings.size, settings.sideways)
  const backdropPicture = settings.onPicture ? (settings.ownShot ? main : wall.picture) : null
  const mockup: Mockup = {
    looks: slots.slice(0, count).map((slot): Look => ({
      ...slot,
      finish: settings.finish,
      theme: settings.theme,
      url: settings.url,
      tabTitle: settings.tabTitle,
      windowTitle: settings.windowTitle,
      radius: settings.radius,
      empty,
    })),
    arrangement: settings.arrangement,
    angle: { turn: settings.turn, lean: settings.lean, tilt: settings.tilt },
    mirror: settings.mirror,
    background: settings.background,
    backdrop: backdropPicture ? { image: imageOf(backdropPicture)!, blur: settings.blur } : null,
    shadow: settings.shadow,
    padding: settings.padding,
    grow: settings.grow / 100,
    size,
    heading: settings.heading,
    headingColour: settings.headingColour,
  }
  const plan = planMockup(mockup, images)
  const pixels = mockupPixels(plan.page, size, settings.scale)
  const seeThrough = settings.background.kind === 'none' && !backdropPicture && settings.format === 'png'

  // Turning a device is slow on an old phone, so the preview may lag behind the sliders.
  const shown = useDeferredValue(JSON.stringify([mockup.looks, settings, language]))
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const { page } = plan
    const scale = Math.min(1, 1100 / Math.max(page.width, page.height))
    drawMockup(canvas, mockup, images, plan, {
      width: Math.max(1, Math.round(page.width * scale)),
      height: Math.max(1, Math.round(page.height * scale)),
      scale,
    })
    // `shown` stands for the settings that `mockup` and `plan` are made from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, images, backdropPicture])

  const base = main?.name ?? 'mockup'
  const type = settings.format === 'png' ? 'image/png' : 'image/jpeg'
  const fileName = `${base}-${size.exact ? size.id : 'mockup'}.${settings.format === 'png' ? 'png' : 'jpg'}`

  const render = async (as = type): Promise<Blob> => {
    const canvas = document.createElement('canvas')
    const room = size.exact ? 1 : canvasRoom(pixels.width, pixels.height)
    drawMockup(
      canvas,
      mockup,
      images,
      plan,
      room === 1
        ? pixels
        : {
            width: Math.floor(pixels.width * room),
            height: Math.floor(pixels.height * room),
            scale: pixels.scale * room,
          },
    )
    if (as === 'image/jpeg') return encodeCanvas(canvas, 'image/jpeg', 0.93)
    // The App Store turns down a PNG that has an alpha channel, even an unused one. A browser always writes one.
    if (size.exact && !seeThrough)
      return new Blob([packPng(canvasPixels(canvas)).slice().buffer as ArrayBuffer], { type: 'image/png' })
    return encodeCanvas(canvas, 'image/png')
  }

  const download = async () => {
    setBusy(true)
    setError(null)
    try {
      await new Promise((resolve) => setTimeout(resolve, 0))
      const blob = await render()
      await downloadNamed(blob, fileName)
    } catch {
      setError(L('The picture could not be made. Try less detail.', 'तस्वीर नहीं बन सकी। कम बारीकी आज़माएँ।'))
    } finally {
      setBusy(false)
    }
  }

  const buttons = any ? (
    <>
      <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => void download()}>
        <Download size={16} aria-hidden="true" />
        {busy ? L('Drawing…', 'बन रहा है…') : L('Download', 'डाउनलोड करें')}
      </button>
      <CopyImageButton className="btn btn-block" image={() => render('image/png')} />
    </>
  ) : (
    <p className="hint">{L('Add a screenshot to download.', 'डाउनलोड के लिए स्क्रीनशॉट जोड़ें।')}</p>
  )

  const shot = shots[at]
  const problem = shots.map((item) => item.problem).find(Boolean) ?? wall.problem

  return (
    <ToolLayout
      title="Screenshot mockup"
      lede="A screenshot in a window, a browser, a phone or a laptop, on a background you choose."
    >
      <div className="split">
        <section className="panel stack">
          {count > 1 ? (
            <Segmented
              label={L('Change', 'किसे बदलें')}
              value={String(at)}
              onChange={(value) => setChosen(Number(value))}
              options={Array.from({ length: count }, (_, i) => ({
                value: String(i),
                label: L(`Device ${i + 1}`, `डिवाइस ${i + 1}`),
              }))}
            />
          ) : null}
          {shot.picture ? (
            <div className="mock-shots">
              <strong>
                {shot.picture.name}{' '}
                <span className="muted">
                  · {shot.picture.fullWidth} × {shot.picture.fullHeight}
                </span>
              </strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  shot.picture && takeOut(shot.picture, shot.setPicture, null, { name: shot.picture.name })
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
              multiple
              accept="image/*,.heic,.heif"
              label={L('Drop a screenshot, or paste it', 'स्क्रीनशॉट यहाँ डालें या पेस्ट करें')}
              hint={
                shot.opening
                  ? L('Opening…', 'खुल रही है…')
                  : L('Up to three go into one scene.', 'एक दृश्य में तीन तक आ सकते हैं।')
              }
              buttonLabel={L('Choose image', 'तस्वीर चुनें')}
              onFiles={(files) => take(files)}
            />
          )}
          <ErrorText>{problem ?? error}</ErrorText>
          <div className="preview-frame soc-stage">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={
                any
                  ? L('The finished picture with your screenshot', 'आपके स्क्रीनशॉट के साथ तैयार तस्वीर')
                  : L('An empty mockup', 'खाली मॉकअप')
              }
            />
          </div>
          <p className="hint">
            {pixels.width} × {pixels.height} px
          </p>
          {seeThrough && size.exact ? (
            <p className="banner warn">
              {L(
                'App stores do not take see-through pictures. Pick a background, or save as JPG.',
                'ऐप स्टोर पारदर्शी तस्वीर नहीं लेते। पृष्ठभूमि चुनें, या JPG में सेव करें।',
              )}
            </p>
          ) : null}
          <p className="hint">
            {L('For words instead of a screenshot, use ', 'स्क्रीनशॉट के बजाय शब्दों के लिए ')}
            <Link to="/social-image">{L('Social image maker', 'सोशल इमेज मेकर')}</Link>
            {L(' for a quote, or ', ' में उद्धरण बनाएँ, या ')}
            <Link to="/code-to-image">{L('Code to image', 'कोड से तस्वीर')}</Link>
            {L(' for code.', ' में कोड।')}
          </p>
        </section>
        <aside className="panel stack">
          <Segmented
            label={L('Devices in the picture', 'तस्वीर में कितने डिवाइस')}
            value={String(count)}
            onChange={(value) => {
              update({ count: Number(value) })
              setChosen(Math.min(at, Number(value) - 1))
            }}
            block
            options={['1', '2', '3'].map((value) => ({ value, label: value }))}
          />
          <h2>{count > 1 ? L(`Device ${at + 1}`, `डिवाइस ${at + 1}`) : L('Frame', 'फ़्रेम')}</h2>
          <LookFields slot={slots[at]} settings={settings} onSlot={setSlot} onChange={update} />
          <SceneFields
            settings={settings}
            onChange={update}
            hasShot={any}
            suggested={suggested}
            wall={wall.picture}
            onWall={(files) => void wall.open(files)}
          />
          <SendMade from="devicemock" name={fileName} type={type} make={any ? () => render() : null} />
          <SaveBar panel>{buttons}</SaveBar>
        </aside>
      </div>
      {any ? <SaveBar>{buttons}</SaveBar> : null}
    </ToolLayout>
  )
}
