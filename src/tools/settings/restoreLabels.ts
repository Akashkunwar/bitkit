import { NOTES_LINE } from '../../lib/backup'
import type { MergeLine, MergeOutcome } from '../../lib/backupMerge'
import { KINDS, type DocKind } from '../../lib/bizDocs'
import { GAME_PREFIX } from '../../lib/gameMerge'
import { toolText } from '../../lib/hiTools'
import type { Language } from '../../lib/i18n'
import { tools } from '../../registry'

type Words = { en: string; hi: string }
type Counted = { one: Words; many: Words }

const COUNTED: Record<string, Counted> = {
  [NOTES_LINE]: { one: { en: 'note', hi: 'नोट' }, many: { en: 'notes', hi: 'नोट' } },
  'totp-accounts': {
    one: { en: 'authenticator account', hi: 'ऑथेंटिकेटर खाता' },
    many: { en: 'authenticator accounts', hi: 'ऑथेंटिकेटर खाते' },
  },
  favorites: {
    one: { en: 'pinned tool', hi: 'पिन किया उपकरण' },
    many: { en: 'pinned tools', hi: 'पिन किए उपकरण' },
  },
  'pin-folders': {
    one: { en: 'folder of pinned tools', hi: 'पिन किए उपकरणों का फ़ोल्डर' },
    many: { en: 'folders of pinned tools', hi: 'पिन किए उपकरणों के फ़ोल्डर' },
  },
  'tool-nicknames': {
    one: { en: 'short name for a tool', hi: 'उपकरण का छोटा नाम' },
    many: { en: 'short names for tools', hi: 'उपकरणों के छोटे नाम' },
  },
  'cycle-starts': {
    one: { en: 'period date', hi: 'पीरियड की तारीख़' },
    many: { en: 'period dates', hi: 'पीरियड की तारीख़ें' },
  },
  'read-aloud-places': {
    one: { en: 'place in a file read aloud', hi: 'सुनी जा रही फ़ाइल में रुकने की जगह' },
    many: { en: 'places in files read aloud', hi: 'सुनी जा रही फ़ाइलों में रुकने की जगहें' },
  },
  pipelines: { one: { en: 'pipeline', hi: 'पाइपलाइन' }, many: { en: 'pipelines', hi: 'पाइपलाइन' } },
  'calc-history': {
    one: { en: 'line of calculator history', hi: 'कैलकुलेटर का पुराना हिसाब' },
    many: { en: 'lines of calculator history', hi: 'कैलकुलेटर के पुराने हिसाब' },
  },
  'todo-list': { one: { en: 'to-do', hi: 'काम' }, many: { en: 'to-dos', hi: 'काम' } },
  'kanban-boards': { one: { en: 'board', hi: 'बोर्ड' }, many: { en: 'boards', hi: 'बोर्ड' } },
  habits: { one: { en: 'habit', hi: 'आदत' }, many: { en: 'habits', hi: 'आदतें' } },
  'pdf-signatures': {
    one: { en: 'saved signature', hi: 'रखा हुआ हस्ताक्षर' },
    many: { en: 'saved signatures', hi: 'रखे हुए हस्ताक्षर' },
  },
  'form-progress': {
    one: { en: 'half-filled PDF form', hi: 'अधूरा भरा PDF फ़ॉर्म' },
    many: { en: 'half-filled PDF forms', hi: 'अधूरे भरे PDF फ़ॉर्म' },
  },
  'focus-tasks': {
    one: { en: 'Pomodoro task', hi: 'पोमोडोरो का काम' },
    many: { en: 'Pomodoro tasks', hi: 'पोमोडोरो के काम' },
  },
  'focus-log': {
    one: { en: 'stretch of focus time', hi: 'फ़ोकस के समय की एंट्री' },
    many: { en: 'stretches of focus time', hi: 'फ़ोकस के समय की एंट्रियाँ' },
  },
  'random-winners': {
    one: { en: 'winner from the wheel', hi: 'पहिए का विजेता' },
    many: { en: 'winners from the wheel', hi: 'पहिए के विजेता' },
  },
  'bizdocs-drafts': {
    one: { en: 'business document draft', hi: 'व्यावसायिक दस्तावेज़ का मसौदा' },
    many: { en: 'business document drafts', hi: 'व्यावसायिक दस्तावेज़ों के मसौदे' },
  },
  'bizdocs-counters': {
    one: { en: 'document number series', hi: 'दस्तावेज़ नंबर की श्रृंखला' },
    many: { en: 'document number series', hi: 'दस्तावेज़ नंबर की श्रृंखलाएँ' },
  },
}

const WHOLE: Record<string, Words> = {
  'typing-learn': { en: 'Typing lesson progress', hi: 'टाइपिंग अभ्यास की प्रगति' },
  'typing-best': { en: 'Typing records', hi: 'टाइपिंग के रिकॉर्ड' },
  'bizdocs-profile': { en: 'Your business details', hi: 'आपके व्यवसाय का विवरण' },
  'markdown-draft': { en: 'Markdown draft', hi: 'मार्कडाउन का मसौदा' },
  'tool-settings:health': {
    en: 'Health calculators: your body details and choices',
    hi: 'स्वास्थ्य कैलकुलेटर: आपके शरीर का विवरण और पसंद',
  },
  'exchange-rates': { en: 'Exchange rates you used', hi: 'आपकी इस्तेमाल की हुई विनिमय दरें' },
  'invoice-draft': { en: 'Invoice draft', hi: 'इनवॉइस का मसौदा' },
  'bitkit-timers': { en: 'Timers and alarms', hi: 'टाइमर और अलार्म' },
  'timers-date-target': { en: 'Date countdown', hi: 'तारीख़ की उलटी गिनती' },
  'diagnose-keyboard': { en: 'Keyboard layout in Device check', hi: 'डिवाइस जाँच में कीबोर्ड लेआउट' },
  'bitkit-theme': { en: 'Theme', hi: 'थीम' },
  'bitkit-theme-pair': { en: 'Light and dark theme pair', hi: 'दिन और रात की थीम' },
  'bitkit-appearance': { en: 'Text size, density and motion', hi: 'अक्षरों का आकार, दूरी और हलचल' },
  'bitkit-language': { en: 'Language', hi: 'भाषा' },
  'bitkit-number-keys': { en: 'Number keys for pinned tools', hi: 'पिन किए उपकरणों के लिए अंकों वाली कुंजियाँ' },
  'bitkit-single-keys': { en: 'Shortcuts of one key', hi: 'एक कुंजी वाले शॉर्टकट' },
  'bitkit-numbers': { en: 'How numbers are written', hi: 'संख्याएँ लिखने का तरीका' },
  'bitkit-currency': { en: 'Currency of the money tools', hi: 'पैसे वाले उपकरणों की मुद्रा' },
  'bitkit-hidden-categories': { en: 'Hidden categories and work mode', hi: 'छिपी श्रेणियाँ और काम का मोड' },
  'bitkit-live-clock': { en: 'Live clock setup', hi: 'लाइव घड़ी की सेटिंग' },
  'bitkit.playground.v1': { en: 'Code playground', hi: 'कोड प्लेग्राउंड का कोड' },
}

/** Housekeeping nobody would miss: recent tools, counts, and how the menu was left. */
const QUIET = new Set([
  ...['recents', 'tool-usage', 'bizdocs-kind'],
  ...['bitkit-open-sections', 'bitkit-sidebar', 'bitkit-history', 'bitkit.games.muted'],
  ...['bitkit.games.prefs', 'bitkit.games.turn-hint'],
])

const NAMES_SHOWN = 6

/** A note's title can be a whole paragraph. */
const NAME_LENGTH = 60

function shortName(name: string): string {
  const letters = [...name]
  return letters.length > NAME_LENGTH ? `${letters.slice(0, NAME_LENGTH).join('').trimEnd()}…` : name
}

function toolTitle(id: string, language: Language): string {
  const tool = tools.find((entry) => entry.id === id)
  return tool ? toolText(language, tool).title : ''
}

function nameList(line: MergeLine, language: Language): string {
  let names = line.names
  if (line.key === 'favorites' || line.key === 'tool-nicknames') names = names.map((id) => toolTitle(id, language))
  // Private, and nobody needs to see them on this screen to know they arrived.
  if (line.key === 'cycle-starts') names = []
  if (line.key.startsWith('bizdocs-')) names = names.map((kind) => KINDS[kind as DocKind]?.label ?? kind)
  names = names.filter(Boolean).map(shortName)
  const rest = names.length - NAMES_SHOWN
  if (rest <= 0) return names.join(', ')
  const shown = names.slice(0, NAMES_SHOWN).join(', ')
  return language === 'hi' ? `${shown} और ${rest} अन्य` : `${shown} and ${rest} more`
}

function presetWords(tool: string): Counted {
  return {
    one: { en: `saved option set for ${tool}`, hi: `${tool} के लिए सहेजा विकल्प` },
    many: { en: `saved option sets for ${tool}`, hi: `${tool} के लिए सहेजे विकल्प` },
  }
}

/** Words for one line of the restore report, or null for things not worth mentioning. */
export function describeLine(line: MergeLine, language: Language): string | null {
  if (QUIET.has(line.key)) return null
  // The key comes from the file, so "constructor" must not find a built-in.
  if (Object.hasOwn(WHOLE, line.key)) return WHOLE[line.key][language]
  // A game keeps several values for each level. One row for all of them is enough.
  if (line.key.startsWith(GAME_PREFIX)) {
    return language === 'hi' ? 'गेम के स्कोर, आँकड़े और अधूरे खेल' : 'Game scores, statistics and unfinished games'
  }
  const [group, toolId = ''] = line.key.split(':', 2)

  if (group === 'tool-settings' || group.startsWith('clipboard-')) {
    const title = toolTitle(toolId || 'clipboard', language) || toolId
    return language === 'hi' ? `${title} की सेटिंग` : `${title} settings`
  }

  const known = Object.hasOwn(COUNTED, line.key) ? COUNTED[line.key] : null
  const counted = group === 'named-presets' ? presetWords(toolTitle(toolId, language) || toolId) : known
  if (counted) {
    const label = `${line.count} ${(line.count === 1 ? counted.one : counted.many)[language]}`
    const names = nameList(line, language)
    return names ? `${label}: ${names}` : label
  }

  // A setting from a tool this list has not caught up with. Its stored name is better than silence.
  return language === 'hi' ? `अन्य सेटिंग (${line.key})` : `Other setting (${line.key})`
}

export type ReportRow = { text: string; keys: string[] }

/** One outcome's lines as readable rows. Several stored keys can belong to one row, as with Clipboard. */
export function reportRows(lines: MergeLine[], outcome: MergeOutcome, language: Language): ReportRow[] {
  const rows = new Map<string, ReportRow>()
  for (const line of lines) {
    if (line.outcome !== outcome) continue
    const text = describeLine(line, language)
    if (!text) continue
    const row = rows.get(text) ?? { text, keys: [] }
    row.keys.push(line.key)
    rows.set(text, row)
  }
  return [...rows.values()]
}
