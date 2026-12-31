import { DAILY_TOOLS } from './catalog/daily'
import { IMAGE_TOOLS } from './catalog/image'
import { DOCUMENT_TOOLS } from './catalog/document'
import { DEVELOPER_TOOLS } from './catalog/developer'
import { WRITING_TOOLS } from './catalog/writing'
import { DESIGN_TOOLS } from './catalog/design'
import { DATA_TOOLS } from './catalog/data'
import { MEDIA_TOOLS } from './catalog/media'
import { DIAGNOSTICS_TOOLS } from './catalog/diagnostics'
import { SOCIAL_TOOLS } from './catalog/social'
import { GAMES_TOOLS } from './catalog/games'
import { LABS_TOOLS } from './catalog/labs'
import { NOTES_TOOLS } from './catalog/notes'
import { CATEGORY_META, POPULAR } from './catalog/categories'
import type { ToolCategory, ToolMeta } from './catalog/types'
import { findPair, type Pair } from './lib/convertPair'
import { surelyMeant } from './lib/spelling'
import { findTools as findIn, type SearchResult } from './lib/toolSearch'
import { jobForPath } from './lib/jobPages'

export { CATEGORIES, CATEGORY_META } from './catalog/categories'
export type { CategoryMeta, ToolCategory, ToolMeta } from './catalog/types'
export { scoreTool } from './lib/toolSearch'

/**
 * Every tool, from the plain lists in src/catalog. The `category` of a tool says
 * where it is shown, not the file it is in.
 */
export const tools: ToolMeta[] = [
  ...DAILY_TOOLS,
  ...IMAGE_TOOLS,
  ...DOCUMENT_TOOLS,
  ...DEVELOPER_TOOLS,
  ...WRITING_TOOLS,
  ...DESIGN_TOOLS,
  ...DATA_TOOLS,
  ...MEDIA_TOOLS,
  ...DIAGNOSTICS_TOOLS,
  ...SOCIAL_TOOLS,
  ...GAMES_TOOLS,
  ...LABS_TOOLS,
  ...NOTES_TOOLS,
]

export type ToolSearch = SearchResult<ToolMeta> & {
  /** A corrected spelling these tools were found with, when what was typed found none. */
  meant?: string
  /** The search asked to turn one kind of file into another. */
  pair?: Pair
}

/** How many more to show once the search has said exactly what is wanted. */
const PAIR_EXTRA = 3

function forPair(pair: Pair, plain: SearchResult<ToolMeta>, among: ToolMeta[]): ToolSearch {
  const named = (ids: string[]) =>
    ids.map((id) => among.find((tool) => tool.id === id)).filter((tool): tool is ToolMeta => !!tool)
  const able = named(pair.able)
  if (able.length) {
    // A web page has to be saved first, so tools that open a finished PDF are only in the way.
    const others = plain.close || pair.first ? [] : plain.tools.filter((tool) => !pair.backwards.includes(tool.id))
    return { tools: [...new Set([...able, ...others])].slice(0, able.length + PAIR_EXTRA), close: false, pair }
  }
  // Another category can do it, so nothing here should say that BitKit cannot.
  if (pair.able.length) return plain
  const near = named(pair.readers)
  return { tools: (near.length ? near : plain.tools).slice(0, 2 * PAIR_EXTRA), close: true, pair }
}

/** The tools that answer a search, best first, and whether they are only close matches. */
export function findTools(query: string, among: ToolMeta[] = tools): ToolSearch {
  const plain = findIn(among, query)
  const pair = findPair(query)
  if (pair) return forPair(pair, plain, among)
  if (plain.tools.length && !plain.close) return plain
  const meant = surelyMeant(among, query)
  return meant ? { ...findTools(meant, among), meant } : plain
}

export function searchTools(query: string): ToolMeta[] {
  return findTools(query).tools
}

export function getTool(id: string): ToolMeta | undefined {
  return tools.find((tool) => tool.id === id)
}

/** The tool at an address, including pages such as /rotate-pdf that open a tool on one job. */
export function toolForPath(pathname: string): ToolMeta | undefined {
  const job = jobForPath(pathname)
  if (job) return getTool(job.toolId)
  // The router does not mind capitals, so /JSON opens the tool and has to be known as it.
  const clean = pathname.replace(/(?!^)\/+$/, '').toLowerCase()
  return tools.find((tool) => tool.path === clean)
}

const topRank = (tool: ToolMeta) => {
  const at = CATEGORY_META[tool.category].top.indexOf(tool.id)
  return at < 0 ? CATEGORY_META[tool.category].top.length : at
}

/** One category's tools, best known first. The order never changes with use, so a tool stays where it was. */
export function categoryTools(category: ToolCategory): ToolMeta[] {
  return tools.filter((tool) => tool.category === category).sort((a, b) => topRank(a) - topRank(b))
}

/** What most people come for. */
export function popularTools(): ToolMeta[] {
  return POPULAR.map(getTool).filter((tool): tool is ToolMeta => !!tool)
}

const shown = new WeakMap<ReadonlySet<ToolCategory>, ToolMeta[]>()

/** Every tool outside the hidden categories. The same list for the same set, so what is worked out from it is kept. */
export function shownTools(hidden: ReadonlySet<ToolCategory>): ToolMeta[] {
  if (!hidden.size) return tools
  let list = shown.get(hidden)
  if (!list) shown.set(hidden, (list = tools.filter((tool) => !hidden.has(tool.category))))
  return list
}

/** How many tools there are, games included. Everything that shows a count reads this. */
export const TOOL_COUNT = tools.filter((tool) => tool.category !== 'Site').length
/** Part of TOOL_COUNT. Say both to visitors: "176 tools and 65 games". */
export const GAME_COUNT = tools.filter((tool) => tool.category === 'Games').length
