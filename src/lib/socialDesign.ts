/** The design of the Social image maker: what it holds, how it is kept, and what may come back in. */
import { FONT_STACKS, type Fill, type FontStackId } from './canvasPaint'
import { isColour } from './prefs'
import type { AnyField, ShareField, ShareValue } from './shareLink'
import { TEMPLATES, type Align, type TemplateId } from './socialImage'

export type TextStyle = {
  text: string
  /** Size in hundredths of the shorter side of the text area. */
  size: number
  weight: number
  color: string
  lineHeight: number
  align: 'auto' | Align
}

export type SocialDesign = {
  template: TemplateId
  font: FontStackId
  background: Fill
  bgMode: 'fill' | 'image'
  blur: number
  darken: number
  focusX: number
  focusY: number
  accent: string
  heading: TextStyle
  sub: TextStyle
  label: TextStyle
  labelPlace: 'above' | 'below'
  logoCorner: 'tl' | 'tr' | 'bl' | 'br'
  /** Logo width as a fraction of the shorter canvas side. */
  logoSize: number
}

export const FIRST_DESIGN: SocialDesign = {
  template: 'center',
  font: 'sans',
  background: { kind: 'gradient', color: '#111827', stops: ['#0f172a', '#334155'], angle: 135 },
  bgMode: 'fill',
  blur: 0,
  darken: 0.3,
  focusX: 0.5,
  focusY: 0.5,
  accent: '#0d8a78',
  heading: {
    text: 'Make the headline count',
    size: 16,
    weight: 800,
    color: '#ffffff',
    lineHeight: 1.08,
    align: 'auto',
  },
  sub: {
    text: 'A short line that says what this is about.',
    size: 5,
    weight: 400,
    color: '#e5e7eb',
    lineHeight: 1.35,
    align: 'auto',
  },
  label: { text: '@yourhandle', size: 3.6, weight: 600, color: '#c9f150', lineHeight: 1.2, align: 'auto' },
  labelPlace: 'above',
  logoCorner: 'br',
  logoSize: 0.12,
}

type Flat = { [name: string]: string | number | boolean }

const between = (value: unknown, low: number, high: number) => Number(value) >= low && Number(value) <= high

const goodText = (value: Flat): boolean =>
  String(value.text).length <= 2000 &&
  between(value.size, 1, 40) &&
  between(value.lineHeight, 0.5, 3) &&
  [400, 600, 700, 800].includes(Number(value.weight)) &&
  isColour(value.color) &&
  ['auto', 'left', 'center', 'right'].includes(String(value.align))

const goodLook = (value: Flat): boolean =>
  TEMPLATES.some(({ id }) => id === value.template) &&
  FONT_STACKS.some(({ id }) => id === value.font) &&
  ['fill', 'image'].includes(String(value.bgMode)) &&
  ['solid', 'gradient'].includes(String(value.fillKind)) &&
  isColour(value.fillColor) &&
  isColour(value.accent) &&
  between(value.angle, 0, 360) &&
  between(value.blur, 0, 1) &&
  between(value.darken, 0, 1) &&
  between(value.focusX, 0, 1) &&
  between(value.focusY, 0, 1) &&
  between(value.logoSize, 0.01, 1) &&
  ['above', 'below'].includes(String(value.labelPlace)) &&
  ['tl', 'tr', 'bl', 'br'].includes(String(value.logoCorner))

function lookOf(design: SocialDesign): Flat {
  const { background, heading: _heading, sub: _sub, label: _label, ...plain } = design
  return { ...plain, fillKind: background.kind, fillColor: background.color, angle: background.angle }
}

function withLook(design: SocialDesign, look: Flat): SocialDesign {
  const { fillKind, fillColor, angle, ...plain } = look
  const known = Object.fromEntries(
    Object.entries(plain).filter(([key]) => key in FIRST_DESIGN),
  ) as Partial<SocialDesign>
  return {
    ...design,
    ...known,
    background: {
      ...design.background,
      kind: fillKind as Fill['kind'],
      color: String(fillColor),
      angle: Number(angle),
    },
  }
}

/** The design as fields for `useRemembered` and `PresetBar`. */
export function designFields(
  design: SocialDesign,
  change: (step: (now: SocialDesign) => SocialDesign) => void,
): Record<'look' | 'stops' | 'heading' | 'sub' | 'label', ShareField<never>> {
  const text = (key: 'heading' | 'sub' | 'label'): AnyField => [
    design[key] as Flat,
    (value: ShareValue) => change((now) => ({ ...now, [key]: { ...now[key], ...(value as Flat) } })),
    (value: ShareValue) => goodText(value as Flat),
  ]
  const fields: Record<string, AnyField> = {
    look: [
      lookOf(design),
      (value) => change((now) => withLook(now, value as Flat)),
      (value: ShareValue) => goodLook(value as Flat),
    ],
    stops: [
      design.background.stops,
      (value) => change((now) => ({ ...now, background: { ...now.background, stops: value as string[] } })),
      (value: ShareValue) =>
        (value as string[]).length > 1 && (value as string[]).length < 9 && (value as string[]).every(isColour),
    ],
    heading: text('heading'),
    sub: text('sub'),
    label: text('label'),
  }
  return fields as never
}

/** A picture kept with a design: small enough to store, or nothing. */
export const isKeptPicture = (value: unknown): value is string =>
  value === '' ||
  (typeof value === 'string' && value.length < 6_000_000 && /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(value))
