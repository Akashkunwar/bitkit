/**
 * Formatted text for the citation engine: a flat list of runs, joined so that
 * punctuation meeting at a seam is tidied once and the text inside a field is
 * never touched. A web address with ".." in it comes out exactly as typed.
 */
export type Run = {
  text: string
  italic?: boolean
  bold?: boolean
  position?: 'sup' | 'sub'
  /** Capitals in this run are left alone. */
  keepCase?: boolean
}

export type Rich = Run[]

/** Quotation marks stay as markers until the end, when nesting decides double or single. */
export const OPEN = '\uE000'
export const CLOSE = '\uE001'

/** What two punctuation marks become when a field ends with one and the style adds the other. */
const SEAM: Record<string, string> = {
  '..': '.',
  '!.': '!',
  '?.': '?',
  ':.': ':',
  ';.': ';',
  ',,': ',',
  ';;': ';',
  '::': ':',
  '!!': '!',
  '??': '?',
  ',.': '.',
  '…..': '….',
  '!:': '!',
  '?:': '?',
}

export function plain(rich: Rich): string {
  return rich.map((run) => run.text).join('')
}

export function isBlank(rich: Rich): boolean {
  return rich.every((run) => run.text === '')
}

function push(out: Rich, run: Run) {
  if (!run.text) return
  const last = out[out.length - 1]
  if (
    last &&
    last.italic === run.italic &&
    last.bold === run.bold &&
    last.position === run.position &&
    last.keepCase === run.keepCase
  ) {
    out[out.length - 1] = { ...last, text: last.text + run.text }
  } else out.push({ ...run })
}

/** Finds the last character before any closing quotation marks. */
function beforeQuotes(out: Rich): { run: number; index: number } | null {
  for (let run = out.length - 1; run >= 0; run -= 1) {
    const { text } = out[run]
    for (let index = text.length - 1; index >= 0; index -= 1) {
      if (text[index] !== CLOSE) return { run, index }
    }
  }
  return null
}

/** Adds `next` after `out`, settling the punctuation where they meet. */
export function join(out: Rich, next: Rich): Rich {
  const start = next.findIndex((run) => run.text !== '')
  if (start < 0) return out
  const result = out.filter((run) => run.text !== '').map((run) => ({ ...run }))
  if (!result.length) return next.filter((run) => run.text !== '')
  const queue = next.slice(start).map((run) => ({ ...run }))
  const first = queue[0].text[0]
  const tail = plain(result).slice(-1)

  if (tail === ' ' && first === ' ') queue[0].text = queue[0].text.slice(1)
  else if (tail === CLOSE) {
    const at = beforeQuotes(result)
    const inner = at ? result[at.run].text[at.index] : ''
    // American practice: a full stop or comma goes inside the quotation marks.
    if (at && (first === '.' || first === ',')) {
      const { text } = result[at.run]
      const merged = SEAM[inner + first] ?? inner + first
      result[at.run].text = text.slice(0, at.index) + merged + text.slice(at.index + 1)
      queue[0].text = queue[0].text.slice(1)
    }
  } else {
    const merged = SEAM[tail + first]
    if (merged !== undefined) {
      const last = result[result.length - 1]
      last.text = last.text.slice(0, -1) + merged
      queue[0].text = queue[0].text.slice(1)
    }
  }
  for (const run of queue) push(result, run)
  return result
}

export function joinAll(parts: Rich[], delimiter = ''): Rich {
  let out: Rich = []
  for (const part of parts) {
    if (isBlank(part)) continue
    if (out.length && delimiter) out = join(out, [{ text: delimiter }])
    out = join(out, part)
  }
  return out
}

/** Italic inside italic turns upright, so a species name stands out in an italic title. */
export function italicise(rich: Rich): Rich {
  return rich.map((run) => ({ ...run, italic: run.italic ? undefined : true }))
}

const TAG = /<(\/?)(i|b|sup|sub)>|<span class="nocase">|<\/span>/g

/**
 * Reads the text of a field. The few tags CSL allows in a title are understood;
 * anything else in angle brackets is ordinary text.
 */
export function readField(value: string): Rich {
  const out: Rich = []
  const open: string[] = []
  const text = pairQuotes(value.replace(/\s+/g, ' ').trim())
  const emit = (piece: string) => {
    if (!piece) return
    const run: Run = { text: piece }
    if (open.filter((tag) => tag === 'i').length % 2) run.italic = true
    if (open.includes('b')) run.bold = true
    if (open.includes('sup')) run.position = 'sup'
    if (open.includes('sub')) run.position = 'sub'
    if (open.includes('nocase')) run.keepCase = true
    push(out, run)
  }
  let from = 0
  for (const match of text.matchAll(TAG)) {
    const closing = match[1] === '/' || match[0] === '</span>'
    const tag = match[2] ?? 'nocase'
    const at = open.lastIndexOf(tag)
    const paired = closing ? at >= 0 : text.indexOf(tag === 'nocase' ? '</span>' : `</${tag}>`, match.index) > 0
    if (!paired) continue
    emit(text.slice(from, match.index))
    if (closing) open.splice(at, 1)
    else open.push(tag)
    from = match.index + match[0].length
  }
  emit(text.slice(from))
  return out
}

const WORDY = /[\p{L}\p{N}\p{M}]/u

/** Turns straight and curly quotation marks into markers, and a lone ' into an apostrophe. */
function pairQuotes(text: string): string {
  const chars = [...text.replace(/(^|\s)'n'(?=\s)/gi, (all) => all.replace(/'/g, '’'))]
  const before = (index: number) => chars[index - 1] ?? ' '
  const after = (index: number) => chars[index + 1] ?? ' '
  const opens = (index: number) => /[\s([{/\u2013\u2014-]/.test(before(index)) && !/\s/.test(after(index))
  const closes = (index: number) => !/\s/.test(before(index)) && !WORDY.test(after(index))
  const pair = (open: string, close: string) => {
    for (let index = 0; index < chars.length; index += 1) {
      if (chars[index] !== open || (open === close && !opens(index))) continue
      let end = index + 1
      while (end < chars.length && !(chars[end] === close && closes(end))) end += 1
      if (end >= chars.length || end === index + 1) continue
      chars[index] = OPEN
      chars[end] = CLOSE
    }
  }
  pair('“', '”')
  pair('‘', '’')
  pair('"', '"')
  pair("'", "'")
  return chars.join('').replace(/'/g, '’')
}

/** Replaces the quotation markers: double outside, single inside, and so on. */
function settleQuotes(rich: Rich): Rich {
  let depth = 0
  return rich.map((run) => ({
    ...run,
    text: run.text.replace(/[\uE000\uE001]/g, (mark) => {
      if (mark === OPEN) {
        depth += 1
        return depth % 2 ? '“' : '‘'
      }
      const close = depth % 2 ? '”' : '’'
      depth = Math.max(0, depth - 1)
      return close
    }),
  }))
}

export function toText(rich: Rich): string {
  return plain(settleQuotes(rich))
}

const ESCAPE: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }

export function toHtml(rich: Rich): string {
  return settleQuotes(rich)
    .map((run) => {
      let html = run.text.replace(/[&<>"]/g, (char) => ESCAPE[char])
      if (run.position) html = `<${run.position}>${html}</${run.position}>`
      if (run.bold) html = `<b>${html}</b>`
      if (run.italic) html = `<i>${html}</i>`
      return html
    })
    .join('')
}

export function toRuns(rich: Rich): Rich {
  return settleQuotes(rich)
}
