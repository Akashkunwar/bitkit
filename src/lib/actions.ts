import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { tools, type ToolMeta } from '../registry'
import { sizedJobs, type SizedJob } from './askedSize'
import { setHandoff, suggestPath } from './handoff'
import { picturesFromClipboard } from './clipboard'
import { HI_ACTIONS } from './hiActions'
import type { Language } from './i18n'
import { install, installState } from './install'
import { jobForPath } from './jobPages'
import { useArrival } from './useHandoff'
import { THEMES, counterpart, DEFAULT_PAIR, type ThemeId, type ThemeMode } from './theme'
import { findTools, scoreTool, type Searchable } from './toolSearch'

/**
 * Things the command palette can *do*, not just navigate to.
 *
 * An action either runs immediately or hands off to a tool with a preset
 * applied, so "paste and compress to 450 KB" is one keystroke instead of four
 * clicks. Presets travel through the same handoff channel Send-to uses.
 */

export type ActionContext = {
  language: Language
  navigate: (path: string) => void
  setTheme: (mode: ThemeMode) => void
  currentTheme: ThemeId
  openCheatsheet: () => void
  notify: (message: string) => void
}

export type Action = {
  id: string
  label: string
  hint?: string
  group: string
  keywords: string
  /** Its words in Hindi, for an action made for one search. All others are in hiActions.ts. */
  hi?: { label: string; hint: string }
  run: (ctx: ActionContext) => void | Promise<void>
}

/** Presets that a tool reads out of the handoff and applies on arrival. */
export type Preset = Record<string, unknown>

const PRESET_KEY = 'bitkit-preset'

export function setPreset(toolId: string, preset: Preset): void {
  try {
    sessionStorage.setItem(PRESET_KEY, JSON.stringify({ toolId, preset }))
  } catch {
    /* private mode */
  }
}

export function takePreset(toolId: string): Preset | null {
  try {
    const raw = sessionStorage.getItem(PRESET_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { toolId: string; preset: Preset }
    if (parsed.toolId !== toolId) return null
    sessionStorage.removeItem(PRESET_KEY)
    return parsed.preset
  } catch {
    return null
  }
}

/**
 * Apply a palette preset once on arrival, including same-route navigation. A
 * page for one job, such as /compress-image-to-50kb, brings its own.
 */
export function useToolPreset(toolId: string, apply: (preset: Preset) => void): void {
  const { key, pathname } = useLocation()
  const latest = useRef(apply)
  latest.current = apply
  useEffect(() => {
    const job = jobForPath(pathname)
    if (job?.preset && job.toolId === toolId) latest.current(job.preset)
  }, [pathname, toolId])
  useArrival(() => takePreset(toolId), apply, [key, toolId])
}

function go(tool: ToolMeta, preset?: Preset) {
  return (ctx: ActionContext) => {
    if (preset) setPreset(tool.id, preset)
    ctx.navigate(tool.path)
  }
}

function toolById(id: string): ToolMeta | undefined {
  return tools.find((t) => t.id === id)
}

/** Reads the clipboard, then routes the image to a tool with a preset. */
async function pasteInto(ctx: ActionContext, toolId: string, preset?: Preset): Promise<void> {
  const tool = toolById(toolId)
  if (!tool) return
  const L = (en: string, hi: string) => (ctx.language === 'hi' ? hi : en)
  try {
    const files = await picturesFromClipboard()
    if (!files.length) {
      ctx.notify(
        L(
          'No image on the clipboard. Copy one first, then try again.',
          'क्लिपबोर्ड में कोई तस्वीर नहीं है। पहले एक कॉपी करें, फिर दोबारा कोशिश करें।',
        ),
      )
      return
    }
    if (preset) setPreset(tool.id, preset)
    setHandoff({ files, from: 'palette' })
    ctx.navigate(tool.path)
  } catch {
    ctx.notify(
      L(
        'This browser would not let BitKit read the clipboard. Paste directly into the tool instead.',
        'ब्राउज़र ने क्लिपबोर्ड पढ़ने नहीं दिया। उपकरण खोलकर सीधे वहीं पेस्ट करें।',
      ),
    )
  }
}

export function buildActions(): Action[] {
  const list: Action[] = []
  const add = (action: Action) => list.push(action)

  // --- image presets ---
  const compress = toolById('compress')
  if (compress) {
    for (const kb of [450, 300, 200, 100]) {
      add({
        id: `compress-${kb}`,
        label: `Compress an image to ${kb} KB`,
        hint: 'Resize & compress',
        group: 'Images',
        keywords: `compress resize shrink kb size ${kb} form portal upload under below less smaller than`,
        run: go(compress, { maxBytes: `${kb}kb` }),
      })
    }
    add({
      id: 'paste-compress-450',
      label: 'Paste and compress to 450 KB',
      hint: 'Reads your clipboard',
      group: 'Images',
      keywords: 'paste clipboard compress 450 form portal screenshot',
      run: (ctx) => pasteInto(ctx, 'compress', { maxBytes: '450kb' }),
    })
    add({
      id: 'paste-download',
      label: 'Paste an image and save it',
      hint: 'Clipboard download',
      group: 'Images',
      keywords: 'paste clipboard save screenshot download',
      run: (ctx) => pasteInto(ctx, 'clipboard'),
    })
  }

  const passport = toolById('passport')
  if (passport) {
    add({
      id: 'passport-sheet',
      label: 'Make a passport photo sheet',
      hint: '600×600 tiled for printing',
      group: 'Images',
      keywords: 'passport visa photo print sheet id',
      run: go(passport),
    })
  }

  const exif = toolById('exif')
  if (exif) {
    add({
      id: 'strip-metadata',
      label: 'Strip location and metadata from a photo',
      hint: 'Image metadata',
      group: 'Images',
      keywords: 'exif gps location privacy strip metadata remove',
      run: go(exif),
    })
  }

  // --- documents ---
  const shrink = toolById('shrink')
  if (shrink) {
    for (const target of ['2mb', '1mb', '500kb']) {
      add({
        id: `shrink-${target}`,
        label: `Shrink a PDF under ${target.toUpperCase()}`,
        hint: 'Compress PDF',
        group: 'Documents',
        keywords: `pdf shrink compress reduce smaller size upload limit below less than ${target}`,
        run: go(shrink, { limit: target }),
      })
    }
  }

  const markup = toolById('markup')
  if (markup) {
    add({
      id: 'markup-screenshot',
      label: 'Mark up a screenshot',
      hint: 'Arrows, numbers, blur',
      group: 'Images',
      keywords: 'annotate markup arrow blur pixelate screenshot',
      run: go(markup),
    })
  }

  const media = toolById('media')
  if (media) {
    add({
      id: 'video-gif',
      label: 'Turn a short video into a GIF',
      hint: 'First 8 seconds',
      group: 'Images',
      keywords: 'gif video silent clip mute',
      run: go(media),
    })
  }

  const compare = toolById('compare')
  if (compare) {
    add({
      id: 'compare-pdf',
      label: 'Compare two PDFs',
      hint: 'Page by page',
      group: 'Documents',
      keywords: 'compare diff pdf version redline',
      run: go(compare),
    })
  }

  const pdf = toolById('pdf')
  if (pdf) {
    add({
      id: 'redact-pdf',
      label: 'Redact a PDF so the text is gone',
      hint: 'PDF editor',
      group: 'Documents',
      keywords: 'redact black out remove text pdf permanent',
      run: go(pdf),
    })
  }

  const pages = toolById('pages')
  if (pages) {
    add({
      id: 'merge-pdfs',
      label: 'Merge several PDFs into one',
      hint: 'PDF merge & split',
      group: 'Documents',
      keywords: 'merge combine join pdf together',
      run: go(pages),
    })
  }

  // --- developer ---
  const password = toolById('password')
  if (password) {
    add({
      id: 'password-strong',
      label: 'Generate a strong password',
      group: 'Developer',
      keywords: 'password generate random secure strong',
      run: go(password, { mode: 'password', length: 24 }),
    })
    add({
      id: 'uuid',
      label: 'Generate a UUID',
      hint: 'Password generator',
      group: 'Developer',
      keywords: 'uuid guid identifier random token',
      run: go(password, { mode: 'token', tokenFormat: 'uuid' }),
    })
  }

  const incomeTax = toolById('incometax')
  if (incomeTax) {
    add({
      id: 'income-tax',
      label: 'Compare old and new income-tax regimes',
      hint: 'Tax year 2026-27 or 2025-26',
      group: 'Daily',
      keywords: 'income tax hra regime salary india',
      run: go(incomeTax, {}),
    })
  }

  const finance = toolById('finance')
  if (finance) {
    add({
      id: 'finance-xirr',
      label: 'XIRR calculator',
      hint: 'Yearly return from dated amounts',
      group: 'Daily',
      keywords: 'xirr irr irregular cash flow investment return mutual fund',
      run: (ctx) => ctx.navigate(`${finance.path}?mode=xirr`),
    })
  }

  const salary = toolById('salary')
  if (salary) {
    for (const [mode, label, hint, keywords] of [
      ['inhand', 'CTC to in-hand salary', 'Pay after PF and tax, India', 'take home salary payslip pf india'],
      ['gratuity', 'Gratuity calculator', 'After five years in a job, India', 'leaving job years of service india'],
    ]) {
      add({
        id: `salary-${mode}`,
        label,
        hint,
        group: 'Daily',
        keywords,
        run: (ctx) => ctx.navigate(`${salary.path}?mode=${mode}`),
      })
    }
  }

  const retirement = toolById('retirement')
  if (retirement) {
    add({
      id: 'retirement-nps',
      label: 'NPS calculator',
      hint: 'Pension and lump sum at 60',
      group: 'Daily',
      keywords: 'nps national pension system annuity lump sum india',
      run: (ctx) => ctx.navigate(`${retirement.path}?mode=nps`),
    })
  }

  // One page holds these five, so a search for one of them opens it on the right account.
  const savings = toolById('savings')
  if (savings) {
    for (const [mode, label, keywords] of [
      ['fd', 'FD calculator (fixed deposit)', 'fd fixed term deposit maturity bank interest'],
      ['rd', 'RD calculator (recurring deposit)', 'rd recurring deposit post office monthly maturity'],
      ['ppf', 'PPF calculator', 'ppf public provident fund'],
      ['epf', 'EPF calculator', 'epf pf vpf provident fund balance pension'],
      ['ssy', 'Sukanya Samriddhi calculator', 'ssy sukanya samriddhi yojana girl child'],
    ]) {
      add({
        id: `savings-${mode}`,
        label,
        hint: 'FD, RD, PPF and EPF calculator',
        group: 'Daily',
        keywords,
        run: (ctx) => ctx.navigate(`${savings.path}?mode=${mode}`),
      })
    }
  }

  const base = toolById('base')
  if (base) {
    add({
      id: 'subnet',
      label: 'Calculate an IPv4 subnet',
      hint: 'Number base',
      group: 'Developer',
      keywords: 'subnet cidr netmask ip network',
      run: go(base, { view: 'subnet' }),
    })
  }

  const json = toolById('json')
  if (json) {
    add({
      id: 'format-json',
      label: 'Format and validate JSON',
      group: 'Developer',
      keywords: 'json format pretty validate lint parse',
      run: go(json),
    })
  }

  // --- app ---
  add({
    id: 'theme-toggle',
    label: 'Switch theme',
    hint: 'Flip between light and dark',
    group: 'BitKit',
    keywords: 'change theme dark light mode appearance night toggle turn on',
    run: (ctx) => ctx.setTheme(counterpart(ctx.currentTheme, DEFAULT_PAIR)),
  })
  // Naming each theme means the palette can reach any of the five directly;
  // cycling through them to find one is not a keyboard workflow.
  for (const theme of THEMES) {
    add({
      id: `theme-${theme.id}`,
      label: `Theme: ${theme.label}`,
      hint: theme.hint,
      group: 'BitKit',
      keywords: `theme mode appearance colour color switch change turn on set ${theme.label} ${theme.appearance}`,
      run: (ctx) => ctx.setTheme(theme.id),
    })
  }
  add({
    id: 'theme-system',
    label: 'Theme: match system',
    hint: 'Follow the operating system, light and dark',
    group: 'BitKit',
    keywords: 'theme mode system auto os automatic appearance follow switch change set',
    run: (ctx) => ctx.setTheme('system'),
  })
  add({
    id: 'shortcuts',
    label: 'Show keyboard shortcuts',
    hint: 'Or press ?',
    group: 'BitKit',
    keywords: 'shortcuts keyboard keys chords help cheatsheet list',
    run: (ctx) => ctx.openCheatsheet(),
  })
  add({
    id: 'my-tools',
    label: 'Arrange pinned tools',
    hint: 'Order, folders, short names, sharing',
    group: 'BitKit',
    keywords: 'my tools pins pinned favourites favorites folders order sort nickname short name share list number keys',
    run: (ctx) => ctx.navigate('/my-tools'),
  })
  add({
    id: 'recent-results',
    label: 'Recent results',
    hint: 'Files and text kept for a day, if you switch it on',
    group: 'BitKit',
    keywords: 'recent results history last files made recover lost output',
    run: (ctx) => ctx.navigate('/recent-results'),
  })
  const settings = toolById('settings')
  if (settings) {
    add({
      id: 'install',
      label: 'Install BitKit as an app',
      hint: 'Opens in its own window, also offline',
      group: 'BitKit',
      keywords: 'install app pwa home screen desktop add dock offline phone mobile computer laptop',
      run: async (ctx) => {
        // Where the browser has no install window to open, the settings page says where its own command is.
        if (installState() === 'ready') await install()
        else ctx.navigate(`${settings.path}#install`)
      },
    })
    add({
      id: 'backup',
      label: 'Back up everything to a file',
      hint: 'Notes, pins, and settings',
      group: 'BitKit',
      keywords: 'backup back up export save data notes settings restore everything',
      run: go(settings),
    })
  }
  const pipelines = toolById('pipelines')
  if (pipelines) {
    add({
      id: 'pipelines',
      label: 'Run a saved pipeline',
      group: 'BitKit',
      keywords: 'pipeline recipe chain workflow automation steps',
      run: go(pipelines),
    })
  }

  return list
}

export const ACTIONS: Action[] = buildActions()

/** An action's words in the visitor's language. */
export function actionText(language: Language, action: Action): { label: string; hint: string } {
  const hindi = language === 'hi' ? (action.hi ?? HI_ACTIONS[action.id]) : undefined
  return hindi ?? { label: action.label, hint: action.hint ?? action.group }
}

const entries = new WeakMap<Action, Searchable>()

/** The action as the tool search sees a tool, so both forgive the same extra words. */
function entryOf(action: Action): Searchable {
  let entry = entries.get(action)
  if (!entry) {
    const hindi = HI_ACTIONS[action.id]
    entry = {
      id: action.id,
      title: action.label,
      // The hint often names the tool, which would make "PDF editor" find "Redact a PDF".
      blurb: '',
      category: '',
      keywords: [action.keywords],
      hi: hindi && { title: hindi.label, blurb: '' },
    }
    entries.set(action, entry)
  }
  return entry
}

const sizesIn = (text: string) =>
  [...text.toLowerCase().matchAll(/(\d+(?:\.\d+)?) ?(kb|mb)(?![a-z])/g)].map(([, amount, unit]) => amount + unit)

/** A button for exactly the size that was typed: "Compress an image to 35 KB". */
function sizedAction({ toolId, preset, bytes, pixels }: SizedJob): Action | null {
  const tool = toolById(toolId)
  if (!tool) return null
  const size = bytes?.shown
  const wide = pixels && `${pixels.width} × ${pixels.height} px`
  const pdf = toolId === 'shrink'
  return {
    id: `size-${toolId}`,
    label: pdf
      ? `Shrink a PDF under ${size?.replace(' ', '')}`
      : wide
        ? `Resize an image to ${wide}${size ? `, under ${size}` : ''}`
        : `Compress an image to ${size}`,
    hint: tool.title,
    hi: {
      label: pdf
        ? `PDF को ${size} से छोटा करें`
        : wide
          ? `तस्वीर को ${wide}${size ? ` और ${size} से कम` : ' की'} करें`
          : `तस्वीर को ${size} में छोटा करें`,
      hint: tool.hi?.title ?? tool.title,
    },
    group: pdf ? 'Documents' : 'Images',
    keywords: '',
    run: go(tool, preset),
  }
}

const isSized = (action: Action) => action.id.startsWith('size-')

export function searchActions(query: string, list: Action[] = ACTIONS): Action[] {
  if (!query.trim()) return []
  const sized = sizedJobs(query)
    .map(sizedAction)
    .filter((action): action is Action => !!action)
    // Some sizes have a button already.
    .map((action) => list.find(({ label }) => label === action.label) ?? action)
  const asked = sizesIn(query)
  // Someone who typed "50 KB" is not helped by a button that makes it 450.
  const fitting = list.filter((action) => {
    const offered = sizesIn(action.label)
    return !asked.length || !offered.length || offered.some((size) => asked.includes(size))
  })
  const byEntry = new Map(fitting.map((action) => [entryOf(action), action]))
  // Running the wrong action is worse than showing none, so near misses are left to the tools.
  const found = findTools([...byEntry.keys()], query)
  const others = found.close ? [] : found.tools.map((entry) => byEntry.get(entry)!)
  return [...sized, ...others.filter((action) => !sized.includes(action))]
}

/** Whether an action answers the search better than the best tool, and so belongs above it. */
export function actionLeads(action: Action, tool: Searchable | undefined, query: string): boolean {
  if (!tool || isSized(action)) return true
  // "Compress image" names no size, so the tool comes before a button for one size.
  if (sizesIn(action.label).length && !/\d/.test(query)) return false
  const typed = query.trim().toLowerCase()
  if ([action.label, HI_ACTIONS[action.id]?.label].some((label) => label?.toLowerCase().startsWith(typed))) return true
  return scoreTool(entryOf(action), query) >= scoreTool(tool, query) * 0.85
}

export function suggestForFiles(files: File[]): string {
  return suggestPath(files)
}
