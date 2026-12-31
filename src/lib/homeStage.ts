import { fileFromPaste, recognise, type Pasted } from './pasteKind'

/**
 * A paste or drop on Home, held until the home page paints the tool list. It
 * stays here while the visitor looks at a tool, so Back shows the list again.
 * File bytes stay in memory for this tab only.
 */

export type HomeStage = {
  id: number
  files: File[]
  /** What was pasted, when it was text and not a file. */
  pasted: Pasted | null
}

let staged: HomeStage | null = null
let seq = 0
const listeners = new Set<() => void>()

function publish(next: HomeStage | null): void {
  staged = next
  for (const listener of listeners) listener()
}

/** Returns the files worth keeping for the next tool: a pasted table is one, a login token is not. */
export function stageHomeInput(files: File[], text = ''): File[] {
  const pasted = files.length ? null : recognise(text)
  const file = pasted && fileFromPaste(pasted)
  const all = file ? [file] : files
  if (all.length || pasted) publish({ id: (seq += 1), files: all, pasted })
  return all
}

export function peekHomeInput(): HomeStage | null {
  return staged
}

export function clearHomeInput(): void {
  if (staged) publish(null)
}

export function subscribeHomeInput(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Turns a pasted block into a file the existing drop router already understands. */
export function fileFromPastedText(text: string): File {
  const pasted = recognise(text)
  return (pasted && fileFromPaste(pasted)) ?? new File([text], 'pasted.txt', { type: 'text/plain' })
}
