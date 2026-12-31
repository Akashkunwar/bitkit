import { hindiCopy, type ToolCopy } from './hiTools'
import { fold, meanings, sayings, words } from './searchWords'

export { words }

/**
 * Tool search, shared by the home page, the command palette and the 404 page.
 *
 * A search is a handful of everyday words, and most people add at least one
 * that says nothing about which tool they want ("resume maker", "free currency
 * converter online"). So words are sorted into three kinds:
 *
 * - noise ("to", "for") is dropped;
 * - helper words ("maker", "online") lift a tool that uses them, but never rule
 *   one out;
 * - the rest decide the match. A tool that has all of them wins. When no tool
 *   does, the tools with the most telling words are offered as close matches.
 */

export type Searchable = {
  id: string
  title: string
  blurb: string
  category: string
  keywords: string[]
  hi?: ToolCopy
}

export type SearchResult<T> = {
  tools: T[]
  /** True when no tool had every word, so these are only the nearest ones. */
  close: boolean
}

const NOISE = new Set(['to', 'a', 'an', 'the', 'and', 'or', 'of', 'for', 'into', 'in', 'my', 'from', 'with'])

/** "200kb" or "35x45" is a setting for the tool, not a name for it. */
const isAmount = (word: string) =>
  /^\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)?(?:kb|mb|gb|px|dpi|mm|cm|in|inch|kg|lbs?|rs|sec|mins?)?$/.test(word) &&
  !/^\d+$/.test(word)

/** "100 kb" means the same as "100kb". */
const joinAmounts = (text: string) => text.replace(/(\d) (?=(?:kb|mb|gb|px|dpi|mm|cm|kg)(?: |$))/g, '$1')

const wordSet = (...lines: string[]) => new Set(lines.join(' ').split(' ').map(fold))

/** What someone does with a tool. A tool that uses the word comes before those that do not. Not "checkers", a game. */
const ROLES = wordSet(
  'checker editor viewer finder picker tester reader player formatter editors viewers readers players formatters',
  'एडिटर चेकर व्यूअर रीडर',
)

/** Helper words that name a kind of tool. On their own they are still a search. */
const KINDS = wordSet(
  ...ROLES,
  'maker make making creator create creating generator generate generating builder build converter convertor',
  'convert converting conversion calculator calculate calculating calculation calc changer change',
  'makers creators generators builders converters calculators',
  'website site file files',
  'मेकर जनरेटर कन्वर्टर कनवर्टर परिवर्तक कैलकुलेटर वेबसाइट फाइल फाइलें फाइलों बनाएं बनाए बनाने बनाना बनाओ बनाये',
  'बदलें बदलना बदलने बदलो बदले',
  'banana banane banaye banaen banaein banao banaiye banae badle badalna badalne badlo badlna badlen badlein badliye',
)

/** Helper words that say nothing at all about the tool. */
const FILLERS = wordSet(
  'tool tools online offline free app apps application software program web browser',
  'best good easy simple quick fast new how do does am i me we you your what is are can could it this that please',
  'basic advanced professional custom own play playing download',
  'need want get use using on at by without no add put insert open see show',
  'all some something thing now quickly',
  'खेलें खेलना डाउनलोड ऑनलाइन ऑफलाइन मुफ्त फ्री ऐप टूल करें करना करने करो करे कैसे के का की को से में और लिए मेरा मेरी मेरे',
  'दो वाला वाली वाले पर है हैं हो हूं क्या चाहिए अपना अपनी अपने एक ये यह सब कोई निकालें निकाले निकालना निकालने निकालो',
  'लगाएं लगाए लगाना लगाने लगाओ डालें डालना डालने दिखाएं दिखाओ देखें देखना बताएं बताओ सकते',
  'ka ke ki ko se mein main mai kitna kitne kitni bache baki कितना कितने कितनी बचे बाकी kaise kaisy kese kare karen karein kariye karna karne karo kar krna kre krne kro kr',
  'par pe wala wali wale vala vali vale hai hain ho hota hoti kya chahiye chaiye apna apni apne mera meri mere aur liye ek ye',
  'nikale nikalna nikalne nikalo nikalen nikalein nikaale nikaalna lagana lagane lagaye lagao lagaen lagayen',
  'daale dale dalna dalne daalna dikhao dikhaye dekhe dekhna dekhne batao bataye bataiye sakte',
)

export const isHelper = (word: string) => KINDS.has(word) || FILLERS.has(word) || isAmount(word)

/** Words that fit any document. They cannot stand in for the word before them: "biodata format". */
const VAGUE = wordSet('format formats sample samples example examples template templates')

/**
 * Conditions people put on a tool: "without watermark", "no sign up". Only these
 * are dropped, because "photo without background" does name what is wanted.
 */
const UNWANTED = new RegExp(
  '(?:^| )(?:without|no|bina|बिना) (?:any |a |the )?(?:' +
    '(?:losing|loss of|loss in|reducing|quality) \\S+|(?:sign|log)(?:ing)? ?(?:up|in)|registration|registering|accounts?|' +
    'watermarks?|ads?|internet|wifi|install(?:ing|ation)?|uploads?|uploading|downloading|limits?|payment|expiry|email|' +
    'वॉटरमार्क|लॉगिन|इंटरनेट|अकाउंट|रजिस्ट्रेशन|विज्ञापन)(?= |$)',
  'g',
)

/** What follows one of these is a use or a detail: "image compressor for whatsapp". */
const DETAIL_AFTER = new Set(['for', 'with', 'without', 'by'])

/** Verbs people turn into tool names, so "image compressor" finds "Resize & compress". */
const VERBS = new Set(
  (
    'annotate blend blur check clean clip combine compare compress convert count crop cut decode decrypt detect diff ' +
    'download draw edit encode encrypt enhance extract fill find format join lock merge minify mix number optimise ' +
    'optimize organise organize paint pick plan play print protect read record reduce remove rename reorder repair ' +
    'replace resize reverse roll rotate scan sharpen shorten shrink shuffle sign simulate sort spin split strip style ' +
    'subtract test time track translate trim type unlock validate view write'
  ).split(' '),
)

/** Words people swap freely. A tool that says "image" also answers "photo", a little less strongly. */
const SAME = new Map<string, string[]>(
  [
    'image photo picture pic img photograph',
    'compress shrink reduce optimise optimize',
    'merge join combine',
    'resize size',
    'remove delete erase',
    'background bg',
    'video clip movie',
    'audio sound',
    'trim cut',
  ]
    .map((line) => line.split(' '))
    .flatMap((group) => group.map((word): [string, string[]] => [word, group.filter((other) => other !== word)])),
)
// One way only: a tool for any image takes a JPG, but "image" is not a search for JPG.
SAME.set('jpg', ['jpeg', 'image']).set('jpeg', ['jpg', 'image']).set('png', ['image'])

/** "encrypt" as it is also typed: "encrypted", "encrypter", "encrypting". Empty for a word that is not a verb. */
export function verbForms(word: string): string[] {
  if (!VERBS.has(word)) return []
  const stem = word.replace(/e$/, '')
  const open = /[^aeiou][aeiou][bdgmnpt]$/.test(word) ? word + word.at(-1) : stem
  return ['ed', 'er', 'ing'].map((ending) => open + ending)
}

const roots = new Map<string, string>()

/** "resizer", "resizing" and "resized" become "resize"; "invoices" becomes "invoice". */
export function root(word: string): string {
  let found = roots.get(word)
  if (found === undefined) {
    found = findRoot(word)
    // Words come from the tools and from what is typed, so this only grows on a very long visit.
    if (roots.size > 20_000) roots.clear()
    roots.set(word, found)
  }
  return found
}

function findRoot(word: string): string {
  if (word.length < 4 || !/^[a-z]+$/.test(word)) return word
  const single = /[^aeious]s$/.test(word) || /[aeo]s$/.test(word) ? word.slice(0, -1) : word
  if (VERBS.has(single)) return single
  const ending = /(?:er|or|ing|ed|ion)$/.exec(single)
  if (ending) {
    const stem = single.slice(0, ending.index)
    const undoubled = stem.replace(/([a-z])\1$/, '$1')
    for (const candidate of [stem, `${stem}e`, undoubled, stem.replace(/i$/, 'y')]) {
      if (VERBS.has(candidate)) return candidate
    }
  }
  return single
}

/** "compressor" and "remover" say what is done to a thing, but not to which thing. */
const isRole = (word: string) =>
  /(?:er|or)s?$/.test(word) && VERBS.has(root(word)) && !VERBS.has(word) && !isHelper(word)

type Field = { text: string; rootText: string; words: string[]; roots: Set<string> }
type Entry = { titles: Field[]; keywords: Field[]; rest: Field[] }

/** Led by a space, in the tool and in the query alike, so a match can only begin where a word does. */
const spaced = (list: string[]) => ` ${list.join(' ')}`

function field(value: string): Field {
  const list = words(value)
  const roots = list.map(root)
  return { text: spaced(list), rootText: spaced(roots), words: list, roots: new Set(roots) }
}

const entries = new WeakMap<Searchable, Entry>()

function entryFor(tool: Searchable): Entry {
  const known = entries.get(tool)
  if (known) return known
  const hi = hindiCopy(tool)
  const entry: Entry = {
    titles: [tool.title, hi?.title ?? ''].filter(Boolean).map(field),
    keywords: tool.keywords.map(field),
    rest: [tool.blurb, hi?.blurb ?? '', tool.category].filter(Boolean).map(field),
  }
  entries.set(tool, entry)
  return entry
}

/** 2 for the word itself (any form of it), 1 for the start of a longer word, 0 for neither. */
function hit(fields: Field[], word: string): 0 | 1 | 2 {
  const base = root(word)
  if (fields.some((f) => f.roots.has(base))) return 2
  // One letter starts far too many words to mean anything.
  if (word.length < 2) return 0
  return fields.some((f) => f.words.some((w) => w.startsWith(word))) ? 1 : 0
}

/** A little less for a Hindi word that had to be read as an English one. */
const MEANING_WORTH = 0.9

/** How strongly a tool uses one word, or what that word means in English. */
function wordScore(entry: Entry, word: string): number {
  return meanings(word).reduce(
    (best, meant) => Math.max(best, ownScore(entry, meant) * MEANING_WORTH),
    ownScore(entry, word),
  )
}

/** A title beats a keyword, which beats the description. */
function ownScore(entry: Entry, word: string): number {
  const title = hit(entry.titles, word)
  if (title) return title === 2 ? 10 : 7
  const keyword = hit(entry.keywords, word)
  if (keyword) return keyword === 2 ? 6 : 4
  const rest = hit(entry.rest, word)
  if (rest) return rest
  const same = SAME.get(root(word))
  if (!same) return 0
  const holds = (fields: Field[]) => same.some((other) => fields.some((f) => f.roots.has(other)))
  return holds(entry.titles) ? 1.8 : holds(entry.keywords) ? 1.5 : holds(entry.rest) ? 0.5 : 0
}

/** As typed, so a half-typed last word counts, and in any form ("image convertor"). */
type Phrase = { typed: string; rooted: string }

const phraseOf = (list: string[]): Phrase | null =>
  list.length ? { typed: spaced(list), rooted: spaced(list.map(root)) } : null

/** Extra for having the words side by side, in order, rather than scattered. */
function phraseScore(entry: Entry, phrase: Phrase | null): number {
  if (!phrase) return 0
  const { typed, rooted } = phrase
  const is = (f: Field) => f.text === typed || f.rootText === rooted
  const starts = (f: Field) => f.text.startsWith(typed) || f.rootText.startsWith(rooted)
  const has = (f: Field) => f.text.includes(typed) || f.rootText.includes(rooted)
  let score = 0
  if (entry.titles.some(is)) score += 120
  else if (entry.titles.some(starts)) score += 80
  else if (entry.titles.some(has)) score += 50
  if (entry.keywords.some(is)) score += 55
  else if (!entry.titles.some(has) && entry.keywords.some(has)) score += 25
  if (score || entry.rest.some(has)) score += 10
  return score
}

type Query = {
  /** Every word as typed, noise included. */
  whole: Phrase | null
  /** The same without filler at either end: "free image converter online". */
  trimmed: Phrase | null
  /** Only the words in `core`. */
  telling: Phrase | null
  /** Those words in English, when some were Hindi. */
  meant: Phrase | null
  /** The words that decide the match. */
  core: string[]
  /** Those of `core` that only add a use or a detail to the words before them. */
  details: Set<string>
  helpers: string[]
}

/** Nobody names a tool in more words than this; the rest is a pasted paragraph. */
const MAX_WORDS = 16

/** The words before the first "for" or "with": what is wanted, without what it is for. */
function headOf(list: string[]): string[] {
  const cut = list.findIndex((word, i) => i > 0 && DETAIL_AFTER.has(word))
  return cut < 0 ? list : list.slice(0, cut)
}

function parse(query: string): Query {
  const phrase = sayings(words(query).slice(0, MAX_WORDS))
  const isFiller = (word: string) => FILLERS.has(word) || NOISE.has(word)
  const trimmed = [...phrase]
  while (trimmed.length && isFiller(trimmed[0])) trimmed.shift()
  while (trimmed.length && isFiller(trimmed[trimmed.length - 1])) trimmed.pop()
  const wanted = joinAmounts(phrase.join(' ')).replace(UNWANTED, ' ').split(' ').filter(Boolean)
  const useful = [...new Set((wanted.length ? wanted : phrase).filter((word) => !NOISE.has(word)))]
  const telling = useful.filter((word) => !isHelper(word))
  // With nothing but helpers, go by the most telling of them: "free calculator online".
  const kinds = useful.filter((word) => KINDS.has(word))
  // A size alone still says something: "50kb" is about file size.
  const rest = useful.map((word) => (isAmount(word) ? word.replace(/^[\d.x]+/, '') : word)).filter(Boolean)
  const core = telling.length ? telling : kinds.length ? kinds : rest
  const named = new Set(headOf(wanted))
  const isSubject = (word: string) => named.has(word) && !VAGUE.has(word)
  const meant = core.map((word) => meanings(word)[0] ?? word)
  return {
    whole: phraseOf(phrase),
    trimmed: phraseOf(trimmed),
    telling: phraseOf(core),
    meant: meant.some((word, i) => word !== core[i]) ? phraseOf(meant) : null,
    core,
    details: new Set(core.some(isSubject) ? core.filter((word) => !named.has(word)) : []),
    helpers: useful.filter((word) => !core.includes(word)),
  }
}

/** The query without a last word that is on its way to being a helper: "resume mak". */
function withoutHalfTyped(query: string): string | null {
  const list = words(query)
  const last = list.pop()
  if (!last || !list.length || isHelper(last)) return null
  return [...KINDS, ...FILLERS].some((word) => word.startsWith(last)) ? list.join(' ') : null
}

/** About what an exact keyword is worth. */
const KIND_BONUS = 45
/** More than any other part of the score, so having every word comes first. */
const ROLE_BONUS = 400

function extras(entry: Entry, q: Query): number {
  // "resume maker" should rank as well as "resume" does.
  const phrase = Math.max(
    phraseScore(entry, q.whole),
    phraseScore(entry, q.trimmed) * 0.95,
    phraseScore(entry, q.telling) * 0.8,
    phraseScore(entry, q.meant) * 0.8,
  )
  const helpers = q.helpers.reduce((sum, word) => {
    const score = wordScore(entry, word)
    if (!score) return sum
    // "pdf reader": of all the PDF tools, the ones that say they read come first.
    const bonus = ROLES.has(word) ? ROLE_BONUS : KINDS.has(word) && score >= 4 ? KIND_BONUS : 0
    return sum + score / 2 + bonus
  }, 0)
  return phrase + helpers
}

function score(entry: Entry, q: Query): number {
  const each = q.core.map((word) => wordScore(entry, word))
  if ((!each.length || each.includes(0)) && !phraseScore(entry, q.whole)) return 0
  return each.reduce((sum, n) => sum + n, 0) + extras(entry, q)
}

/**
 * How well one tool answers a query. 0 means some word that matters is missing.
 * An empty query matches everything.
 */
export function scoreTool(tool: Searchable, query: string): number {
  if (!query.trim()) return 1
  return score(entryFor(tool), parse(query))
}

/** A close match must carry at least this share of what the best one does. */
const CLOSE_ENOUGH = 0.6
/** What a word counts for when it is only in the description. */
const ONLY_DESCRIBED = 0.75
/** Past this many, near misses are only in the way. */
const CLOSE_LIMIT = 12

export function findTools<T extends Searchable>(tools: T[], query: string): SearchResult<T> {
  if (!query.trim()) return { tools, close: false }

  const best = (rows: { tool: T; score: number }[]) =>
    rows
      .map((row, index) => ({ ...row, index }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((row) => row.tool)

  const q = parse(query)
  const full = best(tools.map((tool) => ({ tool, score: score(entryFor(tool), q) })))
  if (full.length) return { tools: full, close: false }
  // Someone typing "resume maker" should not see the list jump about on the way.
  const shorter = withoutHalfTyped(query)
  if (shorter) {
    const found = findTools(tools, shorter)
    if (found.tools.length && !found.close) return found
  }

  // No tool has every word. Weigh each word by how few tools use it, so in
  // "aadhaar photo resize" the tools that resize photos beat every photo tool.
  const rows = tools.map((tool) => {
    const entry = entryFor(tool)
    return { tool, entry, each: q.core.map((word) => wordScore(entry, word)) }
  })
  const weights = q.core.map((word, i) => {
    const users = rows.filter((row) => row.each[i] > 0).length
    return users ? Math.log(1 + tools.length / users) * (VAGUE.has(word) || q.details.has(word) ? 0.3 : 1) : 0
  })
  // "Plagiarism remover" must not offer everything that removes something.
  const isSubject = q.core.map((word, i) => weights[i] > 0 && !isRole(word) && !VAGUE.has(word))
  if (!isSubject.includes(true)) {
    // "Calculator for kids": nothing is made for kids, but there is a calculator.
    const all = words(query)
    const head = headOf(all)
    const names = head.some((word) => KINDS.has(word) || !(isHelper(word) || NOISE.has(word)))
    const found = head.length < all.length && names ? findTools(tools, head.join(' ')).tools : []
    return { tools: found.slice(0, CLOSE_LIMIT), close: found.length > 0 }
  }

  // A word that is only in the description says less about a tool than one in its name or keywords.
  const share = (each: number[]) =>
    each.reduce((sum, n, i) => (n ? sum + weights[i] * (n > 2 ? 1 : ONLY_DESCRIBED) : sum), 0)
  const most = Math.max(...rows.map((row) => (row.each.some((n, i) => n && isSubject[i]) ? share(row.each) : 0)))
  const close = rows.map(({ tool, entry, each }) => {
    const held = share(each)
    if (held < most * CLOSE_ENOUGH || !each.some((n, i) => n && isSubject[i])) return { tool, score: 0 }
    return { tool, score: held * 100 + each.reduce((sum, n) => sum + n, 0) + extras(entry, q) }
  })
  return { tools: best(close).slice(0, CLOSE_LIMIT), close: true }
}
