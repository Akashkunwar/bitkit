import { useMemo, useRef, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { PresetBar } from '../../components/PresetBar'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { isColour } from '../../lib/prefs'
import { colourProblem, isHardToRead, READY_DESIGNS, type QrDesign } from '../../lib/qrDesigns'
import {
  bodySwatch,
  BODY_SHAPES,
  eyeSwatch,
  EYE_BALLS,
  EYE_FRAMES,
  renderStyledQr,
  type GradientKind,
  type QrLook,
} from '../../lib/qrDraw'
import { isLogo, readLogo, svgUrl } from '../../lib/qrImage'
import { useUndo } from '../../lib/undo'
import { useRemoval } from '../../lib/useRemoval'
import { SHAPES } from './shapeNames'
import type { QrStyle } from './useQrDesign'

type Three = [string, string, string]
const threeColours = (value: string[]) => value.length === 3 && value.every(isColour)
const WIDE = 1.6

const sameLook = (design: QrDesign, look: QrLook) =>
  (Object.keys(look) as (keyof QrLook)[]).every((key) => JSON.stringify(design[key]) === JSON.stringify(look[key]))

export function DesignPanel({ style }: { style: QrStyle }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { design, setDesign, patch, level } = style
  const takeOut = useRemoval()
  const { push } = useUndo()
  const logoInput = useRef<HTMLInputElement>(null)
  const [logoError, setLogoError] = useState(false)
  const shapes = SHAPES[language]
  const thumbs = useMemo(
    () => READY_DESIGNS.map((item) => svgUrl(renderStyledQr('BITKIT', { ...item.look, ecLevel: 'M', margin: 1 }))),
    [],
  )

  const offerUndo = (name: string) => {
    const before = design
    push({ label: L(`Using ${name}`, `${name} लागू हुआ`), undo: () => setDesign(() => before) })
  }

  /** Cut shapes are harder to read, so they get stronger correction. */
  const reshape = (change: Partial<QrDesign>, plain: boolean) =>
    setDesign((current) => ({
      ...current,
      ...change,
      ecLevel: !plain && (current.ecLevel === 'L' || current.ecLevel === 'M') ? 'Q' : current.ecLevel,
    }))

  const takeLogo = async (file: File | undefined) => {
    if (!file) return
    const found = await readLogo(file)
    setLogoError(!found)
    if (found) patch({ logo: found.url, logoAspect: found.aspect, logoSize: found.aspect > WIDE ? 42 : 22 })
  }

  const field = <K extends keyof QrDesign>(key: K) =>
    [design[key], (value: QrDesign[K]) => patch({ [key]: value } as Partial<QrDesign>)] as const

  const patchEye = (key: 'eyeFrameColors' | 'eyeBallColors', index: number, value: string) => {
    const next = [...design[key]] as Three
    next[index] = value
    patch({ [key]: next })
  }

  const problem = colourProblem(design)
  const wide = design.logoAspect > WIDE

  return (
    <>
      <div className="field">
        <span id="qr-ready">{L('Ready designs', 'तैयार डिज़ाइन')}</span>
        <div className="qr-designs" role="group" aria-labelledby="qr-ready">
          {READY_DESIGNS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className="qr-design"
              aria-pressed={sameLook(design, item.look)}
              onClick={() => {
                offerUndo(item.name[language])
                patch(item.look)
              }}
            >
              <img src={thumbs[index]} alt="" width={64} height={64} />
              {item.name[language]}
            </button>
          ))}
        </div>
      </div>

      <ShapePicker
        label={L('Dots', 'बिंदियों का आकार')}
        value={design.body}
        options={shapes.body}
        viewBox="0 0 3 3"
        swatch={bodySwatch}
        onChange={(body) => reshape({ body }, body === 'square')}
      />
      <ShapePicker
        label={L('Corner frames', 'कोनों के घेरे')}
        value={design.eye}
        options={shapes.eye}
        viewBox="0 0 7 7"
        swatch={(id) => eyeSwatch(id, 'ball0')}
        onChange={(eye) => reshape({ eye }, eye === 'frame0')}
      />
      <ShapePicker
        label={L('Corner centres', 'कोनों के बीच')}
        value={design.ball}
        options={shapes.ball}
        viewBox="0 0 7 7"
        swatch={(id) => eyeSwatch('frame0', id)}
        onChange={(ball) => reshape({ ball }, ball === 'ball0')}
      />

      {isHardToRead(design) ? (
        <ErrorText>
          {L(
            'Many phones cannot read a code with these corner centres. Choose a fuller shape.',
            'कोनों के बीच यह आकार हो तो कई फ़ोन कोड नहीं पढ़ पाते। भरा हुआ आकार चुनें।',
          )}
        </ErrorText>
      ) : null}

      <div className="qr-level">
        <Segmented
          block
          label={L('How much damage it can take', 'कितना ख़राब होने पर भी चले')}
          value={level}
          options={[
            { value: 'L', label: 'L 7%' },
            { value: 'M', label: 'M 15%' },
            { value: 'Q', label: 'Q 25%' },
            { value: 'H', label: 'H 30%' },
          ]}
          onChange={(ecLevel) => patch({ ecLevel })}
        />
      </div>
      <label className="field">
        <span>{L(`PNG size: ${design.size} px`, `PNG का आकार: ${design.size} px`)}</span>
        <input
          type="range"
          min={128}
          max={2048}
          step={64}
          value={design.size}
          onChange={(e) => patch({ size: Number(e.target.value) })}
        />
      </label>
      <label className="field">
        <span>
          {L(
            `Empty border: ${design.margin} ${design.margin === 1 ? 'dot' : 'dots'} wide`,
            `ख़ाली किनारा: ${design.margin} बिंदी चौड़ा`,
          )}
        </span>
        <input
          type="range"
          min={0}
          max={8}
          value={design.margin}
          onChange={(e) => patch({ margin: Number(e.target.value) })}
        />
      </label>
      <div className="row">
        <label className="field" style={{ flex: 1 }}>
          <span>{L('Code colour', 'कोड का रंग')}</span>
          <input type="color" value={design.dark} onChange={(e) => patch({ dark: e.target.value })} />
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span>{L('Background', 'पृष्ठभूमि')}</span>
          <input type="color" value={design.light} onChange={(e) => patch({ light: e.target.value })} />
        </label>
      </div>
      <label className="switch qr-switch">
        <input
          type="checkbox"
          checked={design.transparent}
          onChange={(e) => patch({ transparent: e.target.checked })}
        />
        {L('Transparent background', 'पारदर्शी पृष्ठभूमि')}
      </label>
      <label className="field">
        <span>{L('Colour fade', 'रंग का ढलान')}</span>
        <select
          className="text-input"
          value={design.gradient}
          onChange={(e) => patch({ gradient: e.target.value as GradientKind })}
        >
          <option value="none">{L('Off', 'बंद')}</option>
          <option value="linear">{L('Corner to corner', 'कोने से कोने तक')}</option>
          <option value="radial">{L('From the middle', 'बीच से बाहर')}</option>
        </select>
      </label>
      {design.gradient !== 'none' ? (
        <>
          <label className="field">
            <span>{L('Second colour', 'दूसरा रंग')}</span>
            <input type="color" value={design.gradientTo} onChange={(e) => patch({ gradientTo: e.target.value })} />
          </label>
          <label className="switch qr-switch">
            <input
              type="checkbox"
              checked={design.gradientOnEyes}
              onChange={(e) => patch({ gradientOnEyes: e.target.checked })}
            />
            {L('Fade the corners too', 'कोनों पर भी ढलान')}
          </label>
        </>
      ) : null}
      <label className="switch qr-switch">
        <input type="checkbox" checked={design.customEyes} onChange={(e) => patch({ customEyes: e.target.checked })} />
        {L('Own colours for each corner', 'हर कोने का अलग रंग')}
      </label>
      {design.customEyes ? (
        <div className="eye-colors">
          {[L('Top left', 'ऊपर बाएँ'), L('Top right', 'ऊपर दाएँ'), L('Bottom left', 'नीचे बाएँ')].map((name, index) => (
            <div key={name} className="eye-color-row">
              <span>{name}</span>
              <label>
                {L('Frame', 'घेरा')}
                <input
                  type="color"
                  aria-label={L(`${name}, frame colour`, `${name}, घेरे का रंग`)}
                  value={design.eyeFrameColors[index]}
                  onChange={(e) => patchEye('eyeFrameColors', index, e.target.value)}
                />
              </label>
              <label>
                {L('Centre', 'बीच')}
                <input
                  type="color"
                  aria-label={L(`${name}, centre colour`, `${name}, बीच का रंग`)}
                  value={design.eyeBallColors[index]}
                  onChange={(e) => patchEye('eyeBallColors', index, e.target.value)}
                />
              </label>
            </div>
          ))}
        </div>
      ) : null}
      {problem ? (
        <ErrorText>
          {problem === 'faint'
            ? L(
                'The colours are too close to each other. Phones may not scan this.',
                'रंग आपस में बहुत मिलते-जुलते हैं। हो सकता है फ़ोन इसे स्कैन न कर पाए।',
              )
            : L(
                'The code is lighter than its background. Some phones cannot read that.',
                'कोड अपनी पृष्ठभूमि से हल्का है। कुछ फ़ोन इसे नहीं पढ़ पाते।',
              )}
        </ErrorText>
      ) : null}

      <span className="field-label">{L('Logo in the middle', 'बीच में लोगो')}</span>
      <div className="row" style={{ alignItems: 'center', marginBottom: '0.85rem' }}>
        {design.logo ? <img className="qr-logo-chip" src={design.logo} alt="" /> : null}
        <button type="button" className="btn" onClick={() => logoInput.current?.click()}>
          {design.logo ? L('Replace logo', 'लोगो बदलें') : L('Add logo', 'लोगो जोड़ें')}
        </button>
        {design.logo ? (
          <button
            type="button"
            className="btn-ghost"
            onClick={() =>
              takeOut(
                design.logo,
                (change) => setDesign((current) => ({ ...current, logo: change(current.logo) })),
                '',
                { label: L('Removed the logo', 'लोगो हटाया गया') },
              )
            }
          >
            {L('Remove', 'हटाएँ')}
          </button>
        ) : null}
        <input
          ref={logoInput}
          type="file"
          accept="image/*"
          hidden
          aria-label={L('Choose a logo', 'लोगो चुनें')}
          onChange={(event) => {
            void takeLogo(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </div>
      {logoError ? (
        <ErrorText>
          {L(
            'This browser cannot open that picture. Try a PNG or JPG.',
            'यह ब्राउज़र वह तस्वीर नहीं खोल सका। PNG या JPG आज़माएँ।',
          )}
        </ErrorText>
      ) : null}
      {design.logo ? (
        <>
          <label className="field">
            <span>{L(`Logo size: ${design.logoSize}%`, `लोगो का आकार: ${design.logoSize}%`)}</span>
            <input
              type="range"
              min={wide ? 28 : 14}
              max={wide ? 48 : 24}
              value={design.logoSize}
              onChange={(e) => patch({ logoSize: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>
              {L('Edge around the logo', 'लोगो के चारों ओर किनारा')}:{' '}
              {design.logoGap === 0 ? L('off', 'बंद') : `${design.logoGap}%`}
            </span>
            <input
              type="range"
              min={0}
              max={40}
              value={design.logoGap}
              onChange={(e) => patch({ logoGap: Number(e.target.value) })}
            />
          </label>
        </>
      ) : null}
      <p className="hint">
        {design.logo
          ? L(
              'A logo hides part of the code, so the strongest level (H) is used. Try it with your phone before you print it.',
              'लोगो कोड का कुछ हिस्सा ढक देता है, इसलिए सबसे मज़बूत स्तर (H) रखा गया है। छापने से पहले फ़ोन से जाँचें।',
            )
          : L(
              'Square dots scan most reliably. Other shapes use a stronger level so phones can still read them.',
              'चौकोर बिंदियाँ सबसे आसानी से स्कैन होती हैं। दूसरे आकारों में मज़बूत स्तर लगता है, ताकि फ़ोन उन्हें पढ़ सकें।',
            )}
      </p>

      <PresetBar
        toolId="qr"
        title={L('My templates', 'मेरे टेम्पलेट')}
        example={L('Menu cards, dark green', 'मेन्यू कार्ड, गहरा हरा')}
        note={L(
          'Colours, shapes and the logo are kept, not what the code says.',
          'रंग, आकार और लोगो सहेजे जाते हैं, कोड में लिखी बात नहीं।',
        )}
        onUse={offerUndo}
        fields={{
          ecLevel: [...field('ecLevel'), ['L', 'M', 'Q', 'H']],
          size: [...field('size'), (value) => value >= 128 && value <= 2048],
          margin: [...field('margin'), (value) => value >= 0 && value <= 8],
          dark: [...field('dark'), isColour],
          light: [...field('light'), isColour],
          transparent: field('transparent'),
          body: [...field('body'), BODY_SHAPES.map((shape) => shape.id)],
          eye: [...field('eye'), EYE_FRAMES.map((shape) => shape.id)],
          ball: [...field('ball'), EYE_BALLS.map((shape) => shape.id)],
          gradient: [...field('gradient'), ['none', 'linear', 'radial']],
          gradientTo: [...field('gradientTo'), isColour],
          gradientOnEyes: field('gradientOnEyes'),
          customEyes: field('customEyes'),
          eyeFrameColors: [
            design.eyeFrameColors as string[],
            (value) => patch({ eyeFrameColors: value as Three }),
            threeColours,
          ],
          eyeBallColors: [
            design.eyeBallColors as string[],
            (value) => patch({ eyeBallColors: value as Three }),
            threeColours,
          ],
          logo: [...field('logo'), isLogo],
          logoAspect: [...field('logoAspect'), (value) => value > 0],
          logoSize: field('logoSize'),
          logoGap: field('logoGap'),
        }}
      />
    </>
  )
}

function ShapePicker<T extends string>({
  label,
  value,
  options,
  viewBox,
  swatch,
  onChange,
}: {
  label: string
  value: T
  options: readonly { id: T; label: string }[]
  viewBox: string
  swatch: (id: T) => string
  onChange: (value: T) => void
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const step = (from: number, by: number) => {
    const next = (from + by + options.length) % options.length
    onChange(options[next].id)
    refs.current[next]?.focus()
  }
  return (
    <div className="field">
      <span>
        {label}: {options.find((option) => option.id === value)?.label}
      </span>
      <div className="shape-grid" role="radiogroup" aria-label={label}>
        {options.map((option, index) => (
          <button
            key={option.id}
            ref={(node) => {
              refs.current[index] = node
            }}
            type="button"
            role="radio"
            className="shape-swatch"
            aria-checked={option.id === value}
            aria-label={option.label}
            title={option.label}
            tabIndex={option.id === value ? 0 : -1}
            onClick={() => onChange(option.id)}
            onKeyDown={(event) => {
              const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
              if (!by) return
              event.preventDefault()
              step(index, by)
            }}
          >
            <svg viewBox={viewBox} aria-hidden="true">
              <path d={swatch(option.id)} fill="currentColor" fillRule="evenodd" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  )
}
