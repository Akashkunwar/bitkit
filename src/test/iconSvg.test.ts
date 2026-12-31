import { describe, expect, it } from 'vitest'
import { headLinks, manifestIcons } from '../lib/appIcons'
import { framedSvg, svgBox, withDarkRule } from '../lib/iconSvg'

const LOGO = `<?xml version="1.0"?>
<!-- <svg> made by hand -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12" aria-label="a > b"><path d="M0 0h24v12z" fill="#123456"/></svg>`

describe('an SVG logo as the favicon', () => {
  it('stays letter for letter when no dark rule is asked for', () => {
    expect(withDarkRule(LOGO, { kind: 'same', colour: '#ffffff' })).toBe(LOGO)
  })

  it('gets the rule right after the root tag, and nothing else changes', () => {
    const out = withDarkRule(LOGO, { kind: 'colour', colour: '#ffeeaa' })
    expect(out).toContain('@media (prefers-color-scheme:dark){:root{filter:url(#dark-tab)}}')
    expect(out).toContain('flood-color="#ffeeaa"')
    expect(out.replace(/<filter[\s\S]*<\/style>/, '')).toBe(LOGO)
    expect(svgBox(out)).toEqual([0, 0, 24, 12])
  })

  it('writes the rule with the prefix the file uses', () => {
    const out = withDarkRule('<s:svg xmlns:s="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></s:svg>', {
      kind: 'invert',
      colour: '',
    })
    expect(out).toContain('<s:style>')
    expect(svgBox(out)).toEqual([0, 0, 1, 1])
  })

  it('never puts text that is not a colour into the file', () => {
    expect(withDarkRule(LOGO, { kind: 'colour', colour: '"/><script>' })).not.toContain('<script>')
  })

  it('reads the size from width and height when there is no viewBox', () => {
    expect(svgBox('<svg xmlns="http://www.w3.org/2000/svg" width="30px" height="20"/>')).toEqual([0, 0, 30, 20])
    expect(svgBox('<svg xmlns="http://www.w3.org/2000/svg"/>')).toBeNull()
    expect(svgBox('<svg')).toBeNull()
    expect(svgBox('<html/>')).toBeNull()
  })

  it('can be framed with the background, space and shape', () => {
    const out = framedSvg(LOGO, {
      background: { kind: 'solid', color: '#abcdef', stops: [], angle: 0 },
      padding: 0.1,
      shape: 'circle',
      fit: 'contain',
    })
    expect(svgBox(out ?? '')).toEqual([0, 0, 100, 100])
    expect(out).toContain('fill="#abcdef"')
    expect(out).toContain('width="80"')
    expect(out).toContain('fill="#123456"')
  })
})

describe('the web manifest', () => {
  it('carries the name and colours, and names the app even when nothing was typed', () => {
    const app = { name: ' Tea "House" ', shortName: '', theme: '#112233', background: '#ffffff' }
    expect(JSON.parse(manifestIcons(app))).toMatchObject({
      name: 'Tea "House"',
      short_name: 'Tea "House"',
      theme_color: '#112233',
      display: 'standalone',
    })
    expect(JSON.parse(manifestIcons({ ...app, name: '' })).name).toBe('My app')
    expect(headLinks(true, '#112233')).toContain('<meta name="theme-color" content="#112233">')
  })
})
