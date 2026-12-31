/**
 * Spoken messages for people using a screen reader.
 *
 * A live region only works if it is on the page before its text changes, so
 * there is one, kept by the shell (src/app/Announcer.tsx). Anything in the app
 * can speak through it, including plain functions that draw nothing.
 */

type Speaker = (message: string) => void

let speaker: Speaker | null = null

export function announce(message: string): void {
  if (message.trim()) speaker?.(message.trim())
}

export function bindAnnouncer(next: Speaker): () => void {
  speaker = next
  return () => {
    if (speaker === next) speaker = null
  }
}
