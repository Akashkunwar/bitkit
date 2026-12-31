import type { Edit } from '../../lib/noteText'

/** Writes a change the way typing does, so the browser's own undo knows about it. */
export function typeInto(area: HTMLTextAreaElement, next: Edit, onChange: (value: string) => void): void {
  const before = area.value
  let head = 0
  while (head < before.length && before[head] === next.body[head]) head += 1
  let tail = 0
  while (
    tail < Math.min(before.length, next.body.length) - head &&
    before[before.length - 1 - tail] === next.body[next.body.length - 1 - tail]
  )
    tail += 1
  const words = next.body.slice(head, next.body.length - tail)
  area.focus({ preventScroll: true })
  area.setSelectionRange(head, before.length - tail)
  const page = area.ownerDocument
  const done = page.execCommand?.(words ? 'insertText' : 'delete', false, words) && area.value === next.body
  if (!done) onChange(next.body)
  // Without the command React puts the new text in first.
  const choose = () => area.setSelectionRange(next.start, next.end)
  if (done) choose()
  else requestAnimationFrame(choose)
}
