import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '../lib/markdown'
import { writesCode } from '../lib/writesCode'
import { getTool } from '../registry'

describe('text that starts from the right', () => {
  it('lets each part of a Markdown page choose its side', () => {
    const html = renderMarkdown('# שלום\n\nمرحبا بالعالم.\n\n- [ ] ایک\n\n> hello\n\n| a | ب |\n|---|---|\n| 1 | ٢ |')
    for (const tag of ['h1', 'p', 'th', 'td']) expect(html).toMatch(new RegExp(`<${tag}[^>]*dir="auto"`))
    // The bullets, the bar of a quote and the order of the columns go by the first letter inside.
    expect(html).toMatch(/<ul[^>]*dir="rtl"/)
    expect(html).toMatch(/<blockquote[^>]*dir="ltr"/)
    expect(renderMarkdown('| ب | a |\n|---|---|\n| 1 | 2 |')).toMatch(/<table[^>]*dir="rtl"/)
    expect(html).toContain('id="h-')
  })

  it('leaves a page without such words as it was', () => {
    expect(renderMarkdown('# Hello\n\nनमस्ते')).not.toContain('dir=')
  })

  it('does not touch tags shown as code', () => {
    expect(renderMarkdown('`<p>` שלום')).toContain('&lt;p&gt;')
  })

  it('keeps code on the left and lets writing tools turn', () => {
    expect(writesCode(getTool('json'))).toBe(true)
    expect(writesCode(getTool('diff'))).toBe(false)
    expect(writesCode(getTool('notes'))).toBe(false)
    expect(writesCode(undefined)).toBe(false)
  })
})
