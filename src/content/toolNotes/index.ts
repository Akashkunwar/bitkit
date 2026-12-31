import type { Language } from '../../lib/i18n'

/**
 * Fuller help for the tools people look for most: how to use them, what they
 * open and save, their limits, and the questions people ask. One file per tool,
 * named after the tool's id, with both languages side by side.
 *
 * src/prerender/help.ts puts these words under the tool, in its static page and
 * in the FAQ data for search engines. They win over src/content/toolHelp.ts.
 * Every text may use the marks RichText knows, such as [[compress]], which
 * links a tool and shows its current name.
 *
 * When you change what a tool can do, change its file in the same edit.
 */
export type ToolNotes = {
  steps: string[]
  /** What it opens and what it saves, without a full stop when it is only a list. */
  opens?: string
  saves?: string
  limits: string[]
  questions: { q: string; a: string }[]
}

export type BilingualNotes = Record<Language, ToolNotes>

const files = import.meta.glob<{ default: BilingualNotes }>(['./*.ts', '!./index.ts'], { eager: true })

export const TOOL_NOTES: Record<string, BilingualNotes> = Object.fromEntries(
  Object.entries(files).map(([file, module]) => [file.slice(2, -3), module.default]),
)
