import { Segmented } from '../../components/Segmented'
import { DEVICES, FINISHES, isWindow, type DeviceId, type Finish } from '../../lib/deviceMock'
import { useI18n } from '../../lib/i18n'
import { DEVICE_HI, FINISH_HI, type MockSettings, type Slot } from './mockSettings'

type RangeProps = {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (value: number) => void
}

export function Range({ label, value, min, max, step = 1, unit = '', onChange }: RangeProps) {
  return (
    <label className="field">
      <span>
        {label} · {value}
        {unit}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}

type Props = {
  slot: Slot
  settings: MockSettings
  onSlot: (patch: Partial<Slot>) => void
  onChange: (patch: Partial<MockSettings>) => void
}

/** The frame around a screenshot, and how the screenshot sits in it. */
export function LookFields({ slot, settings, onSlot, onChange }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const spec = DEVICES.find((entry) => entry.id === slot.device) ?? DEVICES[0]
  const flat = isWindow(slot.device)
  const options = (group: 'Device' | 'Window') =>
    DEVICES.filter((entry) => entry.group === group).map((entry) => (
      <option key={entry.id} value={entry.id}>
        {L(entry.label, DEVICE_HI[entry.id])}
      </option>
    ))

  return (
    <>
      <label className="field">
        <span>{L('Frame', 'फ़्रेम')}</span>
        <select
          className="text-input"
          value={slot.device}
          onChange={(event) => onSlot({ device: event.target.value as DeviceId })}
        >
          <optgroup label={L('Windows', 'विंडो')}>{options('Window')}</optgroup>
          <optgroup label={L('Devices', 'डिवाइस')}>{options('Device')}</optgroup>
        </select>
      </label>
      {slot.device === 'none' ? null : flat ? (
        <Segmented
          label={L('Theme', 'थीम')}
          value={settings.theme}
          onChange={(theme) => onChange({ theme })}
          block
          options={[
            { value: 'light', label: L('Light', 'हल्की') },
            { value: 'dark', label: L('Dark', 'गहरी') },
          ]}
        />
      ) : (
        <Segmented
          label={L('Colour of the device', 'डिवाइस का रंग')}
          value={settings.finish}
          onChange={(finish) => onChange({ finish })}
          block
          options={(Object.keys(FINISHES) as Finish[]).map((finish) => ({
            value: finish,
            label: L(FINISHES[finish].label, FINISH_HI[finish]),
          }))}
        />
      )}
      {spec.rotates ? (
        <Segmented
          label={L('Held', 'कैसे पकड़ा')}
          value={slot.landscape ? 'landscape' : 'portrait'}
          onChange={(value) => onSlot({ landscape: value === 'landscape' })}
          block
          options={[
            { value: 'portrait', label: L('Upright', 'खड़ा') },
            { value: 'landscape', label: L('Sideways', 'आड़ा') },
          ]}
        />
      ) : null}
      {slot.device === 'browser' ? (
        <>
          <label className="field">
            <span>{L('Address', 'पता')}</span>
            <input
              className="text-input"
              value={settings.url}
              onChange={(event) => onChange({ url: event.target.value })}
              spellCheck={false}
              autoCapitalize="none"
            />
          </label>
          <label className="field">
            <span>{L('Tab title', 'टैब का नाम')}</span>
            <input
              className="text-input"
              value={settings.tabTitle}
              onChange={(event) => onChange({ tabTitle: event.target.value })}
            />
          </label>
        </>
      ) : null}
      {slot.device === 'window-mac' || slot.device === 'window-win' ? (
        <label className="field">
          <span>{L('Window title (optional)', 'विंडो का नाम (ज़रूरी नहीं)')}</span>
          <input
            className="text-input"
            value={settings.windowTitle}
            onChange={(event) => onChange({ windowTitle: event.target.value })}
          />
        </label>
      ) : null}
      {flat ? (
        <Range
          label={L('Round corners', 'गोल कोने')}
          value={settings.radius}
          min={0}
          max={80}
          unit="px"
          onChange={(radius) => onChange({ radius })}
        />
      ) : (
        <Segmented
          label={L('Screenshot', 'स्क्रीनशॉट')}
          value={slot.fit}
          onChange={(fit) => onSlot({ fit })}
          block
          options={[
            { value: 'cover', label: L('Fill the screen', 'स्क्रीन भर दें') },
            { value: 'contain', label: L('Show all of it', 'पूरा दिखाएँ') },
          ]}
        />
      )}
      <details>
        <summary>{L('Zoom and move the screenshot', 'स्क्रीनशॉट को ज़ूम करें और खिसकाएँ')}</summary>
        <div className="stack mock-more">
          <Range
            label={L('Zoom', 'ज़ूम')}
            value={slot.zoom}
            min={100}
            max={300}
            step={5}
            unit="%"
            onChange={(zoom) => onSlot({ zoom })}
          />
          <Range
            label={L('Left or right', 'बाएँ या दाएँ')}
            value={slot.posX}
            min={-100}
            max={100}
            onChange={(posX) => onSlot({ posX })}
          />
          <Range
            label={L('Up or down', 'ऊपर या नीचे')}
            value={slot.posY}
            min={-100}
            max={100}
            onChange={(posY) => onSlot({ posY })}
          />
        </div>
      </details>
    </>
  )
}
