/**
 * Draws Mermaid diagrams in a hidden page of their own.
 *
 * A diagram is text from anywhere, and Mermaid knows many ways to pull in a picture, a font or a style from the web.
 * The browser itself refuses them all here: the page carries a policy under which only this app's code may load.
 */
import frameUrl from './mermaidFrame?worker&url'

export type Drawing =
  | { svg: string }
  | { problem: 'line'; line: number }
  | { problem: 'other'; detail: string }
  /** No known kind of diagram at the top, too long, or a part of the engine that did not arrive. */
  | { problem: 'kind' | 'long' | 'engine' }

export type DiagramEngine = { draw: (code: string) => Promise<Drawing>; close: () => void }

declare global {
  interface Window {
    drawDiagram?: (code: string) => Promise<Drawing>
  }
}

export function drawingPolicy(origin: string): string {
  return [
    "default-src 'none'",
    `script-src ${origin}`,
    "style-src 'unsafe-inline'",
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}

/**
 * Rejects when the engine cannot be fetched. Every call opens a new page, because a browser may remember that a module
 * failed for as long as the old one is open.
 */
export function openDiagramEngine(): Promise<DiagramEngine> {
  const src = new URL(frameUrl, window.location.href)
  const frame = document.createElement('iframe')
  frame.title = 'Mermaid'
  frame.tabIndex = -1
  frame.setAttribute('aria-hidden', 'true')
  // Out of sight but laid out, since every label has to be measured.
  frame.style.cssText =
    'position:fixed;left:-3000px;top:0;width:1200px;height:900px;border:0;visibility:hidden;pointer-events:none'
  frame.srcdoc =
    '<!doctype html><html><head><meta charset="utf-8">' +
    `<meta http-equiv="Content-Security-Policy" content="${drawingPolicy(src.origin)}">` +
    '<meta name="referrer" content="no-referrer">' +
    `<script type="module" src="${src.href}"></script></head><body></body></html>`
  return new Promise((resolve, reject) => {
    // Comes once the script has run, or has failed to arrive.
    frame.onload = () => {
      const draw = frame.contentWindow?.drawDiagram
      if (draw) return resolve({ draw, close: () => frame.remove() })
      frame.remove()
      reject(new Error('The diagram engine did not load.'))
    }
    document.body.append(frame)
  })
}
