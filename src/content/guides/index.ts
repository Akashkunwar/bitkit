/**
 * The guides, in the order /guides lists them. A new guide needs its file here
 * and an entry with its address, title and description in src/lib/sitePages.ts.
 */
import { hideDetails } from './hideDetails'
import { mergePdfs } from './mergePdfs'
import { paperToPdf } from './paperToPdf'
import { passportPhoto } from './passportPhoto'
import { passwordPdf } from './passwordPdf'
import { pdfToWord } from './pdfToWord'
import { photoForForm } from './photoForForm'
import { photoLocation } from './photoLocation'
import { shrinkPdfGuide } from './shrinkPdf'
import { signPdf } from './signPdf'
import type { Guide } from './types'

export const GUIDES: Guide[] = [
  photoForForm,
  mergePdfs,
  shrinkPdfGuide,
  signPdf,
  photoLocation,
  hideDetails,
  passportPhoto,
  paperToPdf,
  passwordPdf,
  pdfToWord,
]
