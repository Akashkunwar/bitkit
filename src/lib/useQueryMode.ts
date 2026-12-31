import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { jobForPath } from './jobPages'

/**
 * Keeps a tool's mode in the address (`/finance?mode=sip`), so a link, a
 * bookmark or a refresh opens that screen. A page such as /rotate-pdf starts on
 * its own mode. A second choice inside a mode can have a `name` of its own.
 */
export function useQueryMode<T extends string>(
  allowed: readonly T[],
  standard: T,
  name = 'mode',
): [T, (next: T) => void] {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const job = jobForPath(useLocation().pathname)?.mode
  const known = (value: string | null | undefined): value is T =>
    !!value && (allowed as readonly string[]).includes(value)
  const fallback = name === 'mode' && known(job) ? job : standard
  const raw = params.get(name)
  const mode = known(raw) ? raw : fallback

  const put = useRef((_next: T) => undefined as void)
  put.current = (next) => {
    // The address bar is ahead of `params` when two choices change at once.
    const search = new URLSearchParams(window.location.search)
    if (next === fallback) search.delete(name)
    else search.set(name, next)
    void navigate({ search: search.toString() }, { replace: true })
  }
  const setMode = useCallback((next: T) => put.current(next), [])
  return [mode, setMode]
}

/**
 * The same for a tool that also remembers its last mode. `saved` arrives a
 * moment after the first render; the address then shows it, so the link that is
 * copied opens the screen that is on show.
 */
export function useSavedMode<T extends string>(
  allowed: readonly T[],
  standard: T,
  saved: T,
  save: (next: T) => void,
): [T, (next: T) => void] {
  const [mode, setMode] = useQueryMode(allowed, standard)
  const put = useRef(save)
  put.current = save
  const chosen = useRef(false)
  const asked = jobForPath(useLocation().pathname)?.mode
  useEffect(() => {
    // An address that names a mode was asked for, so it wins over the last one.
    if (chosen.current || asked || saved === standard) return
    if (new URLSearchParams(window.location.search).has('mode')) return
    chosen.current = true
    setMode(saved)
  }, [saved, standard, asked, setMode])
  const choose = useCallback(
    (next: T) => {
      chosen.current = true
      setMode(next)
      put.current(next)
    },
    [setMode],
  )
  return [mode, choose]
}
