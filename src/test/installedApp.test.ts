import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pwaOptions } from '../../scripts/pwa-options'
import { STORES } from '../../stores/config'
import { twaManifest } from '../../stores/twa'
import { THEMES } from '../lib/theme'

const manifest = pwaOptions.manifest as Record<string, unknown>
const colourOf = (id: string) => THEMES.find((theme) => theme.id === id)!.themeColor

describe('the installed app', () => {
  it('keeps its identity if the start address changes', () => {
    expect(manifest.id).toBe('/')
  })

  it('opens files and shares in the window that is already there', () => {
    // 'focus-existing' would drop what is shared, which arrives as a form sent to the page.
    expect(manifest.launch_handler).toEqual({ client_mode: ['navigate-existing', 'auto'] })
    expect((manifest.share_target as { method: string }).method).toBe('POST')
  })

  it('starts in the colours of the theme it opens with', () => {
    expect(manifest.theme_color).toBe(colourOf('light'))
    expect(manifest.background_color).toBe(colourOf('light'))
    const android = twaManifest('https://bitkit.example', STORES.android)
    expect(android.themeColor).toBe(colourOf('light'))
    expect(android.themeColorDark).toBe(colourOf('dark'))
  })
})

describe('the main font', () => {
  const page = readFileSync('index.html', 'utf8')

  it('is asked for in the page itself, and the file is there', () => {
    const tag = /<link\s[^>]*rel="preload"[^>]*>/.exec(page)?.[0] ?? ''
    expect(tag).toContain('as="font"')
    // Without it the browser fetches the file a second time.
    expect(tag).toContain('crossorigin')
    const file = /href="\/([^"]+)"/.exec(tag)?.[1] ?? ''
    expect(existsSync(file), file).toBe(true)
    const css = readFileSync('node_modules/@fontsource-variable/inter/index.css', 'utf8')
    expect(css).toContain(file.split('/').pop())
  })

  it('has a stand-in of the same size, used before the system font', () => {
    const css = readFileSync('src/styles/fallbackFont.css', 'utf8')
    const stack = /--font-ui:([^;]+);/.exec(readFileSync('src/styles/tokens.css', 'utf8'))![1]
    const names = new Set([...css.matchAll(/font-family: ('[^']+')/g)].map((match) => match[1]))
    expect(names.size).toBe(2)
    for (const name of names) {
      expect(stack.indexOf(name)).toBeGreaterThan(stack.indexOf("'Inter Variable'"))
      expect(stack.indexOf(name)).toBeLessThan(stack.indexOf('system-ui'))
    }
    // Inter's own height, whatever the width is scaled by.
    for (const face of css.split('@font-face').slice(1)) {
      const value = (name: string) => Number(new RegExp(`${name}: ([\\d.]+)%`).exec(face)![1]) / 100
      expect(value('ascent-override') * value('size-adjust')).toBeCloseTo(0.96875, 2)
      expect(value('descent-override') * value('size-adjust')).toBeCloseTo(0.2412, 2)
    }
  })
})
