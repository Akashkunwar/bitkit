import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

/** Long enough for a tool to load on a slow line. */
const GIVE_UP_MS = 15_000

/** The heading or list entry a link points at. Its scrolling is done by usePageScroll. */
function partOf(main: HTMLElement, hash: string): HTMLElement | null {
  const part = hash.length > 1 ? document.getElementById(hash.slice(1)) : null
  return part && main.contains(part) ? part : null
}

/**
 * Puts the keyboard on the title of a page when it opens.
 *
 * Following a link in a single-page app leaves focus on nothing, so a screen
 * reader says nothing and Tab starts again from the menu. Focusing the h1
 * reads out the new title and makes the page's first control the next stop.
 * A link to one part of a page, such as /terms#money, focuses that part.
 * The first page of a visit is left to the browser, which announces it itself.
 */
export function usePageFocus(): void {
  const { pathname, hash } = useLocation()
  const shown = useRef(pathname)
  const before = useRef<Element | null>(null)
  const part = useRef(hash)
  part.current = hash
  // Read while drawing: once the new page is in place, the old focus is gone.
  if (shown.current !== pathname) before.current = document.activeElement

  useEffect(() => {
    if (shown.current === pathname) return undefined
    shown.current = pathname
    const main = document.getElementById('main')
    if (!main) return undefined

    const tryFocus = (): boolean => {
      // An open dialog keeps the keyboard and gives it back when it closes.
      if (document.querySelector('dialog[open], .sheet-backdrop')) return true
      // The phone menu is still closing, and nothing behind it can take focus yet.
      if (main.closest('[inert]')) return false
      // The new page put it somewhere better itself, such as in a search box.
      const active = document.activeElement
      if (active !== before.current && main.contains(active)) return true
      const title = main.querySelector<HTMLElement>('h1')
      if (!title) return false
      const goal = partOf(main, part.current) ?? title
      // A heading cannot take focus by itself. A button or field can, and keeps its place for Tab.
      if (goal.tabIndex < 0) goal.tabIndex = -1
      goal.focus({ preventScroll: true })
      return true
    }
    if (tryFocus()) return undefined

    // The tool is still loading, so wait for its title.
    let timer = 0
    const observer = new MutationObserver(() => {
      if (tryFocus()) stop()
    })
    const stop = () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
    observer.observe(main, { childList: true, subtree: true })
    const covered = main.closest('[inert]')
    if (covered) observer.observe(covered, { attributes: true, attributeFilter: ['inert'] })
    timer = window.setTimeout(stop, GIVE_UP_MS)
    return stop
  }, [pathname])
}
