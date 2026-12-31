/** The words of a page, laid invisibly over its picture so that they can be selected, copied and read aloud. */
import type { PageViewport } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'

/** Each layer with the block that stops a selection from running to the end of the page. */
const layers = new Map<HTMLElement, HTMLElement>()
let listening: AbortController | null = null

function rest(): void {
  for (const [layer, end] of layers) {
    layer.append(end)
    delete layer.dataset.selecting
  }
}

/**
 * Words are separate boxes. Between them the browser finds nothing to select
 * and jumps to the last word of the page. While a selection is made, one large
 * empty box sits right behind the word under the pointer to catch that.
 */
function follow(): void {
  const selection = document.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return
  const { anchorNode, focusNode } = selection
  const word = focusNode instanceof Element ? focusNode : focusNode?.parentElement
  const layer = word?.closest<HTMLElement>('.pvw-text')
  const end = layer && layers.get(layer)
  if (!word || !end || word === layer || word === end || !anchorNode) return
  layer.dataset.selecting = 'true'
  const backwards = Boolean(anchorNode.compareDocumentPosition(word) & Node.DOCUMENT_POSITION_PRECEDING)
  if (backwards) word.before(end)
  else word.after(end)
}

function watch(): void {
  if (listening || !layers.size) return
  listening = new AbortController()
  const { signal } = listening
  let down = false
  document.addEventListener(
    'pointerdown',
    (event) => {
      down = event.target instanceof Element && event.target.closest('.pvw-text') !== null
    },
    { signal },
  )
  for (const over of ['pointerup', 'pointercancel']) {
    document.addEventListener(
      over,
      () => {
        down = false
        rest()
      },
      { signal },
    )
  }
  document.addEventListener('selectionchange', () => down && follow(), { signal })
}

export async function fillTextLayer(
  layer: HTMLElement,
  content: TextContent,
  viewport: PageViewport,
  signal: AbortSignal,
): Promise<void> {
  const { pdfjs } = await import('../../lib/pdfjsRuntime')
  if (signal.aborted) return
  layer.replaceChildren()
  const words = new pdfjs.TextLayer({ textContentSource: content, container: layer, viewport })
  signal.addEventListener('abort', () => {
    words.cancel()
    layers.delete(layer)
    layer.replaceChildren()
    if (!layers.size) {
      listening?.abort()
      listening = null
    }
  })
  await words.render()
  if (signal.aborted) return
  const end = document.createElement('div')
  end.className = 'pvw-text-end'
  layer.append(end)
  layers.set(layer, end)
  watch()
}
