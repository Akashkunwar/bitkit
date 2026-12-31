/**
 * Runs inside the hidden page that engine.ts opens. Mermaid lives here and nowhere else: this page is not allowed to
 * contact any server but ours for code, so nothing written in a diagram can make it do so.
 */
import mermaid from 'mermaid'
import { sealDrawing } from './sealDrawing'
import type { Drawing } from './engine'

/** Clear, and as wide as it is high. Stands in for a picture that may not be fetched. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

/** Mermaid's own limit. Past it, it draws an apology in place of the diagram. */
const MOST = 50_000

// A picture shape waits for its picture before anything is drawn, and a refused one would fail the whole diagram.
const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!
Object.defineProperty(HTMLImageElement.prototype, 'src', {
  ...source,
  set(this: HTMLImageElement, value: string) {
    source.set!.call(this, /^\s*data:image\//i.test(value) ? value : BLANK)
  },
})

mermaid.initialize({
  startOnLoad: false,
  suppressErrorRendering: true,
  securityLevel: 'strict',
  maxTextSize: MOST,
  theme: 'default',
  // On every device, so letters keep the width they were measured at when the file is opened elsewhere.
  fontFamily: 'Arial, Helvetica, sans-serif',
  dompurifyConfig: {
    FORBID_TAGS: ['img', 'image', 'picture', 'style', 'video', 'audio', 'source', 'svg', 'form', 'input', 'button'],
    FORBID_ATTR: ['style', 'src', 'srcset', 'background', 'poster'],
  },
  // A diagram can carry settings of its own. These it may not touch.
  secure: [
    'secure',
    'securityLevel',
    'startOnLoad',
    'maxTextSize',
    'maxEdges',
    'suppressErrorRendering',
    'themeCSS',
    'fontFamily',
    'altFontFamily',
    'dompurifyConfig',
    'arrowMarkerAbsolute',
  ],
})

let count = 0

window.drawDiagram = async (code: string): Promise<Drawing> => {
  if (code.length > MOST) return { problem: 'long' }
  try {
    count += 1
    const { svg } = await mermaid.render(`diagram-${count}`, code)
    // Parsed into a page of its own that never loads anything, then written out as proper XML for a file.
    const drawing = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg')
    if (!drawing) return { problem: 'other', detail: '' }
    sealDrawing(drawing)
    return { svg: new XMLSerializer().serializeToString(drawing) }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // Each kind of diagram is a file of its own, fetched when it is first drawn.
    if (/dynamically imported module|importing a module script|module script failed/i.test(message)) {
      return { problem: 'engine' }
    }
    if (/No diagram type detected/i.test(message)) return { problem: 'kind' }
    const line = /\bon line (\d+)/i.exec(message)?.[1] ?? /\bline:? (\d+)/i.exec(message)?.[1]
    return line ? { problem: 'line', line: Number(line) } : { problem: 'other', detail: message.split('\n')[0] }
  }
}
