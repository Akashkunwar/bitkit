import type { Language } from '../../lib/i18n'
import type { ToolHelp } from '../toolHelp'
import calculators from './calculators'
import developer from './developer'

/** Words for the pages in src/lib/jobPages.ts, by address, with both languages side by side. */
export type BothLanguages = Record<string, Record<Language, ToolHelp>>

const GROUPS: BothLanguages = { ...calculators, ...developer }

/** One language of them, for jobHelp.ts and jobHelpHi.ts. */
export const jobWords = (language: Language): Record<string, ToolHelp> =>
  Object.fromEntries(Object.entries(GROUPS).map(([path, words]) => [path, words[language]]))
