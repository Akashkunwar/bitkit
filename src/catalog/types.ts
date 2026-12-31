import type { ComponentType, LazyExoticComponent } from 'react'
import { lazy } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { HandoffKind } from '../lib/handoff'
import { orStartAgain } from '../lib/loadFailure'

/** A tool page that loads on demand, together with the stylesheet all tool pages share. */
export function tool(load: () => Promise<{ default: ComponentType }>) {
  const fetchPage = () => Promise.all([import('../toolStyles'), load()])
  const page = lazy(async () => (await orStartAgain(fetchPage))[1])
  fetchers.set(page, fetchPage)
  return page
}

const fetchers = new WeakMap<ToolMeta['component'], () => Promise<unknown>>()

/** Fetches a tool's code without showing it. The browser keeps it, so the tool then opens at once. */
export function fetchTool({ component }: Pick<ToolMeta, 'component'>): Promise<unknown> {
  return fetchers.get(component)?.() ?? Promise.resolve()
}

export type ToolCategory =
  | 'Document'
  | 'Image'
  | 'Calculators'
  | 'Business'
  | 'Time'
  | 'Files'
  | 'Writing'
  | 'Media'
  | 'Data'
  | 'Design'
  | 'Social'
  | 'Developer'
  | 'Explore'
  | 'Games'
  /** BitKit's own pages, such as Data & settings. Not one of CATEGORIES, so it is on no shelf and in no count. */
  | 'Site'

type PageCopy = {
  /** The h1 on the category's page. */
  heading: string
  /** The browser tab and search results, before the site name. */
  title: string
  description: string
}

export type CategoryMeta = {
  icon: LucideIcon
  /** CSS custom property holding the category hue, e.g. `var(--cat-image)`. */
  color: string
  /** The category's own page. */
  path: string
  page: PageCopy & { hi: PageCopy }
  /** Ids to show first, best known first. Home previews six; the rest follow in catalogue order. */
  top: string[]
}

export type ToolMeta = {
  id: string
  path: string
  title: string
  blurb: string
  category: ToolCategory
  keywords: string[]
  /** Primary chord shown in the UI, e.g. 'G J' or 'G 4 T'. */
  shortcut?: string
  /** Additional chords that also reach this tool. */
  aliases?: string[]
  accepts?: HandoffKind[]
  /** Send to offers the tool only for files with these endings, for a tool that opens one format of a kind. */
  endings?: string[]
  /** Glyph shown on cards, the rail, and the tool header. */
  icon: LucideIcon
  /** The day it was added, as YYYY-MM-DD. It is marked New for 30 days, and then the mark goes by itself. */
  added?: string
  /** Replaced by `added`: a mark that is switched on by hand is never switched off. */
  isNew?: never
  /** Hindi title and blurb. Older tools keep theirs in lib/hiTools.ts. */
  hi?: { title: string; blurb: string }
  component: LazyExoticComponent<ComponentType>
}
