/**
 * A small window that stays above other programs (Document Picture-in-Picture,
 * in Chrome and Edge on a computer). It has no styles of its own, so the ones
 * of the page are copied in and kept in step.
 */

type PictureInPicture = {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>
}

const api = (): PictureInPicture | undefined =>
  typeof window === 'undefined'
    ? undefined
    : (window as { documentPictureInPicture?: PictureInPicture }).documentPictureInPicture

/** A browser refuses it to a page in a frame, such as a calculator on another site. */
export const canOpenMiniWindow = (): boolean => !!api() && window.parent === window

const isStyle = (node: Node): node is HTMLElement =>
  node instanceof HTMLStyleElement || (node instanceof HTMLLinkElement && node.rel === 'stylesheet')

/** Theme, text size and language are attributes of <html>. */
function copyLook(to: Document): void {
  const from = document.documentElement
  for (const { name } of [...to.documentElement.attributes]) {
    if (!from.hasAttribute(name)) to.documentElement.removeAttribute(name)
  }
  for (const { name, value } of [...from.attributes]) to.documentElement.setAttribute(name, value)
}

let current: Window | null = null
const followers = new Set<() => void>()

/** The window the visitor is in: the small one while it has the keyboard, or else the page. */
export const focusedWindow = (): Window & typeof globalThis =>
  (current?.document.hasFocus() ? current : window) as Window & typeof globalThis

/**
 * `setInterval` for clocks and timers. A browser slows down a page that is
 * covered by other programs, to one tick a minute in the end, but not the small
 * window on top of them. So the ticks come from that one while it is open.
 */
export function steadyInterval(run: () => void, ms: number): () => void {
  let host: Window = window
  let id = 0
  const start = () => {
    host = current ?? window
    id = host.setInterval(run, ms)
  }
  const move = () => {
    host.clearInterval(id)
    start()
  }
  start()
  followers.add(move)
  return () => {
    followers.delete(move)
    host.clearInterval(id)
  }
}

function setCurrent(next: Window | null): void {
  current = next
  for (const follow of [...followers]) follow()
}

/** Call it straight from a press. Rejects when the browser refuses. */
export async function openMiniWindow(title: string, size: { width: number; height: number }): Promise<Window> {
  const mini = await api()!.requestWindow(size)
  const doc = mini.document
  doc.title = title
  doc.body.className = 'mini-window'
  copyLook(doc)
  for (const node of document.head.childNodes) if (isStyle(node)) doc.head.append(node.cloneNode(true))

  const look = new MutationObserver(() => copyLook(doc))
  look.observe(document.documentElement, { attributes: true })
  // A part of the tool that loads later brings its own styles.
  const styles = new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) if (isStyle(node)) doc.head.append(node.cloneNode(true))
    }
  })
  styles.observe(document.head, { childList: true })
  setCurrent(mini)
  mini.addEventListener('pagehide', () => {
    look.disconnect()
    styles.disconnect()
    if (current === mini) setCurrent(null)
  })
  return mini
}
