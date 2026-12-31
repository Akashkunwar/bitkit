import { useSyncExternalStore } from 'react'

/**
 * The last things that went wrong in this tab, so a visitor who wants to report
 * one has something to paste. Nothing here is sent: it is read only when the
 * visitor copies the details or opens the report form.
 */

export type Problem = {
  at: number
  /** The page, without what was typed into its address. */
  page: string
  message: string
  /** The first lines of the stack, for one that no tool handled. */
  stack?: string
}

export const PROBLEMS_KEY = 'bitkit-problems'
const KEEP = 20
const LONGEST = 300

/** Not failures of the site: the browser's own noise, extensions, and work the visitor stopped. */
const NOISE = /^(?:ResizeObserver loop|Script error\.?$)|\babort(?:ed)?\b|cancell?ed|extension context/i

/** Only the mode is kept from an address: other parts of it can hold something the visitor typed. */
export function pageName(): string {
  const mode = new URLSearchParams(window.location.search).get('mode')
  return `${window.location.pathname}${mode && /^[\w-]{1,40}$/.test(mode) ? `?mode=${mode}` : ''}`
}

export function problems(): Problem[] {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(PROBLEMS_KEY) ?? '[]')
    if (!Array.isArray(kept)) return []
    return kept.filter(
      (item: Partial<Problem> | null): item is Problem =>
        typeof item?.at === 'number' && typeof item.page === 'string' && typeof item.message === 'string',
    )
  } catch {
    return []
  }
}

const shortStack = (stack: string) =>
  stack
    .split('\n')
    .map((line) => line.trim().replace(/[?#][^\s:)]*/g, ''))
    .filter((line) => /:\d+/.test(line))
    .slice(0, 6)
    .join('\n')

export function noteProblem(message: string, stack?: string): void {
  const text = message.trim().slice(0, LONGEST)
  if (!text) return
  const page = pageName()
  const before = problems()
  const last = before.at(-1)
  // The same words shown again are the same problem.
  if (last?.message === text && last.page === page) before.pop()
  const next: Problem = { at: Date.now(), page, message: text }
  const lines = stack ? shortStack(stack) : last?.message === text ? last.stack : undefined
  if (lines) next.stack = lines
  try {
    sessionStorage.setItem(PROBLEMS_KEY, JSON.stringify([...before, next].slice(-KEEP)))
  } catch {
    /* private mode, or full */
  }
}

/** The last few, one to a line and newest first. `page` keeps only those of one page. */
export function problemLines(most = 5, page?: string): string[] {
  return problems()
    .filter((item) => !page || item.page === page)
    .slice(-most)
    .reverse()
    .map(({ at, page: where, message, stack }) => {
      const time = new Date(at).toISOString().slice(0, 19).replace('T', ' ')
      return `${time} UTC, ${where}: ${message}${stack ? `\n${stack.replace(/^/gm, '  ')}` : ''}`
    })
}

// ---- Failures that no tool handled, such as one inside a button press ----

let unhandled: string | null = null
const listeners = new Set<() => void>()

function setUnhandled(next: string | null): void {
  if (unhandled === next) return
  unhandled = next
  for (const listener of listeners) listener()
}

export const forgetUnhandled = () => setUnhandled(null)

export function useUnhandled(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => unhandled,
    () => null,
  )
}

/** Something thrown is not always an Error: libraries throw strings and plain objects too. */
function describe(reason: unknown): { message: string; stack?: string } {
  if (reason instanceof Error || (reason && typeof reason === 'object' && 'message' in reason)) {
    const { name, message, stack } = reason as Error
    return { message: name && name !== 'Error' ? `${name}: ${message}` : String(message), stack }
  }
  return { message: typeof reason === 'string' ? reason : 'Something was thrown without a message' }
}

function caught(reason: unknown): void {
  const { message, stack } = describe(reason)
  // Code that an extension put into the page is not ours to explain.
  if (NOISE.test(message) || /\b(?:chrome|moz|safari-web)-extension:/.test(stack ?? '')) return
  noteProblem(message, stack)
  setUnhandled(message)
}

/** Called once, when the app starts. */
export function watchProblems(): () => void {
  const onError = (event: ErrorEvent) => caught(event.error ?? event.message)
  const onRejection = (event: PromiseRejectionEvent) => caught(event.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}

/**
 * Whether a message shown by a tool says that something failed, which is worth
 * a report, rather than asking the visitor to change what they typed.
 */
export function isFailure(message: string): boolean {
  return (
    /could(?: not|n[’']t)\b(?! (?:copy|find))|\bfailed\b|went wrong|did(?: not|n[’']t) (?:work|load|finish|open|start)|stopped (?:working|early)|out of memory|\bdamaged\b/i.test(
      message,
    ) ||
    /^\w*Error\b|is not a function|is (?:undefined|null)\b|^Cannot (?:read|set) propert/.test(message) ||
    /नहीं (?:खुल|पढ़|बन|चल|लोड|हो सक)|गड़बड़|ख़राब|खराब/.test(message)
  )
}
