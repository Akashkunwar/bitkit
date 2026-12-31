import { describe, expect, it } from 'vitest'
import { searchEverything } from '../app/searchEverything'
import { cannotFor } from '../catalog/cannotDo'
import { askedPreset } from '../lib/askedSize'
import { readSet, writeSet } from '../lib/myTools'
import { answerFor } from '../lib/searchAnswer'
import { takePreset, setPreset } from '../lib/actions'
import { passwordStateFromPreset } from '../lib/toolPresets'
import { findTools } from '../registry'

const shown = (query: string) => answerFor(query)?.shown ?? null

describe('sums as people here type them', () => {
  it.each([
    ['1 lakh + 5%', '105,000'],
    ['1.5 crore + 20 lakh', '17,000,000'],
    ['२ लाख + १०%', '220,000'],
    ['2 करोड़ / 8', '2,500,000'],
    ['500 rs + 12 rs', '512'],
    ['sqrt 144', '12'],
    ['8 l/100km in kmpl', '12.5 km/L'],
  ])('%s is %s', (query, answer) => expect(shown(query)).toBe(answer))

  it('gives a share of a price, and the price with it', () => {
    expect(answerFor('18% gst on ₹1,20,000')).toMatchObject({ shown: '21,600', also: [{ shown: '141,600' }] })
    expect(answerFor('20% discount on 1500')).toMatchObject({ shown: '300', also: [{ shown: '1,200', copy: '1200' }] })
    expect(answerFor('1500 पर 20% छूट')).toMatchObject({ shown: '300', also: [{ shown: '1,200' }] })
    expect(answerFor('2500 par 18% gst')?.also[0].shown).toBe('2,950')
    expect(answerFor('15% tip on 480')?.also[0].note?.hi).toMatch(/[\u0900-\u097f]/)
  })

  it('does not guess what a number with both signs means', () => {
    expect(shown('1.234,56 + 1')).toBeNull()
    expect(shown('max(1.5,2)')).toBe('2')
  })
})

describe('the length of a PIN', () => {
  it('is filled in, and is not mistaken for something else', () => {
    expect(askedPreset('password', 'password 6 digit')).toEqual({ mode: 'pin', pinLength: 6 })
    expect(askedPreset('password', '12 digit pin')).toEqual({ mode: 'pin', pinLength: 12 })
    expect(askedPreset('password', '20 digit password')).toEqual({ mode: 'password', length: 20 })
    expect(askedPreset('password', '6 digit pin code')).toBeNull()
    expect(askedPreset('password', '6 digit code')).toBeNull()
    expect(searchEverything('4 digit pin').tools[0].id).toBe('password')
    setPreset('password', { mode: 'pin', pinLength: 4 })
    expect(passwordStateFromPreset(takePreset('password')!)).toEqual({ mode: 'pin', pinLength: 4 })
  })
})

describe('what BitKit can do is not refused', () => {
  it.each([
    ...['download video frames', 'ai image upscaler', 'chatgpt screenshot', 'chatgpt chat screenshot maker'],
    ...['save video frame', 'youtube video thumbnail size'],
  ])('%s', (query) => expect(cannotFor(query)).toBeNull())
})

describe('games by more of the words people use', () => {
  it.each([
    ['running game', 'runner'],
    ['5 letter word', 'guess'],
    ['5 letter word game', 'guess'],
    ['4 in a row', 'connect'],
    ['helicopter game', 'flap'],
    ['strategy game', 'draughts'],
    ['दो लोगों के खेल', 'tictactoe'],
    ['दो खिलाड़ी', 'tictactoe'],
    ['do khiladi game', 'tictactoe'],
    ['गाड़ी वाला गेम', 'haul'],
    ['gaadi wala game', 'haul'],
    ['शब्द पहेली', 'guess'],
    ['बाइक रेस', 'rally'],
    ['दौड़ने वाला गेम', 'runner'],
  ])('%s finds %s', (query, id) => {
    const { tools, close } = findTools(query)
    expect(close).toBe(false)
    expect(tools.map((tool) => tool.id)).toContain(id)
  })
})

describe('a shared list that an app added something to', () => {
  it('still has all its tools', () => {
    expect(readSet('#set=x~json.qr&utm_source=mail')).toEqual({ name: 'x', tools: ['json', 'qr'] })
    expect(readSet('#set=x~json.qr?fbclid=1')).toEqual({ name: 'x', tools: ['json', 'qr'] })
    expect(readSet(writeSet({ name: 'Q&A? #1', tools: ['json'] }))).toEqual({ name: 'Q&A? #1', tools: ['json'] })
  })
})
