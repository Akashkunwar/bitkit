import { copyText } from './useCopied'

/**
 * Copies text with its formatting, so italics survive a paste into Word or
 * Google Docs, and with a plain version for everywhere else. Where the browser
 * cannot do that, the plain text is copied.
 */
export async function copyRich(html: string, text: string): Promise<boolean> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      }),
    ])
    return true
  } catch {
    return copyText(text)
  }
}
