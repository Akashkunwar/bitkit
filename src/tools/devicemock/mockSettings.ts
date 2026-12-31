import type { Fill } from '../../lib/canvasPaint'
import { DEVICES, FINISHES, type DeviceId, type Finish, type FitMode } from '../../lib/deviceMock'
import { CANVAS_SIZES, type Arrangement } from '../../lib/mockScene'
import { isColour, type SettingRules } from '../../lib/prefs'

/** What each device has of its own; everything else is shared by the scene. */
export type Slot = { device: DeviceId; landscape: boolean; fit: FitMode; posX: number; posY: number; zoom: number }

const slot = (device: DeviceId): Slot => ({ device, landscape: false, fit: 'cover', posX: 0, posY: -100, zoom: 100 })

export const DEFAULTS = {
  // The first device. The other two are in `others`.
  ...slot('phone'),
  others: [slot('phone'), slot('phone')],
  count: 1,
  arrangement: 'overlap' as Arrangement,
  finish: 'black' as Finish,
  theme: 'light' as 'light' | 'dark',
  url: 'example.com',
  tabTitle: 'My page',
  windowTitle: '',
  radius: 12,
  background: { kind: 'gradient', color: '#f3f4f6', stops: ['#6366f1', '#8b5cf6', '#d946ef'], angle: 135 } as Fill,
  onPicture: false,
  ownShot: true,
  blur: 60,
  shadow: 0.5,
  padding: 80,
  grow: 100,
  turn: 0,
  lean: 0,
  tilt: 0,
  mirror: true,
  size: 'auto',
  sideways: false,
  heading: '',
  headingColour: '#ffffff',
  scale: 2,
  format: 'png' as 'png' | 'jpeg',
}

export type MockSettings = typeof DEFAULTS

export const DEVICE_IDS = DEVICES.map((entry) => entry.id)

const between = (value: number, min: number, max: number) => value >= min && value <= max

export const RULES: SettingRules<MockSettings> = {
  device: DEVICE_IDS,
  fit: ['cover', 'contain'],
  posX: { min: -100, max: 100 },
  posY: { min: -100, max: 100 },
  zoom: { min: 100, max: 300 },
  others: (list) =>
    list.length === 2 &&
    list.every(
      (one) =>
        DEVICE_IDS.includes(one.device) &&
        ['cover', 'contain'].includes(one.fit) &&
        between(one.posX, -100, 100) &&
        between(one.posY, -100, 100) &&
        between(one.zoom, 100, 300),
    ),
  count: [1, 2, 3],
  arrangement: ['row', 'overlap'],
  finish: Object.keys(FINISHES) as Finish[],
  theme: ['light', 'dark'],
  radius: { min: 0, max: 80 },
  background: (fill) =>
    ['none', 'solid', 'gradient'].includes(fill.kind) &&
    isColour(fill.color) &&
    fill.stops.length > 1 &&
    fill.stops.every(isColour),
  blur: { min: 0, max: 100 },
  shadow: { min: 0, max: 1 },
  padding: { min: 0, max: 300 },
  grow: { min: 50, max: 200 },
  turn: { min: -45, max: 45 },
  lean: { min: -45, max: 45 },
  tilt: { min: -45, max: 45 },
  size: CANVAS_SIZES.map((one) => one.id),
  heading: (text) => text.length <= 200,
  headingColour: isColour,
  scale: [1, 2, 3],
  format: ['png', 'jpeg'],
}

export const FINISH_HI: Record<Finish, string> = { black: 'काला', silver: 'सिल्वर', blue: 'नीला' }

export const DEVICE_HI: Record<DeviceId, string> = {
  none: 'बिना फ़्रेम, सिर्फ़ तस्वीर',
  phone: 'फ़ोन',
  'phone-notch': 'फ़ोन, नॉच वाला',
  tablet: 'टैबलेट',
  laptop: 'लैपटॉप',
  monitor: 'मॉनिटर',
  browser: 'ब्राउज़र',
  'window-mac': 'विंडो, तीन रंगीन बटन',
  'window-win': 'विंडो, छोटा/बड़ा/बंद',
}

/** Ready angles: turn, lean, tilt. */
export const ANGLES = [
  { id: 'straight', en: 'Straight', hi: 'सीधा', turn: 0, lean: 0, tilt: 0 },
  { id: 'left', en: 'Facing right', hi: 'दाईं ओर', turn: 28, lean: 6, tilt: 0 },
  { id: 'right', en: 'Facing left', hi: 'बाईं ओर', turn: -28, lean: 6, tilt: 0 },
  { id: 'back', en: 'Lying back', hi: 'पीछे लेटा', turn: -14, lean: 38, tilt: 18 },
] as const
