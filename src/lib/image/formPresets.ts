import { plainDigits } from '../digits'
import type { FitMode, LengthUnit } from './size'

/**
 * Ready sizes for /compress. The ones for exams and ID forms are copied from the
 * notice named under `source`, on the day in `CHECKED`. Portals change them
 * without warning, so the page always says to check the current notice.
 */
export type FormPreset = {
  id: string
  group: 'limit' | 'size' | 'bank' | 'ssc' | 'upsc' | 'neet' | 'pan'
  en: string
  hi: string
  width?: number
  height?: number
  unit?: LengthUnit
  /** Dots per inch, written into the file and used for a size in cm. */
  dpi?: number
  fit?: FitMode
  /** In KB. */
  most?: number
  least?: number
  source?: string
  note?: { en: string; hi: string }
}

export const CHECKED = '2026-12-31'

const IBPS =
  'https://ibpsreg.ibps.in/bomdec25/uploads/loadpdf.php?file=k7m5p+fQ15eqydjXxsyXn5jWzst9tN%2FFppyXow%3D%3D&t=1LHArOLA2di0yczXwNDa083LmNWypw%3D%3D'
const SSC = 'https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf'
const UPSC = 'https://upsconline.nic.in/caf/assets/PDF/instruction-photo-signature-upload-upsc.pdf'
const NEET = 'https://cdnbbsr.s3waas.gov.in/s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/02/202602081576322299.pdf'
const PAN = 'https://tin.tin.proteantech.in/pan/InstructionDSC.html'

// prettier-ignore
export const FORM_PRESETS: FormPreset[] = [
  { id: '450kb-free', group: 'limit', en: 'Under 450 KB', hi: '450 KB से कम', most: 450 },
  { id: '300kb-free', group: 'limit', en: 'Under 300 KB', hi: '300 KB से कम', most: 300 },
  { id: '100kb-free', group: 'limit', en: 'Under 100 KB', hi: '100 KB से कम', most: 100 },
  { id: '2mb-free', group: 'limit', en: 'Under 2 MB', hi: '2 MB से कम', most: 2048 },
  { id: '450sq', group: 'size', en: '450 × 450 pixels, 450 KB', hi: '450 × 450 पिक्सेल, 450 KB', width: 450, height: 450, most: 450, fit: 'cover' },
  { id: '200-50kb', group: 'size', en: '200 × 200 pixels, 50 KB', hi: '200 × 200 पिक्सेल, 50 KB', width: 200, height: 200, most: 50, fit: 'cover' },
  { id: 'passport', group: 'size', en: 'Square photo, 600 × 600 pixels', hi: 'चौकोर फ़ोटो, 600 × 600 पिक्सेल', width: 600, height: 600, fit: 'cover' },
  { id: '40sq', group: 'size', en: 'Icon, 40 × 40 pixels', hi: 'आइकन, 40 × 40 पिक्सेल', width: 40, height: 40, fit: 'cover' },
  { id: 'bank-photo', group: 'bank', en: 'Photo, 200 × 230 pixels, 20 to 50 KB', hi: 'फ़ोटो, 200 × 230 पिक्सेल, 20 से 50 KB', width: 200, height: 230, fit: 'cover', least: 20, most: 50, source: IBPS },
  { id: 'bank-sign', group: 'bank', en: 'Signature, 140 × 60 pixels, 10 to 20 KB', hi: 'हस्ताक्षर, 140 × 60 पिक्सेल, 10 से 20 KB', width: 140, height: 60, fit: 'pad', least: 10, most: 20, source: IBPS },
  { id: 'bank-thumb', group: 'bank', en: 'Thumb impression, 240 × 240 pixels, 20 to 50 KB', hi: 'अँगूठे का निशान, 240 × 240 पिक्सेल, 20 से 50 KB', width: 240, height: 240, dpi: 200, fit: 'pad', least: 20, most: 50, source: IBPS },
  { id: 'bank-declaration', group: 'bank', en: 'Handwritten declaration, 800 × 400 pixels, 50 to 100 KB', hi: 'हाथ से लिखी घोषणा, 800 × 400 पिक्सेल, 50 से 100 KB', width: 800, height: 400, dpi: 200, fit: 'pad', least: 50, most: 100, source: IBPS },
  { id: 'ssc-sign', group: 'ssc', en: 'Signature, 6 × 2 cm, 10 to 20 KB', hi: 'हस्ताक्षर, 6 × 2 cm, 10 से 20 KB', width: 6, height: 2, unit: 'cm', dpi: 200, fit: 'pad', least: 10, most: 20, source: SSC, note: { en: 'SSC takes the photo live with your camera, so only the signature is uploaded.', hi: 'SSC फ़ोटो आपके कैमरे से उसी समय लेता है, इसलिए सिर्फ़ हस्ताक्षर अपलोड होता है।' } },
  { id: 'upsc-photo', group: 'upsc', en: 'Photo, 20 to 200 KB', hi: 'फ़ोटो, 20 से 200 KB', least: 20, most: 200, source: UPSC, note: { en: 'Crop the photo first: the face has to fill three quarters of it.', hi: 'पहले फ़ोटो काट लें: चेहरा उसके तीन चौथाई हिस्से में होना चाहिए।' } },
  { id: 'upsc-sign', group: 'upsc', en: 'Three signatures, 500 × 500 pixels, 20 to 100 KB', hi: 'तीन हस्ताक्षर, 500 × 500 पिक्सेल, 20 से 100 KB', width: 500, height: 500, fit: 'pad', least: 20, most: 100, source: UPSC, note: { en: 'UPSC wants three signatures, one below the other, in one picture.', hi: 'UPSC को एक ही तस्वीर में एक के नीचे एक तीन हस्ताक्षर चाहिए।' } },
  { id: 'neet-photo', group: 'neet', en: 'Photo, 10 to 200 KB', hi: 'फ़ोटो, 10 से 200 KB', least: 10, most: 200, source: NEET },
  { id: 'neet-sign', group: 'neet', en: 'Signature, 10 to 100 KB', hi: 'हस्ताक्षर, 10 से 100 KB', least: 10, most: 100, source: NEET },
  { id: 'pan-photo', group: 'pan', en: 'Photo, 2.5 × 3.5 cm, up to 20 KB', hi: 'फ़ोटो, 2.5 × 3.5 cm, 20 KB तक', width: 2.5, height: 3.5, unit: 'cm', dpi: 200, fit: 'cover', most: 20, source: PAN },
  { id: 'pan-sign', group: 'pan', en: 'Signature, 4.5 × 2 cm, up to 10 KB', hi: 'हस्ताक्षर, 4.5 × 2 cm, 10 KB तक', width: 4.5, height: 2, unit: 'cm', dpi: 200, fit: 'pad', most: 10, source: PAN },
]

export const PRESET_GROUPS: Record<FormPreset['group'], { en: string; hi: string }> = {
  limit: { en: 'File size only', hi: 'सिर्फ़ फ़ाइल का आकार' },
  size: { en: 'Exact size', hi: 'तय आकार' },
  bank: { en: 'Bank exams (IBPS, RBI)', hi: 'बैंक परीक्षाएँ (IBPS, RBI)' },
  ssc: { en: 'SSC (CGL)', hi: 'SSC (CGL)' },
  upsc: { en: 'UPSC', hi: 'UPSC' },
  neet: { en: 'NEET (UG)', hi: 'NEET (UG)' },
  pan: { en: 'PAN card (Protean)', hi: 'पैन कार्ड (Protean)' },
}

const SIZE = /^(\d+(?:\.\d+)?)(b|kb|mb|gb|k|m)?$/
const POWER: Record<string, number> = { b: 0, k: 1, kb: 1, m: 2, mb: 2, gb: 3 }

/**
 * A size as typed: "50kb", "1.5 MB", or a bare "50", which means KB. Some
 * portals count a KB as 1,000 bytes and others as 1,024, so a largest size uses
 * the smaller of the two and a smallest size the larger. Null for no size at all.
 */
export function typedBytes(text: string, side: 'most' | 'least'): number | null {
  const match = SIZE.exec(plainDigits(text).toLowerCase().replace(/\s+/g, '').replace(',', '.'))
  if (!match || !Number(match[1])) return null
  const step = side === 'most' ? 1000 : 1024
  const size = Number(match[1]) * step ** POWER[match[2] ?? 'kb']
  return side === 'most' ? Math.floor(size) : Math.ceil(size)
}
