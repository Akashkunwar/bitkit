import { useEffect, useState } from 'react'

export type ThemeColors = {
  bg: string
  surface: string
  sunken: string
  ink: string
  muted: string
  line: string
  accent: string
  accentSoft: string
}

const FALLBACK: ThemeColors = {
  bg: '#f4f3ee',
  surface: '#fdfcf9',
  sunken: '#e4e2d8',
  ink: '#161613',
  muted: '#5b5a52',
  line: '#e0ded4',
  accent: '#1c5e41',
  accentSoft: '#e5f0d5',
}

function read(): ThemeColors {
  if (typeof document === 'undefined') return FALLBACK
  const style = getComputedStyle(document.documentElement)
  const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    bg: get('--bg', FALLBACK.bg),
    surface: get('--bg-elev', FALLBACK.surface),
    sunken: get('--bg-sunken', FALLBACK.sunken),
    ink: get('--ink', FALLBACK.ink),
    muted: get('--muted', FALLBACK.muted),
    line: get('--line-strong', FALLBACK.line),
    accent: get('--accent', FALLBACK.accent),
    accentSoft: get('--accent-soft', FALLBACK.accentSoft),
  }
}

/** Theme tokens for canvas drawing, refreshed when the theme or system scheme changes. */
export function useThemeColors(): ThemeColors {
  const [colors, setColors] = useState<ThemeColors>(read)
  useEffect(() => {
    const update = () => setColors(read())
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] })
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    media?.addEventListener?.('change', update)
    return () => {
      observer.disconnect()
      media?.removeEventListener?.('change', update)
    }
  }, [])
  return colors
}
