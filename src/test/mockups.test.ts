import { describe, expect, it } from 'vitest'
import { MOVED, MOVED_IDS } from '../catalog/moved'
import { wrapText } from '../lib/mockupPaint'
import { CHATS, clockText, drawingScale, minuteAfter, POSTS, readMessages } from '../lib/mockups'
import { contrastRatio, parseHex } from '../lib/contrast'
import { minutesText, readUsage } from '../lib/screenText'
import { DROPPED, SCREENS } from '../lib/socialScreens'
import { LOOK_IDS, lookById, LOOKS, looksIn, nameOf, screenIdOf } from '../tools/mockup/looks'
import { fromDraft, sampleWork } from '../tools/mockup/work'

const measure = (text: string) => [...text].length * 10

describe('fake chat and post maker', () => {
  it('keeps every old address working', () => {
    expect(MOVED['/social']).toBe('/mockup')
    expect(MOVED_IDS.social).toBe('mockup')
    expect(lookById('chat').group).toBe('chats')
    expect(lookById('post').group).toBe('posts')
    for (const { feature } of SCREENS) {
      expect(LOOK_IDS).toContain(screenIdOf(feature))
      expect(lookById(screenIdOf(feature)).label).toBe(feature)
    }
    // Screens that are gone lead to one that exists, never to the first chat by accident.
    const ids = LOOKS.map((look) => look.id)
    for (const [old, kept] of Object.entries(DROPPED)) {
      expect(ids, old).toContain(kept)
      expect(ids).not.toContain(old)
      expect(lookById(old).id).toBe(kept)
    }
    expect(Object.keys(DROPPED).length + SCREENS.length).toBeGreaterThanOrEqual(77)
  })

  it('has one id for each look and puts the small tools together', () => {
    expect(new Set(LOOKS.map((look) => look.id)).size).toBe(LOOKS.length)
    expect(looksIn('helpers').map((look) => look.id)).toEqual([
      'instagram-unfollowers',
      'discord-timestamp',
      'line-distribution',
      'bias-sorter',
    ])
  })

  it('names screens in Hindi and leaves app names alone', () => {
    expect(nameOf(lookById('instagram-story'), 'hi')).toBe('Instagram स्टोरी')
    expect(nameOf(lookById('instagram-story'), 'en')).toBe('Instagram story')
  })

  it('has readable words in every app, light and dark', () => {
    const ratio = (a: string, b: string) => contrastRatio(parseHex(a)!, parseHex(b)!)
    for (const theme of CHATS)
      for (const shade of ['light', 'dark'] as const) {
        const colours = theme[shade]
        expect(ratio(colours.mineText, colours.mine), `${theme.id} ${shade} mine`).toBeGreaterThan(3)
        expect(ratio(colours.theirsText, colours.theirs), `${theme.id} ${shade} theirs`).toBeGreaterThan(7)
        expect(ratio(colours.headerText, colours.header), `${theme.id} ${shade} header`).toBeGreaterThan(4)
      }
    for (const theme of POSTS)
      for (const shade of ['light', 'dark'] as const)
        expect(ratio(theme[shade].ink, theme[shade].card), `${theme.id} ${shade}`).toBeGreaterThan(7)
  })

  it('wraps at spaces, keeps line ends and breaks a word that is too long', () => {
    expect(wrapText(measure, 'one two three', 80)).toEqual(['one two', 'three'])
    expect(wrapText(measure, 'one\n\ntwo', 80)).toEqual(['one', '', 'two'])
    expect(wrapText(measure, 'aaaaaaaaaaaa b', 50)).toEqual(['aaaaa', 'aaaaa', 'aa b'])
    expect(wrapText(measure, '漢字漢字漢字', 40)).toEqual(['漢字漢字', '漢字'])
    expect(wrapText(measure, '', 40)).toEqual([''])
  })

  it('draws three times as sharp, and less when the picture would be too large', () => {
    expect(drawingScale(420, 760, 3)).toBe(3)
    const long = drawingScale(420, 20_000, 3)
    expect(long * 20_000).toBeLessThanOrEqual(16_000)
    expect(420 * long * 20_000 * long).toBeLessThanOrEqual(16_000_001)
  })

  it('reads the clock both ways', () => {
    expect(clockText('00:05', '12')).toBe('12:05 AM')
    expect(clockText('13:05', '12')).toBe('1:05 PM')
    expect(clockText('13:05', '24')).toBe('13:05')
    expect(clockText('nonsense', '12')).toBe('')
    expect(minuteAfter('23:59')).toBe('00:00')
    expect(minuteAfter('')).toBe('')
  })

  it('opens an old draft and ignores what does not belong', () => {
    const now = sampleWork((en) => en)
    const next = fromDraft(JSON.parse('{"name":"Ravi","lines":[{"mine":true,"text":"hi"},{"text":5},null]}'), now)
    expect(next.name).toBe('Ravi')
    expect(next.body).toBe(now.body)
    expect(next.lines).toHaveLength(1)
    expect(next.lines[0]).toMatchObject({ kind: 'message', mine: true, text: 'hi', time: '', receipt: 'read' })
    expect(readMessages([{ text: 'a', photo: 'https://example.com/a.jpg' }])[0].photo).toBeUndefined()
  })

  it('reads app times the way people write them', () => {
    expect(readUsage('Maps 38m\nVideos 2h 40m\n\nचैट १घं २५मि\nOffice 365: 45\nChrome 1:05')).toEqual([
      { name: 'Videos', minutes: 160 },
      { name: 'चैट', minutes: 85 },
      { name: 'Chrome', minutes: 65 },
      { name: 'Office 365', minutes: 45 },
      { name: 'Maps', minutes: 38 },
    ])
    expect(readUsage('Just a name')).toEqual([{ name: 'Just a name', minutes: 0 }])
    expect([minutesText(160, 'h', 'm'), minutesText(60, 'h', 'm'), minutesText(0, 'h', 'm')]).toEqual([
      '2h 40m',
      '1h',
      '0m',
    ])
  })
})
