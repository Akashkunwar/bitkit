import { useEffect, type RefObject } from 'react'
import { hudPlace, padSide, type Room, type Span } from '../../../lib/games/frame'

/** A phone held sideways: too short for anything above or below the stage. The same query is used in games.css. */
export const SHORT_LANDSCAPE = '(orientation: landscape) and (max-height: 560px)'

const spanOf = (el: Element): Span => {
  const box = el.getBoundingClientRect()
  return { left: box.left, right: box.right }
}

/** The boxes of everything pressed on the pad. A d-pad counts as one control, a row of buttons as several. */
function padControls(pad: HTMLElement): Span[] {
  const groups = Array.from(pad.querySelectorAll('.game-dpad, .game-pad-actions'))
  const loose = Array.from(pad.querySelectorAll('button')).filter(
    (button) => !groups.some((group) => group.contains(button)),
  )
  return [...groups, ...loose].map(spanOf)
}

/**
 * Keeps the measured heights of the HUD and touch pad in CSS variables, so
 * the stage can size itself to what is left of the screen. A pad with nothing
 * to press, only a hint, is marked so it stays under the stage.
 */
export function useFrameMetrics(
  frame: RefObject<HTMLDivElement | null>,
  hud: RefObject<HTMLDivElement | null>,
  pad: RefObject<HTMLDivElement | null>,
  watch: unknown,
) {
  useEffect(() => {
    const root = frame.current
    if (!root || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const hudBox = hud.current
      const padBox = pad.current
      const { paddingLeft, paddingRight } = getComputedStyle(root)
      const inner = root.clientWidth - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0)
      root.style.setProperty('--game-frame-w', `${Math.floor(inner)}px`)
      const padH = padBox ? padBox.offsetHeight : 0
      root.style.setProperty('--game-pad-h', `${Math.ceil(padH)}px`)
      if (padBox) {
        const controls = padControls(padBox)
        padBox.parentElement?.toggleAttribute('data-pad-hint', !controls.length)
        root.style.setProperty('--game-pad-side', `${padSide(spanOf(padBox), controls)}px`)
      }
      if (hudBox) {
        const beside = placeHud(root, hudBox, padBox, inner)
        fitHud(hudBox)
        root.style.setProperty('--game-hud-h', beside ? '0px' : `${Math.ceil(hudBox.offsetHeight)}px`)
      }
    }
    measure()
    const observer = new ResizeObserver(measure)
    // A score that grows a digit can stop fitting without anything resizing.
    const stats = hud.current?.querySelector('.game-hud-stats')
    const texts = new MutationObserver(measure)
    if (stats) texts.observe(stats, { subtree: true, childList: true, characterData: true })
    observer.observe(root)
    if (hud.current) observer.observe(hud.current)
    if (pad.current) {
      observer.observe(pad.current)
      for (const child of Array.from(pad.current.firstElementChild?.children ?? [])) observer.observe(child)
    }
    return () => {
      observer.disconnect()
      texts.disconnect()
    }
  }, [frame, hud, pad, watch])
}

/**
 * On a phone held sideways, puts the score and buttons either side of a canvas
 * stage, or on one low line above it. Marks the frame with data-hud.
 */
function placeHud(root: HTMLElement, hud: HTMLElement, pad: HTMLElement | null, width: number): boolean {
  if (root.dataset.stage !== 'canvas' || !window.matchMedia?.(SHORT_LANDSCAPE).matches) {
    delete root.dataset.hud
    return false
  }
  const style = getComputedStyle(root)
  const px = (value: string) => parseFloat(value) || 0
  const bar = window.matchMedia('(pointer: coarse)').matches ? 0 : 60
  const room: Room = {
    width,
    height: root.dataset.fullscreen
      ? root.clientHeight - px(style.paddingTop) - px(style.paddingBottom)
      : window.innerHeight - bar - 16,
    ratio: px(style.getPropertyValue('--game-ratio')) || 1,
    max: root.dataset.fullscreen ? Infinity : px(style.getPropertyValue('--game-max')) || Infinity,
    padSide: px(style.getPropertyValue('--game-pad-side')),
  }
  // A banner sits between the score and the stage, so there the score stays on its line.
  root.dataset.hud = root.querySelector(':scope > .game-banner') ? 'line' : hudPlace(room)
  if (root.dataset.hud !== 'side') return false
  if (pad && hudMeetsPad(hud, pad, room.height)) {
    root.dataset.hud = 'line'
    return false
  }
  return true
}

/**
 * Whether a long list of stats or the buttons would reach down into the touch
 * buttons, once those sit at the bottom of a frame this tall.
 */
function hudMeetsPad(hud: HTMLElement, pad: HTMLElement, height: number): boolean {
  const { bottom } = pad.getBoundingClientRect()
  const top = hud.getBoundingClientRect().top
  const controls = Array.from(pad.querySelectorAll('button')).map((el) => el.getBoundingClientRect())
  return Array.from(hud.children).some((part) => {
    const box = part.getBoundingClientRect()
    return controls.some(
      (button) =>
        box.bottom - top > height - (bottom - button.top) - 4 && box.left < button.right && box.right > button.left,
    )
  })
}

/**
 * Keeps every stat, label and value in full. When they do not fit beside the
 * buttons (phones), the settings button goes first, the help button next
 * if Play and Pause offer it too, and then the stats take a row of their own.
 */
function fitHud(hud: HTMLElement) {
  const actions = hud.querySelector<HTMLElement>('.game-hud-actions')
  const spare = hud.querySelector<HTMLElement>('.game-help-btn[data-spare]')
  if (!actions) return
  hud.removeAttribute('data-no-help')
  hud.removeAttribute('data-no-settings')
  if (hud.parentElement?.dataset.hud === 'side') {
    hud.removeAttribute('data-wrap')
    return
  }
  const width = actions.offsetWidth
  let fits = statsFit(hud, width)
  // The settings go first: their button is also under every game.
  const gap = parseFloat(getComputedStyle(actions).columnGap) || 0
  const settings = hud.querySelector<HTMLElement>('.game-settings-btn')
  const without = (settings?.offsetWidth ?? 0) + (settings ? gap : 0)
  if (!fits) {
    hud.setAttribute('data-no-settings', '')
    fits = statsFit(hud, width - without)
  }
  if (!fits && spare) {
    if (statsFit(hud, width - without - spare.offsetWidth - gap)) {
      hud.setAttribute('data-no-help', '')
      fits = true
    }
  }
  hud.toggleAttribute('data-wrap', !fits)
}

/** Whether the stats fit in equal columns beside buttons of this width. */
function statsFit(hud: HTMLElement, actions: number): boolean {
  const stats = hud.querySelector<HTMLElement>('.game-hud-stats')
  if (!stats) return true
  const items = Array.from(stats.children) as HTMLElement[]
  if (!items.length) return true
  if (hud.parentElement?.dataset.hud === 'line') {
    const between = (el: HTMLElement) => parseFloat(getComputedStyle(el).columnGap) || 0
    const wide = items.reduce((sum, item) => sum + item.offsetWidth, between(stats) * (items.length - 1))
    return wide + between(hud) + actions <= hud.clientWidth + 1
  }
  let widest = 0
  for (const item of items) {
    const label = item.firstElementChild as HTMLElement | null
    const value = item.lastElementChild as HTMLElement | null
    if (!label || !value) continue
    const chrome = item.offsetWidth - label.clientWidth
    widest = Math.max(widest, chrome + Math.max(label.scrollWidth, value.scrollWidth))
  }
  const gap = (el: HTMLElement) => parseFloat(getComputedStyle(el).columnGap) || 0
  const need = widest * items.length + gap(stats) * (items.length - 1) + gap(hud) + actions
  return need <= hud.clientWidth + 1
}
