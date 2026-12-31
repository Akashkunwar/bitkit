import { useEffect, useState } from 'react'

export function canFillDisplay(): boolean {
  return Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen)
}

/** Call from a click: browsers refuse it otherwise. Resolves to false when refused. */
export function fillDisplay(): Promise<boolean> {
  if (!canFillDisplay()) return Promise.resolve(false)
  return document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(
    () => true,
    () => false,
  )
}

export function leaveFullDisplay() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
}

export function useFullDisplay(): boolean {
  const [full, setFull] = useState(() => Boolean(document.fullscreenElement))
  useEffect(() => {
    const read = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', read)
    return () => document.removeEventListener('fullscreenchange', read)
  }, [])
  return full
}

export function useCalmMotion(): boolean {
  const [calm] = useState(
    () =>
      document.documentElement.dataset.motion === 'off' ||
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  )
  return calm
}
