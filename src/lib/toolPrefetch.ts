import { fetchTool } from '../catalog/types'
import { toolForPath, type ToolMeta } from '../registry'
import { splitLanguage } from './localePath'
import { forgetMissing, isPartMissing } from './loadFailure'

/**
 * A pointer that only passes over a card on its way elsewhere is gone sooner
 * than this, and so is a finger that turns out to be scrolling.
 */
const RESTING_MS = 70

type Connection = { saveData?: boolean }

const asked = new Set<string>()

/** The tool a link leads to, or null when it leads elsewhere, to another tab, or to the page already open. */
export function toolBehind(target: EventTarget | null, here: Location = window.location): ToolMeta | null {
  const link = target instanceof Element ? target.closest('a[href]') : null
  if (!(link instanceof HTMLAnchorElement) || link.origin !== here.origin || link.hasAttribute('download')) return null
  if (link.target && link.target !== '_self') return null
  const { path } = splitLanguage(link.pathname)
  if (path === splitLanguage(here.pathname).path) return null
  return toolForPath(path) ?? null
}

async function prefetch(tool: ToolMeta): Promise<void> {
  if (asked.has(tool.id) || !navigator.onLine) return
  asked.add(tool.id)
  const known = isPartMissing()
  try {
    await fetchTool(tool)
  } catch {
    // Nobody has asked for this tool yet, so there is nothing to report. A press fetches it in earnest.
    // A part that the open page was already missing stays reported.
    asked.delete(tool.id)
    if (!known) forgetMissing()
  }
}

/**
 * Starts fetching a tool as soon as somebody shows they are about to open it: a
 * pointer resting on its link, the keyboard reaching it, or a finger or button
 * going down on it. One set of listeners serves every link on the site, whoever
 * draws it. Returns a function that takes them off.
 */
export function watchToolLinks(root: Document = document): () => void {
  let timer = 0
  const cancel = () => window.clearTimeout(timer)
  const soon = (event: Event) => {
    cancel()
    const tool = toolBehind(event.target)
    if (tool) timer = window.setTimeout(() => void prefetch(tool), RESTING_MS)
  }
  const look = (event: Event) => {
    // Looking around is not a reason to spend data that somebody asked to save.
    if ((navigator as Navigator & { connection?: Connection }).connection?.saveData) return
    if ((event as PointerEvent).pointerType !== 'touch') soon(event)
  }
  const press = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return soon(event)
    const tool = toolBehind(event.target)
    if (tool && event.button === 0) void prefetch(tool)
  }
  root.addEventListener('pointerover', look, { passive: true })
  root.addEventListener('focusin', look)
  root.addEventListener('pointerdown', press, { passive: true })
  // Sent when a touch becomes a scroll.
  root.addEventListener('pointercancel', cancel)
  return () => {
    cancel()
    root.removeEventListener('pointerover', look)
    root.removeEventListener('focusin', look)
    root.removeEventListener('pointerdown', press)
    root.removeEventListener('pointercancel', cancel)
  }
}
