import type { Language } from './i18n'
import type { Copy } from './outsideConnections'
import { newPipeline, tidyStep, type Pipeline, type PipelineStep } from './pipelines'

/** Ready-made pipelines. All of them run by themselves; a test makes sure of it. */

type Starter = { id: string; name: Copy; about: Copy; steps: PipelineStep[] }

export const STARTERS: Starter[] = [
  {
    id: 'form-photo',
    name: { en: 'Photo for a form', hi: 'फ़ॉर्म के लिए फ़ोटो' },
    about: {
      en: 'Takes out hidden details such as the place, then makes a JPG under 200 KB.',
      hi: 'जगह जैसी छिपी जानकारी हटाता है, फिर 200 KB से छोटी JPG बनाता है।',
    },
    steps: [
      { toolId: 'strip' },
      { toolId: 'compress', settings: { size: 'longest', longest: 1200, limit: 200, format: 'jpeg' } },
    ],
  },
  {
    id: 'one-pdf',
    name: { en: 'Join, number and shrink PDFs', hi: 'PDF जोड़ें, नंबर दें और छोटी करें' },
    about: {
      en: 'One PDF out of many, with page numbers, made to fit under 5 MB.',
      hi: 'कई PDF से एक, पेज नंबर के साथ, 5 MB से छोटी।',
    },
    steps: [
      { toolId: 'pages', settings: { what: 'merge' } },
      { toolId: 'stamp', settings: { numbers: 'n-of-m', place: 'bottom-center' } },
      { toolId: 'shrink', settings: { how: 'pictures', detail: 'ebook', limit: 5 } },
    ],
  },
  {
    id: 'framed',
    name: { en: 'Screenshot to framed picture', hi: 'स्क्रीनशॉट से सजी तस्वीर' },
    about: {
      en: 'Puts a screenshot in a window on a coloured background, ready to post.',
      hi: 'स्क्रीनशॉट को रंगीन बैकग्राउंड पर विंडो में रखता है, पोस्ट करने के लिए तैयार।',
    },
    steps: [
      { toolId: 'devicemock', settings: { backdrop: 'ocean', chrome: 'mac-light' } },
      { toolId: 'compress', settings: { size: 'longest', longest: 2000, format: 'jpeg' } },
    ],
  },
  {
    id: 'paper-photos',
    name: { en: 'Photos of paper to one PDF', hi: 'काग़ज़ की फ़ोटो से एक PDF' },
    about: {
      en: 'Makes the photos smaller, puts them on A4 pages and numbers the pages.',
      hi: 'फ़ोटो छोटी करता है, उन्हें A4 पेज पर रखता है और पेज नंबर देता है।',
    },
    steps: [
      { toolId: 'compress', settings: { size: 'longest', longest: 2200, format: 'jpeg' } },
      { toolId: 'image-pdf', settings: { page: 'a4', margin: 'small' } },
      { toolId: 'stamp', settings: { numbers: 'n-of-m', place: 'bottom-center' } },
    ],
  },
  {
    id: 'private-pdf',
    name: { en: 'Mark and lock a PDF', hi: 'PDF पर निशान और पासवर्ड' },
    about: {
      en: 'Writes CONFIDENTIAL across every page, then puts a password on the file.',
      hi: 'हर पेज पर CONFIDENTIAL लिखता है, फिर फ़ाइल पर पासवर्ड लगाता है।',
    },
    steps: [{ toolId: 'stamp', settings: { numbers: 'none', mark: 'CONFIDENTIAL' } }, { toolId: 'pdflock' }],
  },
  {
    id: 'web-pictures',
    name: { en: 'Pictures for a website', hi: 'वेबसाइट के लिए तस्वीरें' },
    about: {
      en: 'Small WebP copies of all your pictures, together in one ZIP.',
      hi: 'आपकी सब तस्वीरों की छोटी WebP कॉपी, एक ZIP में।',
    },
    steps: [
      { toolId: 'compress', settings: { size: 'longest', longest: 1600, format: 'webp' } },
      { toolId: 'archive', settings: { name: 'pictures' } },
    ],
  },
]

export function fromStarter(starter: Starter, language: Language): Pipeline {
  return {
    ...newPipeline(starter.name[language]),
    steps: starter.steps.map(tidyStep).filter((step): step is PipelineStep => !!step),
  }
}
