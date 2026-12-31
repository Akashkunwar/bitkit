import { describe, expect, it } from 'vitest'
import { getTool, tools } from '../registry'
import { answerFor } from '../lib/searchAnswer'

const shown = (query: string) => answerFor(query)?.shown ?? null

describe('sums typed into the search', () => {
  it.each([
    ['15% of 480', '72'],
    ['what is 15% of 480?', '72'],
    ['15 percent of 480', '72'],
    ['480 का 15%', '72'],
    ['१५% of ४८०', '72'],
    ['20% off 1500', '1,200'],
    ['₹1,20,000 + 18% gst', '141,600'],
    ['45 is what percent of 60', '75%'],
    ['12 x 5', '60'],
    ['(2+3)*4', '20'],
    ['square root of 144', '12'],
    ['0.1+0.2', '0.3'],
    ['100 - 10%', '90'],
  ])('%s is %s', (query, answer) => expect(shown(query)).toBe(answer))

  it('copies the number without commas', () => {
    expect(answerFor('20% off 1500')?.copy).toBe('1200')
    expect(answerFor('1/3')).toMatchObject({ rounded: true, copy: '0.333333333333' })
  })

  it.each([
    ...['2048', '5%', '100 kb', '35x45', '24/7', '12/12/2026', '2026-12-30', '98765-43210', '+91 98765 43210'],
    ...['10 / 0', '9^9^9^9', '3d', 'mp3', '3 in 1 pdf', '2 player games', '5 min timer', 'c', 'e', 'pi', '(((((', ''],
  ])('leaves %s to the tools', (query) => expect(shown(query)).toBeNull())
})

describe('conversions typed into the search', () => {
  it.each([
    ['10 ft in m', '3.048 m'],
    ['10ft to m', '3.048 m'],
    ['10 in in cm', '25.4 cm'],
    ['10 in to cm', '25.4 cm'],
    ['5 ft 10 in in cm', '177.8 cm'],
    [`5'10" in cm`, '177.8 cm'],
    ['5 feet 10 inches to cm', '177.8 cm'],
    ['98.6 fahrenheit to celsius', '37 °C'],
    ['-40 c to f', '-40 °F'],
    ['10 किलो में ग्राम', '10,000 g'],
    ['5 किलो ग्राम में', '5,000 g'],
    ['5 किलो को ग्राम में', '5,000 g'],
    ['5 kilo gram mein', '5,000 g'],
    ['2 किलो में कितने ग्राम होते हैं', '2,000 g'],
    ['2 km mein kitne meter hote hain', '2,000 m'],
    ['how many cm in 10 ft', '304.8 cm'],
    ['how many ounces in a pound', '16 oz'],
    ['100 square feet to square meters', '9.290304 m²'],
    ['1 gb in mb', '1,000 MB'],
    ['2 hours in minutes', '120 min'],
  ])('%s is %s', (query, answer) => expect(shown(query)).toBe(answer))

  it('gives a height in feet and inches as well', () => {
    expect(answerFor('180 cm in feet')?.also.map((line) => line.shown)).toContain('5 ft 10.9 in')
  })

  it('names the kind where a word means several', () => {
    const answer = answerFor('5 gallons to litres')
    expect(answer).toMatchObject({ shown: '18.927059 L', note: { en: 'Gallon (US)' } })
    expect(answer?.also[0]).toMatchObject({ shown: '22.73045 L', note: { en: 'Gallon (UK)' } })
    expect(answer?.note?.hi).toMatch(/[\u0900-\u097f]/)
  })

  it.each(['10 m to kg', '100 usd to inr', '1 pdf to word', '-300 c to f', '10 tips in english', 'a to b'])(
    'has no answer for %s',
    (query) => expect(shown(query)).toBeNull(),
  )
})

describe('colours typed into the search', () => {
  it('shows other ways to write it', () => {
    const answer = answerFor('#1f6f4a')
    expect(answer).toMatchObject({ kind: 'colour', hex: '#1f6f4a', shown: 'rgb(31, 111, 74)' })
    expect(answer?.also.map((line) => line.shown)).toEqual(['#1f6f4a', 'hsl(152, 56%, 28%)'])
    expect(answerFor('rgb(28, 94, 65)')?.shown).toBe('#1c5e41')
    expect(answerFor('#fff')?.hex).toBe('#ffffff')
  })

  it('does not take a word for a colour', () => {
    expect(answerFor('facade')).toBeNull()
    expect(answerFor('#12')).toBeNull()
  })
})

it('never answers the name or a keyword of a tool', () => {
  const taken = tools.flatMap((tool) =>
    [tool.title, tool.hi?.title ?? '', ...tool.keywords].filter((words) => answerFor(words)).map((w) => [tool.id, w]),
  )
  expect(taken).toEqual([])
  for (const query of ['1+1', '1 m in cm', '#fff']) expect(getTool(answerFor(query)!.toolId)).toBeDefined()
})
