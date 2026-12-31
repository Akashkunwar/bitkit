/**
 * Lets a file be dropped anywhere on the page, not only on the dashed box.
 *
 * Every DropZone signs up here. src/app/PageDrop.tsx listens to the window and
 * hands a stray drop to the box it fits best. Without it the browser opens the
 * file itself and the page, with everything on it, is gone.
 */

export type DropTarget = {
  element: () => HTMLElement | null
  accept: string
  take: (files: File[]) => void
  /** For a box that opens whole folders. Says whether it took the drop. */
  takeFolders?: (transfer: DataTransfer) => boolean
}

const targets = new Set<DropTarget>()

/** Offers a stray drop with a folder in it to the box on the page that opens folders, if there is one. */
export function dropFolders(transfer: DataTransfer): boolean {
  return [...targets].some((target) => !!target.element()?.offsetWidth && !!target.takeFolders?.(transfer))
}

export function registerDropTarget(target: DropTarget): () => void {
  targets.add(target)
  return () => {
    targets.delete(target)
  }
}

let pasteOwners = 0

/** A tool that listens for pasted files itself says so, and PageDrop then leaves a paste to it. */
export function ownPaste(): () => void {
  pasteOwners += 1
  return () => {
    pasteOwners -= 1
  }
}

export const pasteIsOwned = () => pasteOwners > 0

/** Some systems hand over a file with no type at all, so the ending has to do. */
const ENDINGS: Record<string, RegExp> = {
  image: /\.(jpe?g|jfif|png|gif|webp|avif|bmp|svg|ico|tiff?|hei[cf])$/i,
  audio: /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|aiff?|weba)$/i,
  video: /\.(mp4|m4v|mov|webm|mkv|avi|ogv)$/i,
  text: /\.(txt|md|csv|tsv|json|xml|html?|css|js|ts|ya?ml|toml|srt|vtt|log|ini|sql|py)$/i,
}

/** Reads an `accept` list the way the browser's file window does. An empty list takes everything. */
export function acceptsFile(accept: string, file: Pick<File, 'name' | 'type'>): boolean {
  const rules = accept
    .split(',')
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean)
  if (!rules.length) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return rules.some((rule) => {
    if (rule === '*' || rule === '*/*') return true
    if (rule.startsWith('.')) return name.endsWith(rule)
    if (rule.endsWith('/*')) {
      const group = rule.slice(0, -2)
      return type.startsWith(`${group}/`) || (!type && !!ENDINGS[group]?.test(name))
    }
    return type === rule || (rule === 'application/pdf' && name.endsWith('.pdf'))
  })
}

function distance(box: DOMRect, x: number, y: number): number {
  const dx = Math.max(box.left - x, 0, x - box.right)
  const dy = Math.max(box.top - y, 0, y - box.bottom)
  return Math.hypot(dx, dy)
}

/** The box that takes most of these files and, between equals, the nearest one. */
export function pickDropTarget(files: File[], x: number, y: number): DropTarget | null {
  let best: { target: DropTarget; fits: number; away: number } | null = null
  for (const target of targets) {
    const box = target.element()?.getBoundingClientRect()
    if (!box || (!box.width && !box.height)) continue
    const fits = files.filter((file) => acceptsFile(target.accept, file)).length
    if (!fits) continue
    const away = distance(box, x, y)
    if (!best || fits > best.fits || (fits === best.fits && away < best.away)) best = { target, fits, away }
  }
  return best?.target ?? null
}
