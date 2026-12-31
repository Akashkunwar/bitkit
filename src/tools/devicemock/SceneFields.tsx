import type { CSSProperties } from 'react'
import { DropZone } from '../../components/DropZone'
import { FillControl } from '../../components/FillControl'
import { HexInput } from '../../components/HexInput'
import { Segmented } from '../../components/Segmented'
import { fillCss, type Fill } from '../../lib/canvasPaint'
import { useI18n } from '../../lib/i18n'
import type { OpenPicture } from '../../lib/image/useOpenPicture'
import { CANVAS_SIZES, type CanvasSize } from '../../lib/mockScene'
import { Range } from './LookFields'
import { ANGLES, type MockSettings } from './mockSettings'

type Props = {
  settings: MockSettings
  onChange: (patch: Partial<MockSettings>) => void
  hasShot: boolean
  /** Backgrounds made from the colours of the screenshot. */
  suggested: Fill[]
  wall: OpenPicture | null
  onWall: (files: File[]) => void
}

/** How the devices stand, what is behind them, and the size of the page. */
export function SceneFields({ settings, onChange, hasShot, suggested, wall, onWall }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { turn, lean, tilt } = settings
  const angle = ANGLES.find((one) => one.turn === turn && one.lean === lean && one.tilt === tilt)
  const size = CANVAS_SIZES.find((one) => one.id === settings.size) ?? CANVAS_SIZES[0]
  const group = (label: string, id: CanvasSize['group']) => (
    <optgroup label={label}>
      {CANVAS_SIZES.filter((one) => one.group === id).map((one) => (
        <option key={one.id} value={one.id}>
          {L(one.en, one.hi)}
          {one.exact ? ` · ${one.exact.width} × ${one.exact.height}` : ''}
        </option>
      ))}
    </optgroup>
  )

  return (
    <>
      <h2>{L('Angle', 'कोण')}</h2>
      {settings.count > 1 ? (
        <Segmented
          label={L('Devices stand', 'डिवाइस कैसे रखें')}
          value={settings.arrangement}
          onChange={(arrangement) => onChange({ arrangement })}
          block
          options={[
            { value: 'overlap', label: L('Overlapping', 'एक के आगे एक') },
            { value: 'row', label: L('Side by side', 'साथ-साथ') },
          ]}
        />
      ) : null}
      <Segmented
        label={L('Seen from', 'कहाँ से दिखे')}
        value={angle?.id ?? ''}
        onChange={(id) => {
          const next = ANGLES.find((one) => one.id === id)
          if (next) onChange({ turn: next.turn, lean: next.lean, tilt: next.tilt })
        }}
        block
        options={ANGLES.map((one) => ({ value: one.id as string, label: L(one.en, one.hi) }))}
      />
      <details>
        <summary>{L('Set the angle yourself', 'कोण खुद तय करें')}</summary>
        <div className="stack mock-more">
          <Range
            label={L('Turn', 'घुमाव')}
            value={turn}
            min={-45}
            max={45}
            unit="°"
            onChange={(value) => onChange({ turn: value })}
          />
          <Range
            label={L('Lean back', 'पीछे झुकाव')}
            value={lean}
            min={-45}
            max={45}
            unit="°"
            onChange={(value) => onChange({ lean: value })}
          />
          <Range
            label={L('Tilt', 'तिरछापन')}
            value={tilt}
            min={-45}
            max={45}
            unit="°"
            onChange={(value) => onChange({ tilt: value })}
          />
        </div>
      </details>
      {settings.count > 1 && (turn || tilt) ? (
        <label className="mock-check">
          <input
            type="checkbox"
            checked={settings.mirror}
            onChange={(event) => onChange({ mirror: event.target.checked })}
          />
          {L('Devices at the sides face the middle', 'किनारे के डिवाइस बीच की ओर देखें')}
        </label>
      ) : null}

      <h2>{L('Background', 'पृष्ठभूमि')}</h2>
      {suggested.length ? (
        <div className="field">
          <span>{L('From your screenshot', 'आपके स्क्रीनशॉट से')}</span>
          <div className="swatch-picker" role="group" aria-label={L('From your screenshot', 'आपके स्क्रीनशॉट से')}>
            {suggested.map((fill, at) => (
              <button
                key={at}
                type="button"
                className="swatch-option"
                style={{ '--swatch': fillCss(fill) } as CSSProperties}
                aria-label={L(
                  `${fill.kind === 'solid' ? 'Colour' : 'Gradient'} ${at + 1} from the screenshot`,
                  `स्क्रीनशॉट से ${fill.kind === 'solid' ? 'रंग' : 'ग्रेडिएंट'} ${at + 1}`,
                )}
                aria-pressed={
                  !settings.onPicture &&
                  settings.background.kind === fill.kind &&
                  (fill.kind === 'solid'
                    ? settings.background.color === fill.color
                    : settings.background.stops.join() === fill.stops.join())
                }
                onClick={() => onChange({ background: fill, onPicture: false })}
              />
            ))}
          </div>
        </div>
      ) : null}
      <FillControl
        label={L('Fill', 'भराव')}
        value={settings.background}
        onChange={(background) => onChange({ background })}
        more={{
          label: L('Picture', 'तस्वीर'),
          on: settings.onPicture,
          onChoose: (onPicture) => onChange({ onPicture }),
          children: (
            <>
              <Segmented
                label={L('Which picture', 'कौन सी तस्वीर')}
                value={settings.ownShot ? 'shot' : 'other'}
                onChange={(value) => onChange({ ownShot: value === 'shot' })}
                block
                options={[
                  { value: 'shot', label: L('The screenshot', 'स्क्रीनशॉट') },
                  { value: 'other', label: L('Another one', 'कोई और') },
                ]}
              />
              {settings.ownShot ? (
                hasShot ? null : (
                  <p className="hint">{L('Add a screenshot first.', 'पहले स्क्रीनशॉट जोड़ें।')}</p>
                )
              ) : (
                <DropZone
                  compact
                  sample={false}
                  accept="image/*,.heic,.heif"
                  label={wall ? wall.name : L('Picture for the background', 'पृष्ठभूमि की तस्वीर')}
                  buttonLabel={wall ? L('Change', 'बदलें') : L('Choose picture', 'तस्वीर चुनें')}
                  onFiles={onWall}
                />
              )}
              <Range
                label={L('Blur', 'धुंधलापन')}
                value={settings.blur}
                min={0}
                max={100}
                step={5}
                unit="%"
                onChange={(blur) => onChange({ blur })}
              />
            </>
          ),
        }}
      />
      <Range
        label={L('Space around', 'चारों ओर जगह')}
        value={settings.padding}
        min={0}
        max={300}
        step={5}
        unit="px"
        onChange={(padding) => onChange({ padding })}
      />
      <Range
        label={L('Size of the devices', 'डिवाइस का आकार')}
        value={settings.grow}
        min={50}
        max={200}
        step={5}
        unit="%"
        onChange={(grow) => onChange({ grow })}
      />
      <Range
        label={L('Shadow', 'छाया')}
        value={Math.round(settings.shadow * 100)}
        min={0}
        max={100}
        step={5}
        unit="%"
        onChange={(shadow) => onChange({ shadow: shadow / 100 })}
      />

      <h2>{L('Words and size', 'शब्द और आकार')}</h2>
      <label className="field">
        <span>{L('Heading above (optional)', 'ऊपर शीर्षक (ज़रूरी नहीं)')}</span>
        <input
          className="text-input"
          value={settings.heading}
          maxLength={200}
          onChange={(event) => onChange({ heading: event.target.value })}
        />
      </label>
      {settings.heading.trim() ? (
        <HexInput
          label={L('Colour of the heading', 'शीर्षक का रंग')}
          value={settings.headingColour}
          onChange={(headingColour) => onChange({ headingColour })}
        />
      ) : null}
      <label className="field">
        <span>{L('Size of the picture', 'तस्वीर का आकार')}</span>
        <select className="text-input" value={size.id} onChange={(event) => onChange({ size: event.target.value })}>
          <option value="auto">{L(CANVAS_SIZES[0].en, CANVAS_SIZES[0].hi)}</option>
          {group(L('Shapes', 'आकृतियाँ'), 'shape')}
          {group('App Store', 'app')}
          {group('Google Play', 'play')}
        </select>
      </label>
      {size.exact && size.id !== 'app-mac' && size.id !== 'play-feature' ? (
        <label className="mock-check">
          <input
            type="checkbox"
            checked={settings.sideways}
            onChange={(event) => onChange({ sideways: event.target.checked })}
          />
          {L('Turned sideways', 'आड़ी')}
        </label>
      ) : null}
      {size.exact ? null : (
        <Segmented
          label={L('Detail', 'बारीकी')}
          value={String(settings.scale)}
          onChange={(scale) => onChange({ scale: Number(scale) })}
          block
          options={[
            { value: '1', label: '1×' },
            { value: '2', label: '2×' },
            { value: '3', label: '3×' },
          ]}
        />
      )}
      <Segmented
        label={L('Save as', 'फ़ॉर्मैट')}
        value={settings.format}
        onChange={(format) => onChange({ format })}
        block
        options={[
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPG' },
        ]}
      />
    </>
  )
}
