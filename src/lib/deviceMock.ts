/**
 * Geometry for the device mockup tool. Every frame is described in base
 * pixels (the 1× export size): where the shell sits, where the screen sits
 * inside it, and the extra parts (camera cut-out, laptop base, monitor
 * stand, window bars). The drawing lives with the tool; this file only says
 * where things go, so it can be tested.
 *
 * Names are generic on purpose: no product names or logos.
 */

export type DeviceId =
  'phone' | 'phone-notch' | 'tablet' | 'laptop' | 'monitor' | 'browser' | 'window-mac' | 'window-win'

export type Finish = 'black' | 'silver' | 'blue'

export type Rect = { x: number; y: number; w: number; h: number }
export type RoundRect = Rect & { r: number }

export const DEVICES: { id: DeviceId; label: string; group: 'Device' | 'Window'; rotates: boolean }[] = [
  { id: 'phone', label: 'Phone', group: 'Device', rotates: true },
  { id: 'phone-notch', label: 'Phone, notch', group: 'Device', rotates: true },
  { id: 'tablet', label: 'Tablet', group: 'Device', rotates: true },
  { id: 'laptop', label: 'Laptop', group: 'Device', rotates: false },
  { id: 'monitor', label: 'Monitor', group: 'Device', rotates: false },
  { id: 'browser', label: 'Browser', group: 'Window', rotates: false },
  { id: 'window-mac', label: 'Window, traffic lights', group: 'Window', rotates: false },
  { id: 'window-win', label: 'Window, min/max/close', group: 'Window', rotates: false },
]

export const FINISHES: Record<Finish, { label: string; body: string; edge: string; base: string }> = {
  black: { label: 'Black', body: '#1d1d1f', edge: '#3c3c40', base: '#2b2b2e' },
  silver: { label: 'Silver', body: '#d6d7da', edge: '#a9abb0', base: '#c4c6ca' },
  blue: { label: 'Blue', body: '#34506e', edge: '#203449', base: '#3f5d7e' },
}

export type Cutout = RoundRect & { kind: 'island' | 'notch' | 'camera'; side: 'top' | 'left' }

export type DeviceGeometry = {
  id: DeviceId
  /** Bounding box of the whole device, origin at its top-left corner. */
  width: number
  height: number
  /** The outer shell (lid, for a laptop). */
  body: RoundRect
  screen: RoundRect
  cutout?: Cutout
  /** Laptop base below the lid. */
  base?: Rect
  /** Monitor neck and foot. */
  stand?: { neck: Rect; foot: RoundRect }
  /** Height of the window bar above the screen (browser and windows). */
  bar: number
}

export function isWindow(id: DeviceId): boolean {
  return id === 'browser' || id === 'window-mac' || id === 'window-win'
}

/**
 * Screen size for a window frame: the screenshot's own shape, scaled so the
 * width lands between 480 and 1600 base pixels.
 */
export function windowContentSize(content: { w: number; h: number } | null): { w: number; h: number } {
  if (!content || content.w <= 0 || content.h <= 0) return { w: 1280, h: 800 }
  const w = Math.min(1600, Math.max(480, content.w))
  const h = Math.max(120, Math.round((w * content.h) / content.w))
  return { w, h: Math.min(h, 4000) }
}

export const BROWSER_TABS = 40
export const BROWSER_TOOLBAR = 46

export function deviceGeometry(
  id: DeviceId,
  options: { landscape?: boolean; content?: { w: number; h: number } | null } = {},
): DeviceGeometry {
  const landscape = !!options.landscape && (DEVICES.find((d) => d.id === id)?.rotates ?? false)

  if (id === 'phone' || id === 'phone-notch' || id === 'tablet') {
    const spec =
      id === 'phone'
        ? { sw: 390, sh: 844, bezel: 13, r: 62, sr: 50 }
        : id === 'phone-notch'
          ? { sw: 375, sh: 812, bezel: 15, r: 58, sr: 42 }
          : { sw: 820, sh: 1180, bezel: 24, r: 40, sr: 18 }
    const sw = landscape ? spec.sh : spec.sw
    const sh = landscape ? spec.sw : spec.sh
    const width = sw + spec.bezel * 2
    const height = sh + spec.bezel * 2
    const screen: RoundRect = { x: spec.bezel, y: spec.bezel, w: sw, h: sh, r: spec.sr }
    let cutout: Cutout
    if (id === 'phone') {
      const long = 118
      const short = 34
      cutout = landscape
        ? { kind: 'island', side: 'left', x: screen.x + 12, y: screen.y + (sh - long) / 2, w: short, h: long, r: 17 }
        : { kind: 'island', side: 'top', x: screen.x + (sw - long) / 2, y: screen.y + 12, w: long, h: short, r: 17 }
    } else if (id === 'phone-notch') {
      const long = 210
      const short = 30
      cutout = landscape
        ? { kind: 'notch', side: 'left', x: screen.x, y: screen.y + (sh - long) / 2, w: short, h: long, r: 18 }
        : { kind: 'notch', side: 'top', x: screen.x + (sw - long) / 2, y: screen.y, w: long, h: short, r: 18 }
    } else {
      const d = 8
      cutout = landscape
        ? { kind: 'camera', side: 'left', x: (spec.bezel - d) / 2, y: (height - d) / 2, w: d, h: d, r: d / 2 }
        : { kind: 'camera', side: 'top', x: (width - d) / 2, y: (spec.bezel - d) / 2, w: d, h: d, r: d / 2 }
    }
    return { id, width, height, body: { x: 0, y: 0, w: width, h: height, r: spec.r }, screen, cutout, bar: 0 }
  }

  if (id === 'laptop') {
    const sw = 1440
    const sh = 900
    const side = 18
    const top = 22
    const chin = 30
    const lidW = sw + side * 2
    const lidH = sh + top + chin
    const baseW = Math.round(lidW * 1.16)
    const baseH = 24
    const lidX = (baseW - lidW) / 2
    return {
      id,
      width: baseW,
      height: lidH + baseH,
      body: { x: lidX, y: 0, w: lidW, h: lidH, r: 20 },
      screen: { x: lidX + side, y: top, w: sw, h: sh, r: 4 },
      cutout: { kind: 'camera', side: 'top', x: baseW / 2 - 4, y: top / 2 - 4, w: 8, h: 8, r: 4 },
      base: { x: 0, y: lidH, w: baseW, h: baseH },
      bar: 0,
    }
  }

  if (id === 'monitor') {
    const sw = 1600
    const sh = 900
    const bezel = 16
    const chin = 36
    const bodyW = sw + bezel * 2
    const bodyH = sh + bezel + chin
    const neckW = 150
    const neckH = 130
    const footW = 440
    const footH = 22
    return {
      id,
      width: bodyW,
      height: bodyH + neckH + footH,
      body: { x: 0, y: 0, w: bodyW, h: bodyH, r: 16 },
      screen: { x: bezel, y: bezel, w: sw, h: sh, r: 3 },
      stand: {
        neck: { x: (bodyW - neckW) / 2, y: bodyH, w: neckW, h: neckH },
        foot: { x: (bodyW - footW) / 2, y: bodyH + neckH, w: footW, h: footH, r: 11 },
      },
      bar: 0,
    }
  }

  const content = windowContentSize(options.content ?? null)
  const bar = id === 'browser' ? BROWSER_TABS + BROWSER_TOOLBAR : id === 'window-mac' ? 38 : 34
  const radius = id === 'window-win' ? 8 : 12
  return {
    id,
    width: content.w,
    height: content.h + bar,
    body: { x: 0, y: 0, w: content.w, h: content.h + bar, r: radius },
    screen: { x: 0, y: bar, w: content.w, h: content.h, r: 0 },
    bar,
  }
}

export type FitMode = 'cover' | 'contain'

/**
 * Where to draw a `sw`×`sh` image inside a `bw`×`bh` box. `ax`/`ay` run from
 * −1 (left/top aligned) through 0 (centred) to 1 (right/bottom aligned);
 * `zoom` scales past the fit. The result is relative to the box.
 */
export function fitRect(sw: number, sh: number, bw: number, bh: number, mode: FitMode, ax = 0, ay = 0, zoom = 1): Rect {
  if (sw <= 0 || sh <= 0) return { x: 0, y: 0, w: bw, h: bh }
  const base = mode === 'cover' ? Math.max(bw / sw, bh / sh) : Math.min(bw / sw, bh / sh)
  const scale = base * Math.max(0.05, zoom)
  const w = sw * scale
  const h = sh * scale
  const cx = Math.max(-1, Math.min(1, ax))
  const cy = Math.max(-1, Math.min(1, ay))
  return { x: ((bw - w) * (1 + cx)) / 2 || 0, y: ((bh - h) * (1 + cy)) / 2 || 0, w, h }
}

export type MockupLayout = {
  width: number
  height: number
  /** Centre of the device on the canvas. */
  cx: number
  cy: number
  /** Tilt in radians. */
  angle: number
}

/**
 * Canvas size for a device with `padding` base pixels on every side, grown to
 * hold the device's rotated bounding box when it is tilted.
 */
export function layoutMockup(geometry: { width: number; height: number }, padding: number, tiltDeg = 0): MockupLayout {
  const angle = (tiltDeg * Math.PI) / 180
  const cos = Math.abs(Math.cos(angle))
  const sin = Math.abs(Math.sin(angle))
  const bw = geometry.width * cos + geometry.height * sin
  const bh = geometry.width * sin + geometry.height * cos
  const pad = Math.max(0, padding)
  const width = Math.ceil(bw + pad * 2)
  const height = Math.ceil(bh + pad * 2)
  return { width, height, cx: width / 2, cy: height / 2, angle }
}

/** Export scale, capped so neither side passes `maxSide` pixels. */
export function exportScale(layout: { width: number; height: number }, wanted: number, maxSide = 8000): number {
  return Math.max(0.1, Math.min(wanted, maxSide / Math.max(layout.width, layout.height)))
}
