import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getTool } from '../../registry'
import { toolText } from '../../lib/hiTools'
import { useI18n } from '../../lib/i18n'
import { RICH_TEXT_MARK } from './richTextMarks'

/**
 * One line of copy with the few marks our own pages need: `[[compress]]` links
 * a tool by its id and shows its current name, `[[compress|your words]]` shows
 * other words, `[words](/privacy)` links a page or a site, and `**bold**` and
 * backticks do what they do in Markdown. Only for text written in this repo.
 */
export function RichText({ text }: { text: string }) {
  const { language } = useI18n()
  const parts: ReactNode[] = []
  let at = 0
  for (const match of text.matchAll(RICH_TEXT_MARK)) {
    parts.push(text.slice(at, match.index))
    at = match.index + match[0].length
    const [, toolId, toolWords, words, href, bold, code] = match
    const key = match.index
    if (toolId) {
      const tool = getTool(toolId)
      const label = toolWords ?? (tool ? toolText(language, tool).title : toolId)
      parts.push(
        tool ? (
          <Link key={key} to={tool.path}>
            {label}
          </Link>
        ) : (
          label
        ),
      )
    } else if (href) {
      parts.push(
        href.startsWith('/') ? (
          <Link key={key} to={href}>
            {words}
          </Link>
        ) : (
          <a key={key} href={href} target="_blank" rel="noreferrer noopener">
            {words}
          </a>
        ),
      )
    } else if (bold) parts.push(<strong key={key}>{bold}</strong>)
    else parts.push(<code key={key}>{code}</code>)
  }
  parts.push(text.slice(at))
  return <>{parts}</>
}
