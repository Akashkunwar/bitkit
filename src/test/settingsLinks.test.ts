import { describe, expect, it } from 'vitest'
import { isColour, oneOf, usableSettings, type SettingRules } from '../lib/prefs'

const DEFAULTS = {
  format: 'jpeg' as 'jpeg' | 'png',
  quality: 0.9,
  dither: true,
  title: '',
  scale: null as 'who' | 'asian' | null,
  colour: '#ffffff',
  fill: { kind: 'solid', stops: ['#000000'] },
}

const RULES: SettingRules<typeof DEFAULTS> = {
  format: oneOf<'jpeg' | 'png'>({ jpeg: 1, png: 1 }),
  quality: { min: 0, max: 1 },
  scale: ['who', 'asian', null],
  colour: isColour,
}

const read = (value: unknown) => usableSettings(value, DEFAULTS, RULES)

describe('settings that come from a link or an older version', () => {
  it('keeps good values', () => {
    const good = {
      format: 'png',
      quality: 0.5,
      dither: false,
      title: 'नमस्ते',
      scale: 'asian',
      colour: '#A1b2c3',
      fill: { kind: 'gradient', stops: ['#111111', '#222222'] },
    }
    expect(read(good)).toEqual(good)
    expect(read({ scale: null })).toEqual({ scale: null })
  })

  it('leaves out what is not one of the choices', () => {
    expect(read({ format: 'zzz', scale: 'zzz', colour: 'red' })).toEqual({})
    // Every object has a "constructor", so looking a choice up by name would find one.
    expect(read({ format: 'constructor' })).toEqual({})
  })

  it('leaves out the wrong type, and numbers out of range', () => {
    expect(read({ format: 5, quality: '0.5', dither: 'yes', title: null, fill: null })).toEqual({})
    expect(read({ fill: [] })).toEqual({})
    expect(read({ fill: { kind: 'solid' } })).toEqual({})
    expect(read({ fill: { kind: 'solid', stops: [1] } })).toEqual({})
    for (const quality of [-1, 2, NaN, Infinity]) expect(read({ quality })).toEqual({})
  })

  it('leaves out names the tool does not have', () => {
    expect(read({ nothing: 1 })).toEqual({})
    const sneaky = JSON.parse('{"__proto__":{"format":"png"}}') as unknown
    expect(read(sneaky)).toEqual({})
    expect(Object.getPrototypeOf(read(sneaky))).toBe(Object.prototype)
  })

  it('survives a link that is not a list of settings at all', () => {
    for (const junk of [null, 'text', 7, [], [1, 2], undefined]) expect(read(junk)).toEqual({})
  })
})
