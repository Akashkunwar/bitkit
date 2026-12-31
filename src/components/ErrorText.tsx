import { useEffect, type ReactNode } from 'react'
import { useI18n } from '../lib/i18n'
import { plainError } from '../lib/plainError'
import { isFailure, noteProblem } from '../lib/problemLog'
import { CopyDetails } from './CopyDetails'

type Props = {
  /** Nothing is drawn while this is empty, so pass the error state straight in. */
  children?: ReactNode
  className?: string
  id?: string
  as?: 'p' | 'span' | 'div'
  /** "Copy details" beside the words. Left out, it shows for a failure and not for a mistake in what was typed. */
  report?: boolean
}

/** A problem, in words, read out by screen readers the moment it appears. */
export function ErrorText({ children, className, id, as: Tag = 'p', report }: Props) {
  const { language } = useI18n()
  const raw = typeof children === 'string' ? children : ''
  const shown = plainError(raw, language)
  const failure = raw !== '' && (report ?? (shown !== raw || isFailure(raw)))
  useEffect(() => {
    if (failure) noteProblem(raw)
  }, [failure, raw])
  if (children === undefined || children === null || children === false || children === '') return null
  return (
    <Tag id={id} className={className ? `status-bad ${className}` : 'status-bad'} role="alert">
      {typeof children === 'string' ? shown : children}
      {failure ? <CopyDetails message={raw} /> : null}
    </Tag>
  )
}
