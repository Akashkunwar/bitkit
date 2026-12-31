import { useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { MiniWindow } from '../../components/MiniWindow'
import { SendTo } from '../../components/SendTo'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { focusedWindow } from '../../lib/miniWindow'
import { formatColor, sampleCanvas } from '../../lib/colorPick'
import { paletteFromPixels, swatchHex } from '../../lib/palette'
import { type Rgb } from '../../lib/contrast'
import { useReleaseImage } from '../../lib/image/useReleaseImage'
import { useRemoval } from '../../lib/useRemoval'

export default function PickerTool() {
  const takeOut = useRemoval()
  const [url, setUrl] = useState<string | null>(null)
  const [broken, setBroken] = useState(false)
  const [rgb, setRgb] = useState<Rgb | null>(null)
  const [palette, setPalette] = useState<string[]>([])
  const imgRef = useRef<HTMLImageElement>(null)
  const { copied, copy } = useCopied()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)

  useHandoff((payload) => {
    const image = payload.files?.find((f) => f.type.startsWith('image/'))
    if (image) setUrl(URL.createObjectURL(image))
  })

  useReleaseImage(url)

  const formats = rgb ? formatColor(rgb) : null

  const pick = (event: React.MouseEvent<HTMLImageElement>) => {
    const img = imgRef.current
    if (!img) return
    setRgb(sampleCanvas(img, event.clientX, event.clientY))
  }

  const eyedrop = async () => {
    // It has to belong to the window the button was pressed in.
    const Dropper = focusedWindow().EyeDropper
    if (!Dropper) return
    try {
      const result = await new Dropper().open()
      const hex = result.sRGBHex
      const n = parseInt(hex.slice(1), 16)
      setRgb({ r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 })
    } catch {
      /* cancelled */
    }
  }

  return (
    <ToolLayout
      title={L('Colour picker', 'रंग चयन')}
      lede={L(
        'Read the colour of any point on your screen or in a picture. Copy it as hex, RGB, HSL or OKLCH.',
        'स्क्रीन या तस्वीर के किसी भी बिंदु का रंग पढ़ें। उसे hex, RGB, HSL या OKLCH में कॉपी करें।',
      )}
    >
      <div className="split">
        <section className="panel">
          {url ? (
            <>
              <p className="hint">
                {L('Press the picture to read its colour there.', 'तस्वीर पर जहाँ दबाएँगे, वहाँ का रंग दिखेगा।')}
              </p>
              <img
                ref={imgRef}
                src={url}
                alt={L('Your picture', 'आपकी तस्वीर')}
                onClick={pick}
                onError={() => {
                  setUrl(null)
                  setBroken(true)
                }}
                onLoad={(event) => {
                  const img = event.currentTarget
                  const canvas = document.createElement('canvas')
                  const edge = 160
                  const scale = Math.min(1, edge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
                  canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
                  canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale))
                  const ctx = canvas.getContext('2d', { willReadFrequently: true })
                  if (!ctx) return
                  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
                  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
                  setPalette(paletteFromPixels(data, 6).map(swatchHex))
                }}
                style={{ maxWidth: '100%', cursor: 'crosshair', borderRadius: 'var(--radius-sm)' }}
              />
              {palette.length ? (
                <div className="row" style={{ marginTop: '0.6rem' }}>
                  {palette.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className="btn btn-sm"
                      style={{ background: hex }}
                      onClick={() => {
                        const n = parseInt(hex.slice(1), 16)
                        setRgb({ r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 })
                      }}
                    >
                      {hex}
                    </button>
                  ))}
                </div>
              ) : null}
              <button
                type="button"
                className="btn-ghost"
                style={{ marginTop: '0.8rem' }}
                onClick={() => {
                  takeOut(url, setUrl, null, {
                    label: L('Removed the picture', 'तस्वीर हटा दी'),
                    restore: () => setRgb(rgb),
                    expire: () => URL.revokeObjectURL(url),
                  })
                  setRgb(null)
                }}
              >
                {L('Remove the picture', 'तस्वीर हटाएँ')}
              </button>
            </>
          ) : (
            <>
              <DropZone
                label={L(
                  'Choose a picture or screenshot, then press a point in it.',
                  'कोई तस्वीर या स्क्रीनशॉट चुनें, फिर उसमें किसी बिंदु को दबाएँ।',
                )}
                onFiles={(files) => {
                  if (!files[0]) return
                  if (url) URL.revokeObjectURL(url)
                  setUrl(URL.createObjectURL(files[0]))
                  setBroken(false)
                }}
              />
              <ErrorText>{broken ? L('Could not open this picture.', 'यह तस्वीर नहीं खुल सकी।') : null}</ErrorText>
            </>
          )}
        </section>
        <aside className="panel">
          <MiniWindow title={L('Colour picker', 'रंग चयन')} width={300} height={420}>
            {window.EyeDropper ? (
              <button type="button" className="btn" onClick={() => void eyedrop()}>
                {L('Pick from the screen', 'स्क्रीन से रंग लें')}
              </button>
            ) : (
              <p className="hint">
                {L(
                  'This browser cannot pick a colour from the screen. Open a screenshot instead.',
                  'यह ब्राउज़र स्क्रीन से रंग नहीं ले सकता। उसकी जगह कोई स्क्रीनशॉट खोलें।',
                )}
              </p>
            )}
            {formats ? (
              <>
                <div className="color-swatch" style={{ background: formats.hex }} />
                <div className="color-formats">
                  {Object.entries(formats).map(([key, value]) => (
                    <button key={key} type="button" className="stat-pill" onClick={() => void copy(value, key)}>
                      <span>{key}</span>
                      <strong>{value}</strong>
                      {copied === key ? <em>{L('Copied', 'कॉपी हो गया')}</em> : null}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="hint" style={{ marginTop: '1rem' }}>
                {L('No colour picked yet.', 'अभी कोई रंग नहीं चुना।')}
              </p>
            )}
          </MiniWindow>
          <SendTo from="picker" text={formats ? `${formats.hex} · ${formats.oklch}` : undefined} />
        </aside>
      </div>
    </ToolLayout>
  )
}
