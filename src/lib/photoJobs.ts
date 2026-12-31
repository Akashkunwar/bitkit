import type { Copy } from './outsideConnections'

/**
 * What people mostly want done to a photo, named by the job and not by the tool.
 * Shown first, in this order, when a picture lands on Home or is opened with
 * BitKit. The rest of the tools follow behind "Show all".
 */
export type PhotoJob = { tool: string; title: Copy; hint: Copy }

export const PHOTO_JOBS: PhotoJob[] = [
  {
    tool: 'compress',
    title: { en: 'Make it smaller', hi: 'छोटा करें' },
    hint: { en: 'Fit a size in KB, or in pixels.', hi: 'तय KB या पिक्सेल में लाएँ।' },
  },
  {
    tool: 'image-convert',
    title: { en: 'Change the format', hi: 'फ़ॉर्मैट बदलें' },
    hint: { en: 'JPG, PNG, WebP or AVIF.', hi: 'JPG, PNG, WebP या AVIF।' },
  },
  {
    tool: 'finish',
    title: { en: 'Crop', hi: 'काटें' },
    hint: { en: 'Turn it and fix its colours too.', hi: 'घुमाएँ और रंग भी ठीक करें।' },
  },
  {
    tool: 'cutout',
    title: { en: 'Remove the background', hi: 'पीछे का हिस्सा हटाएँ' },
    hint: { en: 'Keep only the person or the product.', hi: 'सिर्फ़ व्यक्ति या सामान रखें।' },
  },
  {
    tool: 'strip',
    title: { en: 'Remove the location', hi: 'जगह की जानकारी हटाएँ' },
    hint: { en: 'Take out where and when it was taken.', hi: 'फ़ोटो कहाँ और कब ली गई, यह मिटाएँ।' },
  },
  {
    tool: 'markup',
    title: { en: 'Mark it up', hi: 'निशान लगाएँ' },
    hint: { en: 'Arrows, words, and a blur for faces.', hi: 'तीर, शब्द, और चेहरे धुंधले करें।' },
  },
]

export const MANY_PHOTO_JOBS: PhotoJob[] = [
  {
    tool: 'image-pdf',
    title: { en: 'Put them in one PDF', hi: 'सबको एक PDF में रखें' },
    hint: { en: 'One picture on each page.', hi: 'हर पेज पर एक तस्वीर।' },
  },
  { ...PHOTO_JOBS[0], hint: { en: 'All of them, to one size.', hi: 'सबको एक ही आकार में लाएँ।' } },
  { ...PHOTO_JOBS[1], hint: { en: 'All of them, in one go.', hi: 'सबको एक साथ बदलें।' } },
  {
    tool: 'collage',
    title: { en: 'Join them in one picture', hi: 'सबको एक तस्वीर में जोड़ें' },
    hint: { en: 'Side by side, or in a grid.', hi: 'अगल-बगल, या ग्रिड में।' },
  },
]
