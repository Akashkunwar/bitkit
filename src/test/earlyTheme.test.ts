import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  APPEARANCE_KEY,
  parseAppearance,
  parsePair,
  resolveTheme,
  THEME_KEY,
  THEME_PAIR_KEY,
  THEMES,
  isThemeMode,
} from '../lib/theme'

const page = readFileSync('index.html', 'utf8')
const script = /<script>([\s\S]*?)<\/script>/.exec(page)?.[1] ?? ''
const styles = /<style>([\s\S]*?)<\/style>/.exec(page)?.[1] ?? ''

const PAIRS = [
  null,
  '{"light":"paper","dark":"midnight"}',
  '{"light":"midnight","dark":"paper"}',
  '{broken',
  'null',
  '[]',
]
const MODES = [null, ...THEMES.map((theme) => theme.id), 'system', 'purple', 'constructor', '']
const LOOKS = [
  null,
  '{"density":"compact","textScale":1.25,"motion":"off"}',
  '{"textScale":9}',
  '{"textScale":"big"}',
  '{oops',
  '{"density":"comfortable","textScale":0.9,"motion":"system"}',
]

function run(stored: Record<string, string | null>, prefersDark: boolean, moreContrast = false) {
  localStorage.clear()
  for (const [key, value] of Object.entries(stored)) if (value !== null) localStorage.setItem(key, value)
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('contrast') ? moreContrast : prefersDark }))
  document.head.innerHTML =
    '<meta name="theme-color" content="#1" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#2" media="(prefers-color-scheme: dark)">'
  const root = document.documentElement
  for (const name of ['theme', 'density', 'motion']) delete root.dataset[name]
  root.removeAttribute('style')
  new Function(script)()
  return root
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  document.head.innerHTML = ''
})

describe('the script that paints the theme before the app starts', () => {
  it('picks the same theme as the app for every stored choice', () => {
    for (const mode of MODES)
      for (const pair of PAIRS)
        for (const [prefersDark, more] of [
          [true, false],
          [false, false],
          [true, true],
          [false, true],
        ]) {
          const root = run({ [THEME_KEY]: mode, [THEME_PAIR_KEY]: pair }, prefersDark, more)
          const expected = resolveTheme(isThemeMode(mode) ? mode : 'system', parsePair(pair), prefersDark, more)
          expect(root.dataset.theme, `${mode} ${pair} ${prefersDark} ${more}`).toBe(expected)
          const colours = [...document.querySelectorAll('meta[name="theme-color"]')]
          const { themeColor } = THEMES.find((theme) => theme.id === expected)!
          expect(colours.map((tag) => tag.getAttribute('content'))).toEqual([themeColor, themeColor])
          expect(colours.some((tag) => tag.hasAttribute('media'))).toBe(false)
        }
  })

  it('sets the text size, density and motion the app would', () => {
    for (const look of LOOKS) {
      const root = run({ [APPEARANCE_KEY]: look }, false)
      const prefs = parseAppearance(look)
      expect(root.style.getPropertyValue('--text-scale'), String(look)).toBe(String(prefs.textScale))
      expect(root.dataset.density).toBe(prefs.density)
      expect(root.dataset.motion).toBe(prefs.motion === 'off' ? 'off' : 'on')
    }
  })

  it('still paints a theme when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(run({}, true).dataset.theme).toBe('dark')
    vi.restoreAllMocks()
  })

  it('has the right background for every theme before the stylesheet loads', () => {
    const tokens = readFileSync('src/styles/tokens.css', 'utf8')
    for (const { id, themeColor, appearance } of THEMES) {
      const rule = id === 'light' ? /html \{([^}]*)\}/ : new RegExp(`html\\[data-theme='${id}'\\] \\{([^}]*)\\}`)
      const body = rule.exec(styles)?.[1] ?? ''
      expect(body, id).toContain(`background: ${themeColor}`)
      if (appearance === 'dark') expect(body, id).toContain('color-scheme: dark')
      expect(tokens).toContain(`--bg: ${themeColor};`)
    }
  })
})
