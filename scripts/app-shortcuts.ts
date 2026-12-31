/** What a long press on the installed app's icon offers. scripts/prerender.ts draws the icons. */
export const APP_SHORTCUTS: { path: string; toolId: string; name: string; short: string }[] = [
  { path: '/compress', toolId: 'compress', name: 'Compress a photo', short: 'Compress photo' },
  { path: '/jpg-to-pdf', toolId: 'image-pdf', name: 'Photos to PDF', short: 'Photos to PDF' },
  { path: '/merge-pdf', toolId: 'pages', name: 'Merge PDF files', short: 'Merge PDF' },
  { path: '/qr', toolId: 'qr', name: 'Make a QR code', short: 'QR code' },
  { path: '/notes', toolId: 'notes', name: 'Local notes', short: 'Notes' },
]

export const shortcutIcon = (path: string) => `shortcuts${path}.png`

/** Taken by scripts/take-screenshots.mjs, and shown when the browser offers to install the app. */
export const SCREENSHOTS: { file: string; form: 'narrow' | 'wide'; label: string }[] = [
  { file: 'phone-home', form: 'narrow', label: 'All tools on one page' },
  { file: 'phone-photo', form: 'narrow', label: 'Make a photo fit a size limit' },
  { file: 'phone-pdf', form: 'narrow', label: 'Write on a PDF and put its pages in order' },
  { file: 'computer-home', form: 'wide', label: 'All tools on one page' },
  { file: 'computer-pdf', form: 'wide', label: 'Write on a PDF and put its pages in order' },
]

export const SCREEN_SIZE = { narrow: { width: 780, height: 1688 }, wide: { width: 1280, height: 800 } }
