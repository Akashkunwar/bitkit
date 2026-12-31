import { contrastRatio, type QrLook } from './qrDraw'

/** Everything about how a code looks. What it says is kept apart from it. */
export type QrDesign = QrLook & {
  /** Side of the PNG in pixels. */
  size: number
  /** A small picture as a data URL, or empty. */
  logo: string
  logoAspect: number
  logoSize: number
  logoGap: number
}

const PLAIN: [string, string, string] = ['#10201f', '#10201f', '#10201f']

export const DEFAULT_DESIGN: QrDesign = {
  ecLevel: 'M',
  size: 512,
  margin: 2,
  dark: '#10201f',
  light: '#ffffff',
  transparent: false,
  body: 'square',
  eye: 'frame0',
  ball: 'ball0',
  gradient: 'none',
  gradientTo: '#1f8a7b',
  gradientOnEyes: true,
  customEyes: false,
  eyeFrameColors: PLAIN,
  eyeBallColors: PLAIN,
  logo: '',
  logoAspect: 1,
  logoSize: 18,
  logoGap: 8,
}

export type ReadyDesign = { id: string; name: { en: string; hi: string }; look: QrLook }

const { size: _size, logo: _logo, logoAspect: _aspect, logoSize: _side, logoGap: _gap, ...BASE } = DEFAULT_DESIGN

/** Looks to start from. Check a new one with a phone, or with the scanner of the tool, before adding it. */
export const READY_DESIGNS: ReadyDesign[] = [
  { id: 'classic', name: { en: 'Classic', hi: 'सादा' }, look: BASE },
  {
    id: 'soft',
    name: { en: 'Soft corners', hi: 'गोल किनारे' },
    look: { ...BASE, ecLevel: 'Q', dark: '#1f2937', body: 'round', eye: 'frame4', ball: 'ball2' },
  },
  {
    id: 'garden',
    name: { en: 'Garden green', hi: 'बाग़ जैसा हरा' },
    look: {
      ...BASE,
      ecLevel: 'Q',
      dark: '#14532d',
      light: '#f4fbf4',
      body: 'rounded-in-smooth',
      eye: 'frame1',
      ball: 'ball2',
    },
  },
  {
    id: 'ocean',
    name: { en: 'Blue fade', hi: 'नीला ढलान' },
    look: {
      ...BASE,
      ecLevel: 'Q',
      dark: '#0b3d91',
      body: 'circular',
      eye: 'frame4',
      ball: 'ball2',
      gradient: 'linear',
      gradientTo: '#0e7490',
    },
  },
  {
    id: 'berry',
    name: { en: 'Berry glow', hi: 'जामुनी चमक' },
    look: {
      ...BASE,
      ecLevel: 'Q',
      dark: '#9d174d',
      body: 'round',
      eye: 'frame1',
      ball: 'ball2',
      gradient: 'radial',
      gradientTo: '#4c1d95',
    },
  },
  {
    id: 'menu',
    name: { en: 'Menu card', hi: 'मेन्यू कार्ड' },
    look: {
      ...BASE,
      ecLevel: 'Q',
      dark: '#3f2a14',
      light: '#fff7e6',
      body: 'edge-cut-smooth',
      eye: 'frame1',
      ball: 'ball2',
    },
  },
  {
    id: 'marigold',
    name: { en: 'Marigold', hi: 'गेंदा' },
    look: { ...BASE, ecLevel: 'Q', dark: '#9a3412', light: '#fffaf0', body: 'mosaic', eye: 'frame4', ball: 'ball2' },
  },
  {
    id: 'gem',
    name: { en: 'Sharp cut', hi: 'नुकीला' },
    look: { ...BASE, ecLevel: 'Q', dark: '#111827', body: 'pointed-edge-cut', eye: 'frame7', ball: 'ball0' },
  },
]

/** With these in the corners even good readers miss the code. */
const HARD_CENTRES: readonly string[] = ['ball6', 'ball10', 'ball11', 'ball12', 'ball13', 'ball14']
export const isHardToRead = (look: QrLook) => HARD_CENTRES.includes(look.ball)

/** Phones look for dark squares on something light. `faint` is too little difference, `inverted` is light on dark. */
export function colourProblem(look: QrLook): 'faint' | 'inverted' | null {
  if (look.transparent) return null
  const inks = [look.dark]
  if (look.gradient !== 'none') inks.push(look.gradientTo)
  if (look.customEyes) inks.push(...look.eyeFrameColors, ...look.eyeBallColors)
  if (inks.some((ink) => contrastRatio(ink, look.light) < 3)) return 'faint'
  const brightness = (colour: string) => contrastRatio(colour, '#000000')
  return brightness(look.dark) > brightness(look.light) ? 'inverted' : null
}
