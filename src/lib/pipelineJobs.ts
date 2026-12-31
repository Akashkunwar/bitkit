import { MOVED_IDS } from '../catalog/moved'
import { BACKDROPS } from './frame'
import type { Copy } from './outsideConnections'
import { plainDigits } from './digits'

/**
 * The steps a pipeline can do by itself, and the settings each one saves.
 *
 * Only descriptions live here. The work is in pipelineSteps.ts, which is loaded
 * when a pipeline runs. To add a step: describe it here under the id of its
 * tool, then add its work there. A test checks that both sides match.
 */

export type StepSettings = Record<string, string | number | boolean>

type Shown = (settings: StepSettings) => boolean

type FieldBase = {
  key: string
  label: Copy
  hint?: Copy
  /** The setting in a list of steps, with {} for the value. The label and the value when left out. */
  short?: Copy
  /** Leaves the field out when it has no effect. */
  when?: Shown
}

export type Field = FieldBase &
  (
    | { kind: 'choice'; options: readonly { value: string; label: Copy }[]; standard: string }
    /** An optional number is '' while it is empty. */
    | { kind: 'number'; min: number; max: number; decimals?: boolean; optional?: boolean; standard: number | '' }
    | { kind: 'switch'; standard: boolean }
    | { kind: 'text'; limit: number; standard: string; placeholder?: string }
    /** Asked for before every run. Never saved, shared or put in a backup. */
    | { kind: 'secret' }
  )

export type StepJob = {
  /** What it opens. `any` is every kind of file. */
  takes: 'image' | 'pdf' | 'any'
  fields: readonly Field[]
}

const both = (text: string): Copy => ({ en: text, hi: text })
const option = (value: string, en: string, hi: string) => ({ value, label: { en, hi } })
const same = (value: string, text: string) => ({ value, label: both(text) })

const is =
  (key: string, ...values: string[]): Shown =>
  (settings) =>
    values.includes(String(settings[key]))

const JPG = same('jpeg', 'JPG')
const PNG = same('png', 'PNG')
const WEBP = same('webp', 'WebP')

const PAPER = [same('a4', 'A4'), same('letter', 'Letter'), same('legal', 'Legal'), same('a3', 'A3'), same('a5', 'A5')]

const BACKDROP_HI: Record<string, string> = {
  indigo: 'नील',
  sunset: 'सूर्यास्त',
  ocean: 'समुद्र',
  mint: 'पुदीना',
  peach: 'आड़ू',
  night: 'रात',
  paper: 'काग़ज़',
  white: 'सफ़ेद',
}

export const JOBS: Record<string, StepJob> = {
  compress: {
    takes: 'image',
    fields: [
      {
        key: 'size',
        kind: 'choice',
        label: { en: 'Size', hi: 'आकार' },
        options: [
          option('same', 'Keep as it is', 'जैसा है वैसा'),
          option('longest', 'Limit the longest side', 'सबसे लंबी भुजा की सीमा'),
          option('exact', 'Exact width and height', 'तय चौड़ाई और ऊँचाई'),
        ],
        standard: 'longest',
      },
      {
        key: 'longest',
        short: { en: 'up to {} px', hi: '{} px तक' },
        kind: 'number',
        label: { en: 'Longest side, in pixels', hi: 'सबसे लंबी भुजा, पिक्सेल में' },
        hint: { en: 'Smaller pictures stay as they are.', hi: 'इससे छोटी तस्वीरें वैसी ही रहती हैं।' },
        min: 16,
        max: 8000,
        standard: 1600,
        when: is('size', 'longest'),
      },
      {
        key: 'width',
        short: { en: '{} px wide', hi: '{} px चौड़ी' },
        kind: 'number',
        label: { en: 'Width, in pixels', hi: 'चौड़ाई, पिक्सेल में' },
        min: 16,
        max: 8000,
        standard: 600,
        when: is('size', 'exact'),
      },
      {
        key: 'height',
        short: { en: '{} px high', hi: '{} px ऊँची' },
        kind: 'number',
        label: { en: 'Height, in pixels', hi: 'ऊँचाई, पिक्सेल में' },
        min: 16,
        max: 8000,
        standard: 600,
        when: is('size', 'exact'),
      },
      {
        key: 'fit',
        kind: 'choice',
        label: { en: 'If the shape is different', hi: 'अगर आकृति अलग हो' },
        options: [option('cover', 'Cut the edges off', 'किनारे काटें'), option('stretch', 'Stretch it', 'खींचकर भरें')],
        standard: 'cover',
        when: is('size', 'exact'),
      },
      {
        key: 'limit',
        short: { en: 'under {} KB', hi: '{} KB से कम' },
        kind: 'number',
        label: { en: 'Largest file allowed, in KB', hi: 'फ़ाइल ज़्यादा से ज़्यादा कितनी बड़ी, KB में' },
        hint: { en: 'Leave empty for no limit.', hi: 'सीमा न हो तो खाली छोड़ें।' },
        min: 5,
        max: 50_000,
        optional: true,
        standard: '',
      },
      {
        key: 'format',
        kind: 'choice',
        label: { en: 'Save as', hi: 'किस रूप में सेव करें' },
        options: [JPG, WEBP, PNG],
        standard: 'jpeg',
      },
    ],
  },
  'image-convert': {
    takes: 'image',
    fields: [
      {
        key: 'format',
        kind: 'choice',
        label: { en: 'Turn into', hi: 'किसमें बदलें' },
        options: [JPG, PNG, WEBP, same('avif', 'AVIF'), same('bmp', 'BMP')],
        standard: 'jpeg',
      },
      {
        key: 'quality',
        short: { en: 'quality {}', hi: 'गुणवत्ता {}' },
        kind: 'number',
        label: { en: 'Quality, 1 to 100', hi: 'गुणवत्ता, 1 से 100' },
        min: 1,
        max: 100,
        standard: 90,
        when: is('format', 'jpeg', 'webp', 'avif'),
      },
    ],
  },
  'rotate-flip': {
    takes: 'image',
    fields: [
      {
        key: 'turn',
        kind: 'choice',
        label: { en: 'Turn', hi: 'घुमाएँ' },
        options: [
          option('90', 'Turn right', 'दाईं ओर घुमाएँ'),
          option('180', 'Turn upside down', 'उल्टा करें'),
          option('270', 'Turn left', 'बाईं ओर घुमाएँ'),
          option('0', 'Do not turn', 'न घुमाएँ'),
        ],
        standard: '90',
      },
      {
        key: 'mirror',
        kind: 'choice',
        label: { en: 'Mirror', hi: 'पलटें' },
        options: [
          option('none', 'Do not mirror', 'न पलटें'),
          option('x', 'Mirror left to right', 'बाएँ से दाएँ पलटें'),
          option('y', 'Mirror top to bottom', 'ऊपर से नीचे पलटें'),
        ],
        standard: 'none',
      },
    ],
  },
  strip: { takes: 'image', fields: [] },
  filters: {
    takes: 'image',
    fields: [
      {
        key: 'look',
        kind: 'choice',
        label: { en: 'Filter', hi: 'फ़िल्टर' },
        options: [
          option('grayscale', 'Black and white', 'ब्लैक एंड व्हाइट'),
          option('sepia', 'Old photo (sepia)', 'पुरानी फ़ोटो (सीपिया)'),
          option('sharpen', 'Sharper', 'ज़्यादा साफ़'),
          option('vignette', 'Dark edges', 'गहरे किनारे'),
          option('grain', 'Film grain', 'फ़िल्म जैसे दाने'),
          option('blur', 'Blur', 'धुंधला'),
          option('sketch', 'Pencil sketch', 'पेंसिल स्केच'),
          option('threshold', 'Black and white only, for scans', 'सिर्फ़ काला और सफ़ेद, स्कैन के लिए'),
        ],
        standard: 'grayscale',
      },
    ],
  },
  devicemock: {
    takes: 'image',
    fields: [
      {
        key: 'backdrop',
        kind: 'choice',
        label: { en: 'Background', hi: 'बैकग्राउंड' },
        options: BACKDROPS.map(({ id, label }) => option(id, label, BACKDROP_HI[id] ?? label)),
        standard: 'indigo',
      },
      {
        key: 'chrome',
        kind: 'choice',
        label: { en: 'Window around it', hi: 'चारों ओर विंडो' },
        options: [
          option('mac-light', 'Light window', 'हल्की विंडो'),
          option('mac-dark', 'Dark window', 'गहरी विंडो'),
          option('browser', 'Browser', 'ब्राउज़र'),
          option('none', 'No window', 'विंडो नहीं'),
        ],
        standard: 'mac-light',
      },
      {
        key: 'aspect',
        kind: 'choice',
        label: { en: 'Shape', hi: 'आकृति' },
        options: [
          option('auto', 'Same as the picture', 'तस्वीर जैसी'),
          ...['16:9', '4:3', '1:1', '4:5', '9:16'].map((ratio) => same(ratio, ratio)),
        ],
        standard: 'auto',
      },
      {
        key: 'padding',
        short: { en: 'space {}', hi: 'जगह {}' },
        kind: 'number',
        label: { en: 'Space around it, 0 to 25', hi: 'चारों ओर जगह, 0 से 25' },
        min: 0,
        max: 25,
        standard: 8,
      },
    ],
  },
  'image-pdf': {
    takes: 'image',
    fields: [
      {
        key: 'page',
        kind: 'choice',
        label: { en: 'Page', hi: 'पेज' },
        options: [...PAPER, option('fit', 'Same as the picture', 'तस्वीर जितना')],
        standard: 'a4',
      },
      {
        key: 'margin',
        kind: 'choice',
        label: { en: 'Margin', hi: 'हाशिया' },
        options: [
          option('none', 'No margin', 'हाशिया नहीं'),
          option('small', 'Small margin', 'छोटा हाशिया'),
          option('medium', 'Medium margin', 'मध्यम हाशिया'),
          option('large', 'Large margin', 'बड़ा हाशिया'),
        ],
        standard: 'small',
      },
    ],
  },
  pages: {
    takes: 'pdf',
    fields: [
      {
        key: 'what',
        kind: 'choice',
        label: { en: 'What to do', hi: 'क्या करना है' },
        options: [
          option('merge', 'Join all files into one', 'सब फ़ाइलें जोड़कर एक करें'),
          option('keep', 'Keep only some pages', 'सिर्फ़ कुछ पेज रखें'),
          option('remove', 'Take some pages out', 'कुछ पेज हटाएँ'),
          option('split', 'One file for each page', 'हर पेज की अलग फ़ाइल'),
        ],
        standard: 'merge',
      },
      {
        key: 'range',
        short: { en: 'pages {}', hi: 'पेज {}' },
        kind: 'text',
        limit: 120,
        label: { en: 'Pages', hi: 'पेज' },
        hint: { en: 'Such as 1-3,5', hi: 'जैसे 1-3,5' },
        placeholder: '1-3,5',
        standard: '1',
        when: is('what', 'keep', 'remove'),
      },
    ],
  },
  pdfpages: {
    takes: 'pdf',
    fields: [
      {
        key: 'what',
        kind: 'choice',
        label: { en: 'What to do', hi: 'क्या करना है' },
        options: [
          option('nup', 'Several pages on one sheet', 'एक शीट पर कई पेज'),
          option('resize', 'Same paper size for all pages', 'सब पेज एक ही काग़ज़ के आकार में'),
          option('odd', 'Keep odd pages', 'विषम पेज रखें'),
          option('even', 'Keep even pages', 'सम पेज रखें'),
          option('reverse', 'Last page first', 'आख़िरी पेज पहले'),
        ],
        standard: 'nup',
      },
      {
        key: 'count',
        kind: 'choice',
        label: { en: 'Pages on each sheet', hi: 'हर शीट पर पेज' },
        options: ['2', '4', '6', '8', '9', '16'].map((count) => same(count, count)),
        standard: '2',
        when: is('what', 'nup'),
      },
      {
        key: 'paper',
        kind: 'choice',
        label: { en: 'Paper', hi: 'काग़ज़' },
        options: PAPER,
        standard: 'a4',
        when: is('what', 'nup', 'resize'),
      },
    ],
  },
  stamp: {
    takes: 'pdf',
    fields: [
      {
        key: 'numbers',
        kind: 'choice',
        label: { en: 'Page numbers', hi: 'पेज नंबर' },
        options: [
          option('none', 'No page numbers', 'पेज नंबर नहीं'),
          same('n', '1'),
          same('n-of-m', '1 / 10'),
          same('page-n', 'Page 1'),
          same('page-n-of-m', 'Page 1 of 10'),
        ],
        standard: 'n-of-m',
      },
      {
        key: 'place',
        kind: 'choice',
        label: { en: 'Where', hi: 'कहाँ' },
        options: [
          option('bottom-center', 'Bottom, middle', 'नीचे, बीच में'),
          option('bottom-right', 'Bottom, right', 'नीचे, दाएँ'),
          option('bottom-left', 'Bottom, left', 'नीचे, बाएँ'),
          option('top-center', 'Top, middle', 'ऊपर, बीच में'),
          option('top-right', 'Top, right', 'ऊपर, दाएँ'),
          option('top-left', 'Top, left', 'ऊपर, बाएँ'),
        ],
        standard: 'bottom-center',
        when: (settings) => settings.numbers !== 'none',
      },
      {
        key: 'skipFirst',
        kind: 'switch',
        label: { en: 'No number on the first page', hi: 'पहले पेज पर नंबर नहीं' },
        standard: false,
        when: (settings) => settings.numbers !== 'none',
      },
      {
        key: 'mark',
        short: { en: '“{}” across the page', hi: 'पेज पर “{}”' },
        kind: 'text',
        limit: 60,
        label: { en: 'Watermark across each page', hi: 'हर पेज पर वॉटरमार्क' },
        hint: { en: 'Leave empty for none.', hi: 'न चाहिए तो खाली छोड़ें।' },
        placeholder: 'DRAFT',
        standard: '',
      },
    ],
  },
  shrink: {
    takes: 'pdf',
    fields: [
      {
        key: 'how',
        kind: 'choice',
        label: { en: 'How', hi: 'कैसे' },
        options: [
          option('pictures', 'Much smaller: pages become pictures', 'बहुत छोटी: पेज तस्वीर बन जाते हैं'),
          option('text', 'A little smaller: text stays text', 'थोड़ी छोटी: टेक्स्ट वैसा ही रहता है'),
        ],
        standard: 'pictures',
      },
      {
        key: 'detail',
        kind: 'choice',
        label: { en: 'Sharpness', hi: 'बारीकी' },
        options: [
          option('screen', 'For a screen', 'स्क्रीन के लिए'),
          option('ebook', 'For reading', 'पढ़ने के लिए'),
          option('print', 'For printing', 'प्रिंट के लिए'),
        ],
        standard: 'ebook',
        when: is('how', 'pictures'),
      },
      {
        key: 'limit',
        short: { en: 'under {} MB', hi: '{} MB से कम' },
        kind: 'number',
        decimals: true,
        optional: true,
        label: { en: 'Largest file allowed, in MB', hi: 'फ़ाइल ज़्यादा से ज़्यादा कितनी बड़ी, MB में' },
        hint: {
          en: 'If the file fits this without turning pages into pictures, the text is kept.',
          hi: 'पेज को तस्वीर बनाए बिना ही फ़ाइल इसमें आ जाए, तो टेक्स्ट वैसा ही रहता है।',
        },
        min: 0.05,
        max: 500,
        standard: '',
        when: is('how', 'pictures'),
      },
      {
        key: 'grey',
        kind: 'switch',
        label: { en: 'No colour, for smaller scans', hi: 'बिना रंग, स्कैन और छोटे करने के लिए' },
        standard: false,
        when: is('how', 'pictures'),
      },
    ],
  },
  pdflock: {
    takes: 'pdf',
    fields: [
      {
        key: 'password',
        kind: 'secret',
        label: { en: 'Password for the PDF', hi: 'PDF का पासवर्ड' },
        hint: {
          en: 'You are asked for it before each run. It is never saved.',
          hi: 'यह हर बार चलाने से पहले पूछा जाता है। इसे कभी सेव नहीं किया जाता।',
        },
      },
    ],
  },
  'pdf-images': {
    takes: 'pdf',
    fields: [
      {
        key: 'format',
        kind: 'choice',
        label: { en: 'Turn pages into', hi: 'पेज किसमें बदलें' },
        options: [JPG, PNG, WEBP],
        standard: 'jpeg',
      },
      {
        key: 'dpi',
        kind: 'choice',
        label: { en: 'Sharpness', hi: 'बारीकी' },
        options: [
          option('96', 'For a screen', 'स्क्रीन के लिए'),
          option('150', 'For reading', 'पढ़ने के लिए'),
          option('300', 'For printing', 'प्रिंट के लिए'),
        ],
        standard: '150',
      },
    ],
  },
  archive: {
    takes: 'any',
    fields: [
      {
        key: 'name',
        short: { en: '{}.zip', hi: '{}.zip' },
        kind: 'text',
        limit: 60,
        label: { en: 'Name of the ZIP file', hi: 'ZIP फ़ाइल का नाम' },
        placeholder: 'files',
        standard: 'files',
      },
    ],
  },
}

/** Null when this step has to be done by hand. */
export function jobFor(toolId: string): StepJob | null {
  // The id comes from storage, a file or a link.
  if (Object.hasOwn(JOBS, toolId)) return JOBS[toolId]
  const moved = MOVED_IDS[toolId]
  return moved && Object.hasOwn(JOBS, moved) ? JOBS[moved] : null
}

/** The number as typed in any script, or null when it is no use to this field. */
export function readNumber(field: Extract<Field, { kind: 'number' }>, value: unknown): number | '' | null {
  if (value === '' || value === null || value === undefined) return field.optional ? '' : null
  const number = typeof value === 'number' ? value : Number(plainDigits(String(value)).trim().replace(',', '.'))
  if (!Number.isFinite(number) || number < field.min || number > field.max) return null
  return field.decimals ? Math.round(number * 100) / 100 : Math.round(number)
}

/** Every setting of the step, with the standard one wherever `raw` has nothing usable. Secrets are left out. */
export function cleanSettings(job: StepJob, raw?: unknown): StepSettings {
  const given = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const clean: StepSettings = {}
  for (const field of job.fields) {
    if (field.kind === 'secret') continue
    const value = Object.hasOwn(given, field.key) ? given[field.key] : undefined
    switch (field.kind) {
      case 'choice':
        clean[field.key] = field.options.some((one) => one.value === value) ? (value as string) : field.standard
        break
      case 'number':
        clean[field.key] = value === undefined ? field.standard : (readNumber(field, value) ?? field.standard)
        break
      case 'switch':
        clean[field.key] = typeof value === 'boolean' ? value : field.standard
        break
      case 'text':
        clean[field.key] = typeof value === 'string' ? value.slice(0, field.limit) : field.standard
    }
  }
  return clean
}

export function shownFields(job: StepJob, settings: StepSettings): Field[] {
  return job.fields.filter((field) => field.when?.(settings) ?? true)
}

/** The settings in a few words, for lists: "Limit the longest side · up to 1600 px · JPG". */
export function describeSettings(job: StepJob, settings: StepSettings, language: keyof Copy): string {
  return shownFields(job, settings)
    .flatMap((field) => {
      const value = settings[field.key]
      const said = field.short?.[language].replace('{}', () => String(value)) ?? `${field.label[language]}: ${value}`
      switch (field.kind) {
        case 'choice':
          return field.options.find((one) => one.value === value)?.label[language] ?? []
        case 'number':
          return value === '' ? [] : said
        case 'switch':
          return value ? field.label[language] : []
        case 'text':
          return String(value ?? '').trim() ? said : []
        case 'secret':
          return []
      }
    })
    .join(' · ')
}
