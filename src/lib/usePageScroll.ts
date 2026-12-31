import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * Where the page sits after a navigation.
 *
 * A single-page app swaps the content but leaves the window where it was, so a
 * tool opened from far down Home used to appear already scrolled past its
 * title. New pages start at the top, Back and Forward return to where you
 * were, and a tool that only rewrites its own address (?mode=) never moves.
 */

type Place = { pathname: string; search: string; hash: string; key: string }
type NavType = 'POP' | 'PUSH' | 'REPLACE'

export type ScrollMove = 'top' | 'anchor' | 'restore' | 'keep'

/** Entries the router did not create all share the key "default", so the address is part of the id. */
export function entryId(place: Place): string {
  return `${place.key} ${place.pathname}${place.search}${place.hash}`
}

/** `sameLink`: the visitor chose a link to the exact page they are already on. */
export function scrollMove(from: Place | null, to: Place, type: NavType, sameLink = false): ScrollMove {
  if (!from) return to.hash ? 'anchor' : 'keep'
  const samePage = from.pathname === to.pathname
  if (type === 'POP') {
    // A plain #link on the page: the browser has already scrolled to it.
    if (samePage && from.search === to.search && to.hash && to.key === 'default') return 'keep'
    return 'restore'
  }
  if (type === 'REPLACE' && samePage && !sameLink) return 'keep'
  return to.hash ? 'anchor' : 'top'
}

/** Stop trying if the page never grows tall enough. */
const GIVE_UP_MS = 4000
/** Sections that load a moment later (recent tools, a saved draft) must not push the page off its spot. */
const SETTLE_MS = 400

/** Repeats `place` each frame until it holds, and lets go the moment the visitor does anything. */
function settle(place: () => boolean, onEnd: () => void): () => void {
  const listeners = new AbortController()
  const started = performance.now()
  let reached = 0
  let frame = 0
  const stop = () => {
    window.cancelAnimationFrame(frame)
    listeners.abort()
    onEnd()
  }
  const tick = () => {
    const now = performance.now()
    if (place() && !reached) reached = now
    if (reached ? now - reached > SETTLE_MS : now - started > GIVE_UP_MS) stop()
    else frame = window.requestAnimationFrame(tick)
  }
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(type, stop, { passive: true, signal: listeners.signal })
  }
  tick()
  return stop
}

function goTo(top: number): boolean {
  if (Math.abs(window.scrollY - top) > 1) window.scrollTo(0, top)
  return Math.abs(window.scrollY - top) <= 1
}

/** The link that was followed, and how far down the screen it stood. `nth` tells two links to one page apart. */
type Leaving = { section: string; href: string; nth: number; top: number; scrollY: number }

const linksTo = (section: Element | null, href: string) =>
  [...(section?.querySelectorAll('a') ?? [])].filter((link) => link.href === href)

function leavingBy(link: HTMLAnchorElement): Leaving | null {
  const section = link.closest('#main section[id]')
  if (!section) return null
  return {
    section: section.id,
    href: link.href,
    nth: linksTo(section, link.href).indexOf(link),
    top: link.getBoundingClientRect().top,
    scrollY: window.scrollY,
  }
}

/**
 * Where to scroll so the followed link is back where it was. The page can come
 * back longer above that spot (Home adds the tool to Recent), so the link is a
 * better guide than the old number.
 */
function spotOf({ section, href, nth, top }: Leaving): number | null {
  const link = linksTo(document.getElementById(section), href)[nth]
  return link ? Math.max(0, Math.round(window.scrollY + link.getBoundingClientRect().top - top)) : null
}

function goToAnchor(hash: string): boolean {
  let id = hash.slice(1)
  try {
    id = decodeURIComponent(id)
  } catch {
    /* A stray % in the address: use it as it is. */
  }
  const target = document.getElementById(id)
  target?.scrollIntoView()
  return !!target
}

function isFreshVisit(): boolean {
  const [entry] = performance.getEntriesByType?.('navigation') ?? []
  return !entry || (entry as PerformanceNavigationTiming).type === 'navigate'
}

const MAX_ENTRIES = 100

/**
 * Phones drop a page from memory while another app is open, and the browser's
 * own restore runs before the tools are on screen. So the spots outlive a
 * reload, in this tab only.
 */
const SPOTS_KEY = 'bitkit-scroll'

function savedSpots(): Map<string, number> {
  const spots = new Map<string, number>()
  try {
    const list: unknown = JSON.parse(sessionStorage.getItem(SPOTS_KEY) ?? '[]')
    if (!Array.isArray(list)) return spots
    for (const item of list) {
      if (Array.isArray(item) && typeof item[0] === 'string' && Number.isFinite(item[1])) spots.set(item[0], item[1])
    }
  } catch {
    /* Storage is off, or the value is damaged: start without any. */
  }
  return spots
}

function saveSpots(spots: Map<string, number>): void {
  try {
    sessionStorage.setItem(SPOTS_KEY, JSON.stringify([...spots]))
  } catch {
    /* Storage is off or full. */
  }
}

export function usePageScroll(): void {
  const location = useLocation()
  const type = useNavigationType()
  const shown = useRef<Place | null>(null)
  const settling = useRef<(() => void) | null>(null)
  const sameLink = useRef(false)
  const [spots] = useState(savedSpots)
  const positions = useRef(spots)
  const leaving = useRef(new Map<string, Leaving>())

  useEffect(() => {
    const remember = () => {
      const place = shown.current
      if (!place || settling.current) return
      // While the next page is still loading the address has moved on but the
      // old page is on screen, so its position would be filed under the wrong one.
      const state = window.history.state as { key?: string } | null
      if ((state?.key ?? 'default') !== place.key) return
      const saved = positions.current
      const id = entryId(place)
      saved.delete(id)
      saved.set(id, window.scrollY)
      if (saved.size > MAX_ENTRIES) {
        const oldest = saved.keys().next().value!
        saved.delete(oldest)
        leaving.current.delete(oldest)
      }
    }
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null
      sameLink.current = !!link && link.href === window.location.href
      const by = link && shown.current ? leavingBy(link) : null
      if (!by) return
      const id = entryId(shown.current!)
      leaving.current.set(id, by)
      positions.current.set(id, by.scrollY)
    }
    window.addEventListener('scroll', remember, { passive: true })
    const onLeave = () => saveSpots(positions.current)
    window.addEventListener('pagehide', onLeave)
    // Capture: the router changes the address before a bubbling listener runs.
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('scroll', remember)
      window.removeEventListener('pagehide', onLeave)
      document.removeEventListener('click', onClick, true)
    }
  }, [])

  // Before paint, so the new page is never seen at the old position.
  useLayoutEffect(() => {
    const from = shown.current
    if (from && entryId(from) === entryId(location)) return
    shown.current = location
    settling.current?.()

    // A reload, or Back from another site, is a return to this page too.
    const move = from || isFreshVisit() ? scrollMove(from, location, type, sameLink.current) : 'restore'
    sameLink.current = false
    const hold = (place: () => boolean) => {
      let ended = false
      const stop = settle(place, () => {
        ended = true
        settling.current = null
      })
      if (!ended) settling.current = stop
    }

    if (move === 'top') goTo(0)
    if (move === 'anchor') {
      if (from) goTo(0)
      hold(() => goToAnchor(location.hash))
    }
    if (move === 'restore') {
      // Without a saved spot the browser's own restore stands.
      const top = positions.current.get(entryId(location))
      const by = leaving.current.get(entryId(location))
      if (top !== undefined) {
        // Scrolled on after the click, for example while the tool was loading: the number is right.
        const followed = by && Math.abs(by.scrollY - top) <= 1 ? by : null
        hold(() => goTo((followed && spotOf(followed)) ?? top))
      }
    }
  }, [location, type])
}
