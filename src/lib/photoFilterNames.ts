import type { FilterKind } from './photoFilters'

/** Hindi for the filters and their settings, by the English label in photoFilters. */
const HI: Record<string, string> = {
  Color: 'रंग',
  Tone: 'टोन',
  Effect: 'असर',
  Grayscale: 'ब्लैक एंड व्हाइट',
  Sepia: 'सेपिया',
  Invert: 'उल्टे रंग',
  Duotone: 'दो रंग',
  Colorize: 'एक रंग चढ़ाएँ',
  Saturation: 'रंगों की गहराई',
  'Hue shift': 'रंग बदलें',
  Hue: 'रंग',
  'Brightness / contrast': 'चमक और कंट्रास्ट',
  Brightness: 'चमक',
  Contrast: 'कंट्रास्ट',
  Gamma: 'गामा',
  Posterize: 'पोस्टर',
  Threshold: 'सिर्फ़ काला और सफ़ेद',
  Solarize: 'सोलराइज़',
  Emboss: 'उभार',
  'Edge detect': 'किनारे',
  'Pencil sketch': 'पेंसिल स्केच',
  Vignette: 'गहरे कोने',
  'Film grain': 'फ़िल्म के दाने',
  'Gaussian blur': 'धुंधला',
  Sharpen: 'साफ़ और तीखा',
  Pixelate: 'पिक्सेल',
  Amount: 'मात्रा',
  Strength: 'असर कितना',
  Shadows: 'गहरे हिस्से',
  Highlights: 'हल्के हिस्से',
  Levels: 'स्तर',
  Level: 'स्तर',
  'White on black': 'काले पर सफ़ेद',
  'Dark lines on white': 'सफ़ेद पर गहरी रेखाएँ',
  'Line softness': 'रेखा की नरमी',
  'Clear centre': 'साफ़ बीच का हिस्सा',
  Seed: 'दानों का नमूना',
  Radius: 'दायरा',
  Block: 'खाने का आकार',
}

/** Plainer English for a few names that only photo editors use. */
const EN: Record<string, string> = { Colorize: 'One colour', Color: 'Colour', Threshold: 'Pure black and white' }

export function filterWord(label: string, language: string): string {
  return (language === 'hi' ? HI[label] : EN[label]) ?? label
}

/** The order for a row of looks: the ones people reach for first. */
export const LOOKS: FilterKind[] = [
  'grayscale',
  'sepia',
  'sketch',
  'vignette',
  'blur',
  'sharpen',
  'duotone',
  'tint',
  'grain',
  'posterize',
  'pixelate',
  'hue',
  'gamma',
  'invert',
  'threshold',
  'solarize',
  'emboss',
  'edges',
]
