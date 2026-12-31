/** The marks RichText turns into links, bold and code. Shared with the checks that every link leads somewhere. */
export const RICH_TEXT_MARK = /\[\[([\w-]+)(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g

/** The same words with the marks taken off, for places that hold only text, such as search engine data. */
export function plainText(text: string, toolName: (id: string) => string): string {
  return text.replace(
    RICH_TEXT_MARK,
    (_all, toolId?: string, toolWords?: string, words?: string, _href?: string, bold?: string, code?: string) =>
      toolId ? (toolWords ?? toolName(toolId)) : (words ?? bold ?? code ?? ''),
  )
}
