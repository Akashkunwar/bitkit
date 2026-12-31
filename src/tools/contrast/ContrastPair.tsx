import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Check, Pipette, Star, X } from 'lucide-react'
import { ColourInput } from '../../components/ColourInput'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { formatColor } from '../../lib/colorPick'
import { flatten, parseColour } from '../../lib/colourText'
import {
  apcaContrast,
  contrastRatio,
  ratioText,
  rgbToHex,
  suggestForeground,
  UI_CONTRAST,
  wcagLevel,
  type Rgb,
} from '../../lib/contrast'
import { useI18n } from '../../lib/i18n'
import { usePreviewUrl } from '../../lib/image/usePreviewUrl'
import { useCopied } from '../../lib/useCopied'
import { apcaUse, type ContrastSettings, type ContrastUpdate } from './settings'

const WHITE: Rgb = { r: 255, g: 255, b: 255 }
type Slot = 'fg' | 'bg'

type Props = {
  settings: ContrastSettings
  update: ContrastUpdate
  incoming: File[] | null
  onTaken: () => void
}

export function ContrastPair({ settings, update, incoming, onTaken }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { fg, bg, apca } = settings
  const [shot, setShot] = useState<File | null>(null)
  const [refused, setRefused] = useState(false)
  const [picking, setPicking] = useState<Slot | null>(null)
  const { url, failed } = usePreviewUrl(shot)
  const { copied, copy } = useCopied()
  const NAME: Record<Slot, string> = {
    fg: L('Text or icon colour', 'टेक्स्ट या आइकन का रंग'),
    bg: L('Background colour', 'पृष्ठभूमि का रंग'),
  }

  const take = (files: File[]) => {
    const image = files.find((file) => file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name))
    setRefused(!image)
    if (!image) return
    setShot(image)
    setPicking('fg')
  }
  useEffect(() => {
    if (!incoming) return
    take(incoming)
    onTaken()
    // Only a new arrival matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming])

  const result = useMemo(() => {
    const top = parseColour(fg)
    const below = parseColour(bg)
    if (!top || !below) return null
    const back = flatten(below, WHITE)
    const front = flatten(top, back)
    const ratio = contrastRatio(front, back)
    return {
      front,
      back,
      ratio,
      lc: apcaContrast(front, back),
      seeThrough: top.alpha < 1 || below.alpha < 1,
      clipped: top.clipped || below.clipped,
    }
  }, [fg, bg])

  const suggest = useMemo(() => {
    if (!result) return []
    return ([4.5, 7] as const)
      .filter((goal) => result.ratio < goal)
      .flatMap((goal) => {
        const better = suggestForeground(result.back, goal)
        return better ? [{ level: goal === 7 ? 'AAA' : 'AA', hex: rgbToHex(better) }] : []
      })
  }, [result])

  const eyedrop = async (slot: Slot) => {
    if (!window.EyeDropper) return
    try {
      update({ [slot]: (await new window.EyeDropper().open()).sRGBHex })
    } catch {
      /* The visitor pressed Escape. */
    }
  }

  const imgRef = useRef<HTMLImageElement>(null)
  const sampleImage = (event: React.MouseEvent<HTMLImageElement>) => {
    const img = imgRef.current
    if (!img || !picking) return
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const rect = img.getBoundingClientRect()
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * img.naturalWidth)
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * img.naturalHeight)
    ctx.drawImage(img, x, y, 1, 1, 0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    update({ [picking]: rgbToHex({ r, g, b }) })
    setPicking(picking === 'fg' ? 'bg' : null)
  }

  const front = result ? rgbToHex(result.front) : 'transparent'
  const back = result ? rgbToHex(result.back) : 'transparent'

  const checks = result
    ? [
        {
          name: L('Body text', 'सामान्य टेक्स्ट'),
          need: 4.5,
          level: wcagLevel(result.ratio, false),
        },
        {
          name: L('Large text, from 24px or bold 19px', 'बड़ा टेक्स्ट, 24px या मोटा 19px से'),
          need: 3,
          level: wcagLevel(result.ratio, true),
        },
        {
          name: L('Icons, borders and form fields', 'आइकन, बॉर्डर और फ़ॉर्म के खाने'),
          need: UI_CONTRAST,
          level: result.ratio >= UI_CONTRAST ? 'AA' : 'fail',
        },
      ]
    : []

  const APCA_USE = {
    body: L('Good for body text.', 'सामान्य टेक्स्ट के लिए ठीक।'),
    content: L('Fine for text from about 24px, or bold 16px.', 'लगभग 24px या मोटे 16px टेक्स्ट के लिए ठीक।'),
    large: L('Only for headings and large bold text.', 'सिर्फ़ शीर्षक और बड़े मोटे टेक्स्ट के लिए।'),
    shape: L('Only for shapes, icons and disabled text.', 'सिर्फ़ आकृतियों, आइकन और बंद टेक्स्ट के लिए।'),
    none: L('Too faint to use.', 'इस्तेमाल के लिए बहुत हल्का।'),
  }

  return (
    <div className="split">
      <section className="panel">
        {result ? (
          // The parsed colours, never the typed text: "url(...)" in a colour box would be fetched.
          <div className="contrast-preview" style={{ background: back, color: front }}>
            <p className="contrast-body">
              {L('Body text at 16px. The quick brown fox jumps.', '16px का सामान्य टेक्स्ट। यह पढ़ने में आसान है?')}
            </p>
            <p className="contrast-large">{L('Large text at 24px', '24px का बड़ा टेक्स्ट')}</p>
            <div className="contrast-ui" aria-hidden="true">
              <Star size={24} />
              <span className="contrast-ui-check">
                <Check size={16} />
              </span>
              <span className="contrast-ui-button">{L('Button', 'बटन')}</span>
              <span className="contrast-ui-field" />
            </div>
          </div>
        ) : null}
        <div role="status" className="contrast-result">
          {result ? (
            <>
              <p className={`contrast-ratio ${result.ratio >= 4.5 ? 'status-ok' : 'status-bad'}`}>
                {ratioText(result.ratio)} : 1
              </p>
              <ul className="contrast-checks">
                {checks.map(({ name, need, level }) => (
                  <li key={name} data-pass={level !== 'fail'}>
                    {level === 'fail' ? <X size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
                    <span>{name}</span>
                    <strong>
                      {level === 'fail'
                        ? L(`Fails, needs ${need} : 1`, `फ़ेल, ${need} : 1 चाहिए`)
                        : L(`Passes ${level}`, `${level} पास`)}
                    </strong>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="hint">{L('Fix the colour to see the ratio.', 'अनुपात देखने के लिए रंग ठीक करें।')}</p>
          )}
        </div>
        {result && apca ? (
          <p className="contrast-apca">
            <strong>
              APCA Lc {result.lc < 0 ? '−' : ''}
              {Math.abs(result.lc).toFixed(1)}
            </strong>{' '}
            {APCA_USE[apcaUse(result.lc)]}
          </p>
        ) : null}
        <label className="row contrast-option">
          <input type="checkbox" checked={apca} onChange={(event) => update({ apca: event.target.checked })} />
          {L('Also show the APCA figure', 'APCA का मान भी दिखाएँ')}
        </label>
        {apca ? (
          <p className="hint">
            {L(
              'APCA is a newer way to measure, still a draft. Laws and audits go by the WCAG 2 ratio above.',
              'APCA नापने का नया तरीका है और अभी मसौदा है। कानून और ऑडिट ऊपर वाले WCAG 2 अनुपात को मानते हैं।',
            )}
          </p>
        ) : null}
      </section>

      <aside className="panel contrast-side">
        <ColourInput label={NAME.fg} value={fg} onChange={(next) => update({ fg: next })} fallback="#f4f7f7" />
        <ColourInput label={NAME.bg} value={bg} onChange={(next) => update({ bg: next })} fallback="#10201f" />
        {result?.seeThrough ? (
          <p className="hint">
            {L(
              'One colour is partly see-through. It is measured as it looks on top of the other, and the background as it looks on white.',
              'एक रंग कुछ पारदर्शी है। उसे दूसरे रंग के ऊपर जैसा दिखता है वैसा नापा गया है, और पृष्ठभूमि को सफ़ेद के ऊपर।',
            )}
          </p>
        ) : null}
        {result?.clipped ? (
          <p className="hint">
            {L(
              'One colour is brighter than ordinary screens can show, so the nearest one they can is measured.',
              'एक रंग आम स्क्रीन की सीमा से ज़्यादा चटक है, इसलिए सबसे पास का रंग नापा गया है।',
            )}
          </p>
        ) : null}
        {suggest.map(({ level, hex }) => (
          <button key={level} type="button" className="btn btn-block" onClick={() => update({ fg: hex })}>
            <span className="contrast-dot" style={{ background: hex }} aria-hidden="true" />
            {L(`Use ${hex} for ${level}`, `${level} के लिए ${hex} लें`)}
          </button>
        ))}
        <button type="button" className="btn btn-block" onClick={() => update({ fg: bg, bg: fg })}>
          <ArrowLeftRight size={16} aria-hidden="true" />
          {L('Swap colours', 'रंग आपस में बदलें')}
        </button>
        {window.EyeDropper ? (
          <div className="row contrast-actions">
            {(['fg', 'bg'] as const).map((slot) => (
              <button key={slot} type="button" className="btn btn-sm" onClick={() => void eyedrop(slot)}>
                <Pipette size={15} aria-hidden="true" />
                {slot === 'fg'
                  ? L('Pick text from screen', 'स्क्रीन से टेक्स्ट का रंग')
                  : L('Pick background', 'पृष्ठभूमि का रंग')}
              </button>
            ))}
          </div>
        ) : null}

        <h2>{L('From a screenshot', 'स्क्रीनशॉट से')}</h2>
        <DropZone
          compact
          accept="image/*,.heic,.heif"
          label={
            shot
              ? L('Drop another screenshot', 'दूसरा स्क्रीनशॉट डालें')
              : L('Drop a screenshot to pick colours from it', 'रंग चुनने के लिए स्क्रीनशॉट डालें')
          }
          buttonLabel={L('Choose image', 'तस्वीर चुनें')}
          onFiles={take}
        />
        {refused || failed ? (
          <ErrorText>
            {L('This picture could not be opened. Try a PNG or JPG.', 'यह तस्वीर नहीं खुल सकी। PNG या JPG आज़माएँ।')}
          </ErrorText>
        ) : null}
        {url ? (
          <>
            <div className="row contrast-actions">
              {(['fg', 'bg'] as const).map((slot) => (
                <button
                  key={slot}
                  type="button"
                  className="btn btn-sm"
                  aria-pressed={picking === slot}
                  onClick={() => setPicking(picking === slot ? null : slot)}
                >
                  {slot === 'fg'
                    ? L('Pick text colour', 'टेक्स्ट का रंग चुनें')
                    : L('Pick background', 'पृष्ठभूमि चुनें')}
                </button>
              ))}
            </div>
            <p className="hint" role="status">
              {picking === 'fg'
                ? L('Press the picture where the text is.', 'तस्वीर में टेक्स्ट पर दबाएँ।')
                : picking === 'bg'
                  ? L('Now press the background.', 'अब पृष्ठभूमि पर दबाएँ।')
                  : L('Choose which colour to pick.', 'कौन-सा रंग लेना है, चुनें।')}
            </p>
            <img
              ref={imgRef}
              src={url}
              alt={L('Your screenshot', 'आपका स्क्रीनशॉट')}
              onClick={sampleImage}
              className="contrast-sample"
              data-picking={picking ? 'true' : undefined}
            />
          </>
        ) : null}

        {result ? (
          <>
            <div className="color-formats">
              {(['fg', 'bg'] as const).map((slot) => {
                const formats = formatColor(slot === 'fg' ? result.front : result.back)
                return (
                  <button key={slot} type="button" className="stat-pill" onClick={() => void copy(formats.hex, slot)}>
                    <span>{L(`Copy ${NAME[slot].toLowerCase()}`, `${NAME[slot]} कॉपी करें`)}</span>
                    <strong>{formats.hex}</strong>
                    <em>{copied === slot ? L('Copied', 'कॉपी हो गया') : formats.oklch}</em>
                  </button>
                )
              })}
            </div>
            <SendTo from="contrast" text={`${front} on ${back}: ${ratioText(result.ratio)} to 1`} />
          </>
        ) : null}
      </aside>
    </div>
  )
}
