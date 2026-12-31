import { askedPreset, sizedJobs } from '../lib/askedSize'
import { actionLeads, searchActions, type Action } from '../lib/actions'
import { findPair } from '../lib/convertPair'
import type { Language } from '../lib/i18n'
import type { CannotDo } from '../catalog/cannotDo'
import { findNickname, type Nicknames } from '../lib/myTools'
import type { Answer } from '../lib/searchAnswer'
import { findTools, getTool, shownTools, type ToolCategory, type ToolMeta, type ToolSearch } from '../registry'
import type { SearchHelp } from './useSearchHelp'

/**
 * The one search behind the box on Home and the one in the top bar, so both give
 * the same tools and actions in the same order.
 */

export type Row =
  { kind: 'answer'; answer: Answer } | { kind: 'tool'; tool: ToolMeta } | { kind: 'action'; action: Action }

export type Everything = ToolSearch & {
  /** The search was a sum, a conversion or a colour, and this is the result. */
  answer?: Answer
  /** The search asks for something BitKit cannot do; the tools are the nearest ones. */
  cannot?: CannotDo
  actions: Action[]
  /** An action answers the words better than any tool, so actions go on top. */
  actionsFirst: boolean
  /** How many tools answer this from categories that are hidden, when none that are shown do. */
  outOfSight?: number
  /** In the order they are shown. The first is what Enter opens. */
  rows: Row[]
}

const MOST_ACTIONS = 4

/** "GIF to video" is not helped by a button that turns a video into a GIF, nor by any when nothing can do it. */
function goesTheSameWay(action: Action, asked: ToolSearch['pair']): boolean {
  if (!asked) return true
  if (!asked.able.length || asked.first) return false
  const own = findPair(action.label)
  return !own || own.to.en === asked.to.en
}

const known = (ids: string[]) => ids.map(getTool).filter((tool): tool is ToolMeta => !!tool)

/** The tools in `first`, then the others. */
const ahead = (first: ToolMeta[], others: ToolMeta[]) => [...new Set([...first, ...others])]

/** Tools somebody gave a short name of their own come before what the words find. */
function withNicknames(found: ToolSearch, query: string, names: Nicknames): ToolSearch {
  const { exact, starts } = findNickname(names, query)
  const called = known(exact ? [exact] : [])
  const begins = known(starts)
  if (!called.length && !begins.length) return found
  // Near misses are not needed next to a tool that was asked for by name.
  const others = found.close ? [] : found.tools
  const tools = called.length
    ? ahead([...called, ...begins], others)
    : ahead(others.slice(0, 1), [...begins, ...others])
  return { tools, close: false }
}

export type SearchMore = {
  help?: SearchHelp | null
  nicknames?: Nicknames
  /** Categories somebody chose not to see. */
  hidden?: ReadonlySet<ToolCategory>
}

const NONE: ReadonlySet<ToolCategory> = new Set()

export function searchEverything(query: string, { help, nicknames = {}, hidden = NONE }: SearchMore = {}): Everything {
  const known = (ids: string[]) =>
    ids.map(getTool).filter((tool): tool is ToolMeta => !!tool && !hidden.has(tool.category))
  const plain = findTools(query, shownTools(hidden))
  const found = withNicknames(plain, query, nicknames)
  if (found === plain) {
    const cannot = help?.cannotFor(query)
    if (cannot) {
      const tools = ahead(known(cannot.near), found.close || found.meant ? [] : found.tools)
      const rows = tools.map((tool): Row => ({ kind: 'tool', tool }))
      return { tools, close: false, cannot, actions: [], actionsFirst: false, rows }
    }
    const answer = help?.answerFor(query)
    if (answer) {
      const tools = ahead(known([answer.toolId]), found.close || found.meant ? [] : found.tools)
      const rows = tools.map((tool): Row => ({ kind: 'tool', tool }))
      return {
        tools,
        close: false,
        answer,
        actions: [],
        actionsFirst: false,
        rows: [{ kind: 'answer', answer }, ...rows],
      }
    }
  }
  const asked = found.meant ?? query
  const actions = searchActions(asked)
    .filter((action) => goesTheSameWay(action, found.pair))
    .slice(0, MOST_ACTIONS)
  const actionsFirst = !!actions[0] && actionLeads(actions[0], found.close ? undefined : found.tools[0], asked)
  // "Photo 200x230 under 50kb" has a word no tool knows, yet it is plain which tool is meant.
  const wanted = askedPreset('password', asked) ? ['password'] : sizedJobs(asked).map((job) => job.toolId)
  const sized = found.close || wanted[0] === 'password' ? known(wanted) : []
  const tools = sized.length ? ahead(sized, found.tools) : found.tools
  let outOfSight = 0
  if (hidden.size && (!tools.length || (found.close && !sized.length))) {
    const all = findTools(query)
    if (!all.close) outOfSight = all.tools.filter((tool) => hidden.has(tool.category)).length
  }
  const toolRows = tools.map((tool): Row => ({ kind: 'tool', tool }))
  const actionRows = actions.map((action): Row => ({ kind: 'action', action }))
  return {
    ...found,
    // The size said which tool is meant, so there is nothing to excuse.
    close: found.close && !sized.length,
    tools,
    actions,
    actionsFirst,
    outOfSight,
    rows: actionsFirst ? [...actionRows, ...toolRows] : [...toolRows, ...actionRows],
  }
}

const LONGEST = 60

/** What was typed, short enough to repeat back when a whole page was pasted. */
export function asTyped(query: string): string {
  const letters = [...query]
  return letters.length > LONGEST ? `${letters.slice(0, LONGEST).join('').trimEnd()}…` : query
}

/** What to say when the results are not simply what was asked for. Null when they are. */
export function searchNote(
  { pair, meant, close, tools, actionsFirst }: ToolSearch & { actionsFirst?: boolean },
  query: string,
  language: Language,
): string | null {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (pair && !pair.able.length) {
    const from = pair.from[language]
    const to = pair.to[language]
    return tools.length
      ? L(
          `BitKit cannot turn ${from} into ${to} yet. These tools come closest.`,
          `BitKit अभी ${from} को ${to} में नहीं बदल सकता। ये उपकरण सबसे नज़दीक हैं।`,
        )
      : L(`BitKit cannot turn ${from} into ${to} yet.`, `BitKit अभी ${from} को ${to} में नहीं बदल सकता।`)
  }
  if (pair?.first) return pair.first[language]
  if (meant && tools.length) {
    return L(
      `Nothing matches “${asTyped(query)}”. Showing “${asTyped(meant)}”.`,
      `“${asTyped(query)}” से कुछ नहीं मिला। “${asTyped(meant)}” के नतीजे दिख रहे हैं।`,
    )
  }
  // The action on top is what was asked for, so nothing has to be excused.
  if (close && tools.length && !actionsFirst) {
    return L(
      'No tool matches every word, so here is the closest we have.',
      'हर शब्द से मेल खाने वाला उपकरण नहीं मिला, इसलिए सबसे मिलता-जुलता दिखाया है।',
    )
  }
  return null
}

/** "12 tools and 1 action", for the heading and for screen readers. */
export function countRows(tools: number, actions: number, language: Language): string {
  if (language === 'hi') return actions ? `${tools} उपकरण और ${actions} काम` : `${tools} उपकरण`
  const some = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
  if (!actions) return some(tools, 'tool')
  return tools ? `${some(tools, 'tool')} and ${some(actions, 'action')}` : some(actions, 'action')
}
