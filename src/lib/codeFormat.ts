/**
 * HTML to Markdown. The code formatters and minifiers live in src/lib/code.
 *
 * HTML is parsed with the browser (or jsdom in tests) and sanitised on the
 * way back to Markdown, so a pasted page cannot carry a script into the
 * editor.
 */

import { sanitizeHtml } from './markdown'

function inlineToMd(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ')
  if (!(node instanceof HTMLElement)) return ''
  const tag = node.tagName.toLowerCase()
  const inner = [...node.childNodes].map((child) => inlineToMd(child)).join('')
  if (tag === 'strong' || tag === 'b') return `**${inner}**`
  if (tag === 'em' || tag === 'i') return `*${inner}*`
  if (tag === 'code') return `\`${inner}\``
  if (tag === 'br') return '\n'
  if (tag === 'a') {
    const href = node.getAttribute('href') ?? ''
    return href ? `[${inner || href}](${href})` : inner
  }
  return inner
}

function blockToMd(node: Node, listIndex: number | null): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent ?? '').trim()
    return text ? `${text}\n\n` : ''
  }
  if (!(node instanceof HTMLElement)) return ''
  const tag = node.tagName.toLowerCase()
  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1])
    return `${'#'.repeat(level)} ${inlineToMd(node).trim()}\n\n`
  }
  if (tag === 'p') return `${inlineToMd(node).trim()}\n\n`
  if (tag === 'pre') {
    const text = node.textContent ?? ''
    return `\`\`\`\n${text.replace(/\n$/, '')}\n\`\`\`\n\n`
  }
  if (tag === 'blockquote') {
    const inner = [...node.childNodes]
      .map((child) => blockToMd(child, null))
      .join('')
      .trim()
    return `${inner
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n')}\n\n`
  }
  if (tag === 'ul' || tag === 'ol') {
    const ordered = tag === 'ol'
    const items = [...node.children].filter((child) => child.tagName.toLowerCase() === 'li')
    return (
      items
        .map((item, index) => {
          const marker = ordered ? `${index + 1}. ` : '- '
          const text = [...item.childNodes]
            .map((child) => (child instanceof HTMLElement && /^(ul|ol)$/i.test(child.tagName) ? '' : inlineToMd(child)))
            .join('')
            .trim()
          return `${marker}${text}`
        })
        .join('\n') + '\n\n'
    )
  }
  if (tag === 'table') {
    const rows = [...node.querySelectorAll('tr')].map((row) =>
      [...row.children].map((cell) => inlineToMd(cell).trim().replaceAll('|', '\\|')),
    )
    if (!rows.length) return ''
    const head = rows[0]
    const line = head.map(() => '---').join(' | ')
    const body = rows.slice(1).map((row) => `| ${row.join(' | ')} |`)
    return `| ${head.join(' | ')} |\n| ${line} |\n${body.join('\n')}\n\n`
  }
  if (tag === 'img') {
    const alt = node.getAttribute('alt') ?? ''
    const src = node.getAttribute('src') ?? ''
    return src.startsWith('data:') ? '' : `![${alt}](${src})\n\n`
  }
  if (tag === 'li') return `${listIndex == null ? '- ' : `${listIndex}. `}${inlineToMd(node).trim()}\n`
  return [...node.childNodes].map((child) => blockToMd(child, null)).join('')
}

export function htmlToMarkdown(input: string): string {
  const clean = sanitizeHtml(input)
  const doc = new DOMParser().parseFromString(clean, 'text/html')
  const md = [...doc.body.childNodes].map((node) => blockToMd(node, null)).join('')
  return md.replace(/\n{3,}/g, '\n\n').trim()
}

export function markdownDocument(title: string, bodyHtml: string): string {
  const safeTitle = title.replace(/[<&]/g, (ch) => (ch === '<' ? '&lt;' : '&amp;'))
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
  body { font: 16px/1.55 ui-sans-serif, system-ui, sans-serif; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; color: #1c1915; }
  pre, code { font-family: ui-monospace, monospace; }
  pre { background: #f4f1ea; padding: 0.8rem 1rem; overflow: auto; }
  table { border-collapse: collapse; }
  td, th { border: 1px solid #d9d3c7; padding: 0.35rem 0.6rem; }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>
`
}
