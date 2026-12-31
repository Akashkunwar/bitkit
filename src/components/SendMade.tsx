import { useCallback, useMemo, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { ErrorText } from './ErrorText'
import { SendTo } from './SendTo'

type Made = Blob | File[] | null

type Props = {
  from: string
  /** The name of the finished file, with its ending. */
  name: string
  type?: string
  /** How many files `make` gives, so that tools for several files are offered. */
  count?: number
  /** Draws the result when a tool or Share is pressed. Null while there is nothing to draw. */
  make: (() => Made | Promise<Made>) | null
}

/** `SendTo` for a tool that makes its file only when asked, such as one that draws on a canvas. */
export function SendMade({ from, name, type = 'image/png', count = 1, make }: Props) {
  const { language } = useI18n()
  const [failed, setFailed] = useState<string | null>(null)
  const latest = useRef({ name, type, make, language })
  latest.current = { name, type, make, language }

  const standIns = useMemo(
    () => Array.from({ length: Math.min(count, 2) }, () => new File([], name, { type })),
    [count, name, type],
  )
  const prepare = useCallback(async () => {
    const { name, type, make, language } = latest.current
    setFailed(null)
    try {
      const made = (await make?.()) ?? null
      return made instanceof Blob ? [new File([made], name, { type: made.type || type })] : made
    } catch (error) {
      const fallback = language === 'hi' ? 'फ़ाइल नहीं बन सकी।' : 'Could not make the file.'
      setFailed(error instanceof Error && error.message ? error.message : fallback)
      return null
    }
  }, [])

  if (!make) return null
  return (
    <>
      <SendTo from={from} files={standIns} prepare={prepare} />
      <ErrorText>{failed}</ErrorText>
    </>
  )
}
