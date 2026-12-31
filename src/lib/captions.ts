/**
 * Subtitles and lyrics: reading, writing, timing and editing.
 *
 * Reads SubRip, WebVTT, ASS and SSA, SBV and LRC. Text keeps the few tags both SubRip and WebVTT use (<i>, <b>, <u>);
 * everything a format cannot carry is turned into plain words when it is written.
 */

export type Cue = {
  start: number
  end: number
  text: string
  /** WebVTT placement, such as "line:10% align:start". Only written back to WebVTT. */
  settings?: string
}

export type CaptionFormat = 'srt' | 'vtt' | 'ass' | 'sbv' | 'lrc'

export type CaptionFile = {
  format: CaptionFormat
  cues: Cue[]
  /** Line numbers (from 1) of subtitles left out because their time could not be read. */
  badLines: number[]
}

/** `code` lets a screen word the message in the visitor's language. */
export class CaptionError extends Error {
  constructor(
    readonly code: 'empty' | 'shift' | 'points' | 'rate',
    message: string,
  ) {
    super(message)
    this.name = 'CaptionError'
  }
}

/* ------------------------------------------------------------------ time */

const CLOCK = String.raw`(?:(\d{1,3}):)?(\d{1,3}):(\d{1,2})(?:[,.](\d{1,9}))?`
const TIME_LINE = new RegExp(String.raw`^\s*${CLOCK}\s*-->\s*${CLOCK}(?:\s+(.*))?$`)
const SBV_LINE = /^\s*(\d{1,3}):(\d{1,2}):(\d{1,2})[.,](\d{1,3})\s*,\s*(\d{1,3}):(\d{1,2}):(\d{1,2})[.,](\d{1,3})\s*$/
const LRC_STAMP = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/

function toSeconds(h: string | undefined, m: string, s: string, fraction: string | undefined): number {
  return Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s) + (fraction ? Number(`0.${fraction}`) : 0)
}

/** A typed time: "75.5", "1:15.5" or "0:01:15,500". Null when it is not one. */
export function parseClock(value: string): number | null {
  const text = value.trim()
  if (/^\d+(?:[.,]\d+)?$/.test(text)) return Number(text.replace(',', '.'))
  const match = text.match(new RegExp(`^${CLOCK}$`))
  return match ? toSeconds(match[1], match[2], match[3], match[4]) : null
}

function stamp(seconds: number, decimal: ',' | '.', hourDigits = 2): string {
  const ms = Math.round(Math.max(0, seconds) * 1000)
  const pad = (value: number, width = 2) => String(value).padStart(width, '0')
  const hours = Math.floor(ms / 3_600_000)
  const minutes = Math.floor((ms % 3_600_000) / 60_000)
  const secs = Math.floor((ms % 60_000) / 1000)
  return `${pad(hours, hourDigits)}:${pad(minutes)}:${pad(secs)}${decimal}${pad(ms % 1000, 3)}`
}

/** "1:15.500", with hours only when there are any. Reads back through `parseClock`. */
export function showClock(seconds: number, digits = 3): string {
  const scale = 10 ** digits
  const units = Math.round(Math.max(0, seconds) * scale)
  const whole = Math.floor(units / scale)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const pad = (value: number) => String(value).padStart(2, '0')
  const fraction = digits ? `.${String(units % scale).padStart(digits, '0')}` : ''
  return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(whole % 60)}${fraction}`
}

/* --------------------------------------------------------------- reading */

const splitLines = (input: string) => input.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)

const VTT_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: '\u00a0',
  lrm: '\u200e',
  rlm: '\u200f',
}

function tidyText(lines: string[]): string {
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
}

/**
 * SubRip and WebVTT. A number or a cue name is only ever the line directly above the time line, so a subtitle that
 * reads "2024" is kept.
 */
function readTimed(lines: string[], vtt: boolean): Omit<CaptionFile, 'format'> {
  const cues: Cue[] = []
  const badLines: number[] = []
  const times: number[] = []
  lines.forEach((line, i) => {
    if (!line.includes('-->')) return
    if (TIME_LINE.test(line)) times.push(i)
    // A line such as "00:01 --> soon" is a broken time; an arrow inside a sentence is not.
    else if (/^\s*\d[\d:.,]*\s*-->|-->\s*\d[\d:.,]*\s*$/.test(line)) {
      times.push(i)
      badLines.push(i + 1)
    }
  })
  /** The first line that belongs to the cue whose time is on line `at`: its number or name when it has one. */
  const opens = (at: number, floor: number) => {
    const above = at - 1
    if (above < floor) return at
    const label = lines[above].trim()
    if (!label) return at
    if (/^\d+$/.test(label)) return above
    return vtt && (above === floor || !lines[above - 1].trim()) ? above : at
  }
  times.forEach((at, k) => {
    if (badLines.includes(at + 1)) return
    const last = k + 1 < times.length ? opens(times[k + 1], at + 1) : lines.length
    let body = lines.slice(at + 1, last)
    if (vtt) {
      // A blank line ends a WebVTT cue. What follows is a note, a style block or a stray line.
      const blank = body.findIndex((line) => !line.trim())
      if (blank >= 0) body = body.slice(0, blank)
    }
    let text = tidyText(body)
    if (vtt) text = text.replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name: string) => VTT_ENTITIES[name])
    if (!text) return
    const m = lines[at].match(TIME_LINE)!
    const start = toSeconds(m[1], m[2], m[3], m[4])
    const end = toSeconds(m[5], m[6], m[7], m[8])
    const settings = vtt && m[9]?.trim() ? m[9].trim() : undefined
    cues.push({ start, end: Math.max(start, end), text, ...(settings ? { settings } : {}) })
  })
  return { cues, badLines }
}

/** Override codes such as {\i1} become the tags other formats know; the rest are dropped. */
function assText(raw: string): string {
  let out = ''
  let drawing = false
  const open: string[] = []
  const close = (tag: string) => {
    const at = open.lastIndexOf(tag)
    if (at < 0) return
    // Keep the nesting valid when codes end in a different order.
    const later = open.splice(at).slice(1)
    out +=
      [...later]
        .reverse()
        .map((t) => `</${t}>`)
        .join('') +
      `</${tag}>` +
      later.map((t) => `<${t}>`).join('')
    open.push(...later)
  }
  for (const part of raw.split(/(\{[^}]*\})/)) {
    if (part.startsWith('{') && part.endsWith('}')) {
      for (const code of part.matchAll(/\\(p|i|b|u|r)(\d*)(?![a-z])/g)) {
        const [, name, value] = code
        if (name === 'p') drawing = Number(value || 0) > 0
        else if (name === 'r') [...open].reverse().forEach(close)
        else if (Number(value || 0) > 0) {
          if (!open.includes(name)) {
            open.push(name)
            out += `<${name}>`
          }
        } else close(name)
      }
    } else if (!drawing) out += part
  }
  ;[...open].reverse().forEach(close)
  return tidyText(
    out
      .replace(/\\h/g, ' ')
      .replace(/\\[Nn]/g, '\n')
      .replace(/<([ibu])>(\s*)<\/\1>/g, '$2')
      .split('\n'),
  )
}

function readAss(lines: string[]): Omit<CaptionFile, 'format'> {
  const cues: Cue[] = []
  const badLines: number[] = []
  let events = false
  let fields = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text']
  lines.forEach((line, i) => {
    const section = line.match(/^\s*\[(.+)\]\s*$/)
    if (section) {
      events = section[1].trim().toLowerCase() === 'events'
      return
    }
    if (!events) return
    const row = line.match(/^\s*(Format|Dialogue)\s*:\s*(.*)$/i)
    if (!row) return
    if (row[1].toLowerCase() === 'format') {
      fields = row[2].split(',').map((name) => name.trim().toLowerCase())
      return
    }
    // The text comes last and may hold commas of its own.
    const parts = row[2].split(',')
    const values = [...parts.slice(0, fields.length - 1), parts.slice(fields.length - 1).join(',')]
    const field = (name: string) => values[fields.indexOf(name)] ?? ''
    const start = parseClock(field('start'))
    const end = parseClock(field('end'))
    if (start === null || end === null) {
      badLines.push(i + 1)
      return
    }
    const text = assText(field('text'))
    if (text) cues.push({ start, end: Math.max(start, end), text })
  })
  return { cues: sortCues(cues), badLines }
}

function readSbv(lines: string[]): Omit<CaptionFile, 'format'> {
  const cues: Cue[] = []
  const at = lines.flatMap((line, i) => (SBV_LINE.test(line) ? [i] : []))
  at.forEach((row, k) => {
    const m = lines[row].match(SBV_LINE)!
    const text = tidyText(
      lines
        .slice(row + 1, at[k + 1] ?? lines.length)
        .join('\n')
        .replaceAll('[br]', '\n')
        .split('\n'),
    )
    const start = toSeconds(m[1], m[2], m[3], m[4])
    if (text) cues.push({ start, end: Math.max(start, toSeconds(m[5], m[6], m[7], m[8])), text })
  })
  return { cues, badLines: [] }
}

/** How long the last lyric line, or one before a long gap, stays up. LRC only stores when a line starts. */
const LYRIC_HOLD = 5

function readLrc(lines: string[]): Omit<CaptionFile, 'format'> {
  const marks: { start: number; text: string }[] = []
  let offset = 0
  for (const line of lines) {
    const shift = line.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/i)
    // A positive offset makes the lyrics appear sooner.
    if (shift) offset = Number(shift[1]) / 1000
    let rest = line
    const starts: number[] = []
    for (let m = rest.match(LRC_STAMP); m; m = rest.match(LRC_STAMP)) {
      starts.push(toSeconds(undefined, m[1], m[2], m[3]))
      rest = rest.slice(m[0].length)
    }
    const text = rest
      .replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    for (const start of starts) marks.push({ start, text })
  }
  marks.sort((a, b) => a.start - b.start)
  const cues = marks.flatMap(({ start, text }, i) => {
    if (!text) return []
    const next = marks.slice(i + 1).find((mark) => mark.start > start)
    return [{ start, end: next ? next.start : start + LYRIC_HOLD, text }]
  })
  return { cues: offset ? shiftCues(cues, -offset) : cues, badLines: [] }
}

export function captionFormat(input: string, name = ''): CaptionFormat {
  const ext = name.toLowerCase().match(/\.(srt|vtt|ass|ssa|sbv|lrc)$/)?.[1]
  const text = input.replace(/^\uFEFF/, '').trimStart()
  // What the text is wins over what the file is called.
  if (/^WEBVTT(?:[ \t\r\n]|$)/.test(text)) return 'vtt'
  if (/^\s*\[(?:Script Info|Events|V4\+? Styles)\]/im.test(text) && /^\s*Dialogue\s*:/im.test(text)) return 'ass'
  const lines = splitLines(text)
  if (lines.some((line) => TIME_LINE.test(line))) {
    if (ext === 'vtt') return 'vtt'
    // Without its header, a pasted WebVTT piece is still told apart by its decimal points.
    const first = lines.find((line) => TIME_LINE.test(line))!
    return ext !== 'srt' && !first.includes(',') && first.includes('.') ? 'vtt' : 'srt'
  }
  if (lines.some((line) => SBV_LINE.test(line))) return 'sbv'
  if (lines.some((line) => LRC_STAMP.test(line))) return 'lrc'
  return ext === 'ssa' ? 'ass' : ((ext as CaptionFormat | undefined) ?? 'srt')
}

/** Reads any supported file. Throws a CaptionError when there is not one subtitle in it. */
export function readCaptions(input: string, name = ''): CaptionFile {
  const format = captionFormat(input, name)
  const lines = splitLines(input)
  const read =
    format === 'ass'
      ? readAss(lines)
      : format === 'sbv'
        ? readSbv(lines)
        : format === 'lrc'
          ? readLrc(lines)
          : readTimed(lines, format === 'vtt')
  if (!read.cues.length) {
    throw new CaptionError(
      'empty',
      'No subtitles in that text. Each one needs a time line, like 00:00:01,000 --> 00:00:03,000.',
    )
  }
  return { format, ...read }
}

export function parseCaptions(input: string, name = ''): Cue[] {
  return readCaptions(input, name).cues
}

export const parseSrt = (input: string): Cue[] => parseCaptions(input)
export const parseVtt = (input: string): Cue[] => parseCaptions(input, 'captions.vtt')

/** The words on screen at a moment. Overlapping subtitles are shown together, in order. */
export function cueAt(cues: Cue[], time: number): string {
  return cues
    .filter((cue) => time >= cue.start && time < cue.end)
    .map((cue) => cue.text)
    .join('\n')
}

/* --------------------------------------------------------------- writing */

const SHARED_TAG = /^<\/?[ibu]>$/i

/** Removes every tag and code, leaving the words. */
export function plainText(text: string): string {
  return tidyText(speakerNames(text).replace(MARKUP, '').split('\n'))
}

const MARKUP = /<\/?(?:[ibu]|c|v|lang|ruby|rt|font)(?:[.\s][^>]*)?>|<\d{1,3}:\d{2}(?::\d{2})?\.\d{3}>|\{\\[^}]*\}/gi

/** <v Asha>Hello</v> becomes "Asha: Hello". */
function speakerNames(text: string): string {
  return text.replace(/<v(?:\.[^\s>]*)?\s+([^>]+)>/gi, (_, name: string) => `${name.trim()}: `)
}

function srtText(text: string): string {
  return tidyText(
    speakerNames(text)
      .replace(MARKUP, (tag) => (SHARED_TAG.test(tag) || /^<\/?font|^\{/i.test(tag) ? tag : ''))
      .split('\n'),
  )
}

function vttText(text: string): string {
  const parts = text.split(MARKUP)
  const tags = [...text.matchAll(MARKUP)].map(([tag]) => (/^<\/?font|^\{/i.test(tag) ? '' : tag))
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return tidyText(
    parts
      .map((part, i) => escape(part) + (tags[i] ?? ''))
      .join('')
      .split('\n'),
  )
}

export function formatSrt(cues: Cue[]): string {
  return (
    cues
      .map((cue, index) => `${index + 1}\n${stamp(cue.start, ',')} --> ${stamp(cue.end, ',')}\n${srtText(cue.text)}`)
      .join('\n\n') + '\n'
  )
}

export function formatVtt(cues: Cue[]): string {
  const body = cues
    .map((cue) => {
      const place = cue.settings ? ` ${cue.settings}` : ''
      return `${stamp(cue.start, '.')} --> ${stamp(cue.end, '.')}${place}\n${vttText(cue.text)}`
    })
    .join('\n\n')
  return `WEBVTT\n\n${body}\n`
}

export function formatSbv(cues: Cue[]): string {
  return (
    cues.map((cue) => `${stamp(cue.start, '.', 1)},${stamp(cue.end, '.', 1)}\n${plainText(cue.text)}`).join('\n\n') +
    '\n'
  )
}

/** A pause this long gets an empty line, so a player clears the last lyric instead of leaving it up. */
const LYRIC_GAP = 2

export function formatLrc(cues: Cue[]): string {
  const at = (seconds: number) => {
    const hundredths = Math.round(Math.max(0, seconds) * 100)
    const pad = (value: number) => String(value).padStart(2, '0')
    return `[${pad(Math.floor(hundredths / 6000))}:${pad(Math.floor((hundredths % 6000) / 100))}.${pad(hundredths % 100)}]`
  }
  const lines: string[] = []
  const sorted = sortCues(cues)
  sorted.forEach((cue, i) => {
    lines.push(`${at(cue.start)}${plainText(cue.text).replaceAll('\n', ' ')}`)
    const next = sorted[i + 1]
    if (!next || next.start - cue.end >= LYRIC_GAP) lines.push(at(cue.end))
  })
  return lines.join('\n') + '\n'
}

/** A pause this long starts a new paragraph in a transcript. */
const PARAGRAPH_GAP = 2.5

export type Paragraph = { start: number; text: string }

/** Subtitles as reading text: broken lines are joined, and long pauses or many sentences start a paragraph. */
export function paragraphs(cues: Cue[]): Paragraph[] {
  const out: Paragraph[] = []
  let end = -Infinity
  for (const cue of sortCues(cues)) {
    const text = plainText(cue.text).replaceAll('\n', ' ')
    if (!text) continue
    const last = out[out.length - 1]
    const full = last && last.text.length > 500 && /[.!?।॥…。！？]["”’)]?$/.test(last.text)
    if (!last || full || cue.start - end >= PARAGRAPH_GAP) out.push({ start: cue.start, text })
    else last.text += ` ${text}`
    end = Math.max(end, cue.end)
  }
  return out
}

/** Plain text. With times, one line for each subtitle; without, paragraphs. */
export function formatTranscript(cues: Cue[], times = false): string {
  const lines = times
    ? sortCues(cues).map((cue) => `[${showClock(cue.start, 0)}] ${plainText(cue.text).replaceAll('\n', ' ')}`)
    : paragraphs(cues).map((part) => part.text)
  return lines.join(times ? '\n' : '\n\n') + '\n'
}

/* ---------------------------------------------------------------- timing */

/** Rates as fractions: 23.976 is really 24000/1001, and over two hours the difference shows. */
export const FRAME_RATES = [
  { id: '23.976', value: 24000 / 1001 },
  { id: '24', value: 24 },
  { id: '25', value: 25 },
  { id: '29.97', value: 30000 / 1001 },
  { id: '30', value: 30 },
] as const

function retime(cues: Cue[], change: (seconds: number) => number): Cue[] {
  return cues.map((cue) => {
    const start = Math.max(0, change(cue.start))
    return { ...cue, start, end: Math.max(start, change(cue.end)) }
  })
}

export function shiftCues(cues: Cue[], deltaSeconds: number): Cue[] {
  if (!Number.isFinite(deltaSeconds)) throw new CaptionError('shift', 'Enter a shift in seconds.')
  return retime(cues, (t) => t + deltaSeconds)
}

export type SyncPoint = { from: number; to: number }

/** Stretches the times so two chosen moments land where they should. Everything between moves in proportion. */
export function twoPointSync(cues: Cue[], a: SyncPoint, b: SyncPoint): Cue[] {
  const scale = (b.to - a.to) / (b.from - a.from)
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new CaptionError('points', 'The second line must come after the first, both now and in the corrected times.')
  }
  return retime(cues, (t) => a.to + (t - a.from) * scale)
}

/** For subtitles made for a video of one frame rate, used with a copy that runs at another. */
export function changeFrameRate(cues: Cue[], madeFor: number, plays: number): Cue[] {
  if (!(madeFor > 0) || !(plays > 0)) throw new CaptionError('rate', 'Choose a frame rate above zero.')
  return retime(cues, (t) => (t * madeFor) / plays)
}

/* --------------------------------------------------------------- editing */

export function sortCues(cues: Cue[]): Cue[] {
  return [...cues].sort((a, b) => a.start - b.start || a.end - b.end)
}

export function mergeCues(first: Cue[], second: Cue[]): Cue[] {
  return sortCues([...first, ...second])
}

/**
 * Cuts one subtitle in two at a place in its text. The time is divided by how much text each half has, or at `time`
 * when that falls inside the subtitle.
 */
export function splitCue(cues: Cue[], index: number, at?: number, time?: number): Cue[] {
  const cue = cues[index]
  if (!cue) return cues
  const middle = () => {
    const half = cue.text.length / 2
    const breaks = [...cue.text.matchAll(/\s/g)].map((m) => m.index)
    return breaks.length ? breaks.reduce((a, b) => (Math.abs(b - half) < Math.abs(a - half) ? b : a)) : Math.ceil(half)
  }
  const cut = at !== undefined && at > 0 && at < cue.text.length ? at : middle()
  const left = cue.text.slice(0, cut).trim()
  const right = cue.text.slice(cut).trim()
  if (!left || !right) return cues
  const share = plainText(left).length / Math.max(1, plainText(left).length + plainText(right).length)
  const inside = time !== undefined && time > cue.start + 0.05 && time < cue.end - 0.05
  const moment = inside ? time : cue.start + (cue.end - cue.start) * share
  return [
    ...cues.slice(0, index),
    { ...cue, end: moment, text: left },
    { ...cue, start: moment, text: right },
    ...cues.slice(index + 1),
  ]
}

/** Joins a subtitle with the one after it. */
export function joinNext(cues: Cue[], index: number): Cue[] {
  const a = cues[index]
  const b = cues[index + 1]
  if (!a || !b) return cues
  const joined = { ...a, end: Math.max(a.end, b.end), text: [a.text, b.text].filter(Boolean).join('\n') }
  return [...cues.slice(0, index), joined, ...cues.slice(index + 2)]
}

/** Ends a subtitle when the next one starts, where the two would otherwise be on screen together. */
export function fixOverlaps(cues: Cue[]): Cue[] {
  const sorted = sortCues(cues)
  return sorted.map((cue, i) => {
    const next = sorted[i + 1]
    // Two lines that start together are meant to be seen together.
    return next && cue.end > next.start && next.start > cue.start ? { ...cue, end: next.start } : cue
  })
}

/** Room for a new subtitle after `index`: up to two seconds, without running into the next one. */
export function insertAfter(cues: Cue[], index: number, text = ''): Cue[] {
  const before = cues[index]
  const next = cues[index + 1]
  const start = before ? before.end : 0
  const end = next && next.start > start ? Math.min(start + 2, next.start) : start + 2
  return [...cues.slice(0, index + 1), { start, end, text }, ...cues.slice(index + 1)]
}

export type CleanOptions = {
  /** <i>, <font …>, {\an8} and the like. */
  tags: boolean
  /** [door slams], (laughs), and lines of music notes. */
  sounds: boolean
  /** "ASHA:" at the start of a line. */
  speakers: boolean
}

const SOUND = /\[[^\][]*\]|\([^()]*\)|（[^（）]*）|【[^【】]*】/g

/** Drops what is not spoken. A subtitle with nothing left is removed. */
export function cleanCues(cues: Cue[], options: CleanOptions): Cue[] {
  return cues.flatMap((cue) => {
    let text = cue.text
    if (options.speakers) text = text.replace(/<v(?:\.[^\s>]*)?\s+[^>]+>/gi, '')
    if (options.tags) text = plainText(text)
    if (options.sounds) {
      text = text
        .replace(SOUND, '')
        .split('\n')
        // Lyrics between notes keep their words; a line of only notes goes.
        .map((line) => (/^[\s♪♫#*-]*$/.test(line) ? '' : line))
        .join('\n')
    }
    if (options.speakers) text = text.replace(/^(\s*(?:[-–]\s*)?)\p{Lu}[\p{Lu}\p{M}\p{N}'’. -]{1,30}:\s*/gmu, '$1')
    text = tidyText(
      text
        .replace(/<([ibu])>\s*<\/\1>/gi, '')
        .replace(/[ \t]{2,}/g, ' ')
        .split('\n'),
    )
    if (options.sounds || options.speakers) text = tidyText(text.split('\n').filter((line) => !/^[-–\s]*$/.test(line)))
    return plainText(text) ? [{ ...cue, text }] : []
  })
}

/** Breaks text into lines of about `width` letters at spaces, or anywhere when there are none. */
export function wrapText(text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    let rest = word
    while (true) {
      const joined = line ? `${line} ${rest}` : rest
      if ([...joined].length <= width) {
        line = joined
        break
      }
      if (line) {
        lines.push(line)
        line = ''
        continue
      }
      lines.push([...rest].slice(0, width).join(''))
      rest = [...rest].slice(width).join('')
    }
  }
  if (line) lines.push(line)
  return lines
}

/** Cuts a text into parts of about the same length, at the end of a phrase where one is near. */
function evenParts(text: string, count: number): string[] {
  const parts: string[] = []
  let from = 0
  for (let left = count; left > 1; left -= 1) {
    const size = (text.length - from) / left
    let best = -1
    let bestScore = Infinity
    for (let at = text.indexOf(' ', from + 1); at > 0; at = text.indexOf(' ', at + 1)) {
      const away = Math.abs(at - (from + size))
      if (away > size * 0.6) {
        if (at > from + size) break
        continue
      }
      const score =
        away -
        (/[.!?।…]$/.test(text.slice(from, at)) ? size * 0.5 : /[,;:،]$/.test(text.slice(from, at)) ? size * 0.35 : 0)
      if (score < bestScore) {
        best = at
        bestScore = score
      }
    }
    if (best < 0) break
    parts.push(text.slice(from, best))
    from = best + 1
  }
  parts.push(text.slice(from))
  return parts
}

/** Splits long subtitles into ones of at most two lines, sharing the time by length. */
export function fitCues(cues: Cue[], width = 42, maxLines = 2): Cue[] {
  return cues.flatMap((cue) => {
    const flat = plainText(cue.text)
    const lines = flat.split('\n')
    if (lines.length <= maxLines && lines.every((line) => [...line].length <= width)) return [cue]
    const wrapped = wrapText(flat, width)
    const least = Math.ceil(wrapped.length / maxLines)
    const words = flat.replace(/\s+/g, ' ').trim()
    let groups: string[][] = []
    // A few more parts than the least are fine when that keeps phrases whole; text without spaces cannot be shared out.
    for (let count = least; count <= least + 2 && !groups.length; count += 1) {
      const parts = evenParts(words, count).map((part) => wrapText(part, width))
      if (parts.every((part) => part.length <= maxLines)) groups = parts
    }
    if (!groups.length) {
      for (let i = 0; i < wrapped.length; i += maxLines) groups.push(wrapped.slice(i, i + maxLines))
    }
    const total = groups.reduce((sum, group) => sum + group.join('').length, 0)
    let start = cue.start
    return groups.map((group) => {
      const end = start + ((cue.end - cue.start) * group.join('').length) / total
      const part = { ...cue, start, end, text: group.join('\n') }
      start = end
      return part
    })
  })
}

export type CueProblem = 'backwards' | 'overlap' | 'fast' | 'long' | 'empty'

/** Letters a second most people can still read. */
const FAST = 25

/** What a player or a viewer would trip over, for the row at `index`. The list must be in time order. */
export function cueProblems(cues: Cue[], index: number): CueProblem[] {
  const cue = cues[index]
  const next = cues[index + 1]
  const text = plainText(cue.text)
  const out: CueProblem[] = []
  if (!text) out.push('empty')
  if (cue.end <= cue.start) out.push('backwards')
  else if ([...text].length / (cue.end - cue.start) > FAST) out.push('fast')
  if (next && cue.end > next.start + 0.001) out.push('overlap')
  if (text.split('\n').some((line) => [...line].length > 60)) out.push('long')
  return out
}
