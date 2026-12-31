import type { ToolMeta } from '../registry'

/** Developer tools that people also use for plain writing. */
const WORDS = new Set(['diff', 'encode', 'codes', 'cipher', 'seo', 'sitecopy'])
/** Tools for code that are listed under another heading. */
const CODE = new Set(['css', 'tailwind', 'svgtools', 'diagram', 'codetype', 'csvkit'])

/** Whether what is typed into a tool is code, which reads from the left whatever words are in it. */
export function writesCode(tool: Pick<ToolMeta, 'id' | 'category'> | undefined): boolean {
  if (!tool) return false
  return CODE.has(tool.id) || (tool.category === 'Developer' && !WORDS.has(tool.id))
}
