import type { ReactNode } from 'react'

type Props = {
  /** What happened, or null for nothing yet. */
  children?: ReactNode
  /** What is happening now. Shown instead of `children` while it is there. */
  busy?: string | false | null
  /** `ok` for something finished, `quiet` for a plain note. */
  tone?: 'ok' | 'quiet'
  className?: string
}

/**
 * One line that says what a job is doing or has done, such as "Merged 2 files,
 * 600 pages, ready to save". Keep it on the page while it is empty: a screen
 * reader only notices text that changes inside a box it already knows.
 */
export function StatusText({ children, busy, tone = 'ok', className }: Props) {
  const text = busy || children
  const empty = text === undefined || text === null || text === false || text === ''
  return (
    <div className={className ? `status-line ${className}` : 'status-line'} role="status">
      {empty ? null : <p className={tone === 'ok' && !busy ? 'status-ok' : 'hint'}>{text}</p>}
    </div>
  )
}
