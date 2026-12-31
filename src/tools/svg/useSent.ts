import { useEffect, useRef } from 'react'

/** Gives files that came from another tool to this screen, once for each batch. */
export function useSent(sent: File[], take: (files: File[]) => void): void {
  const latest = useRef(take)
  latest.current = take
  const done = useRef<File[] | null>(null)
  useEffect(() => {
    if (!sent.length || done.current === sent) return
    done.current = sent
    latest.current(sent)
  }, [sent])
}
