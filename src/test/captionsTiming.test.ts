import { describe, expect, it } from 'vitest'
import { captionFile, captionText, transcriptBlocks } from '../lib/captionExport'
import { fitCues, fixOverlaps, parseSrt } from '../lib/captions'
import { addTapped, closeLine, linesToTime } from '../lib/tapAlong'

describe('splitting long subtitles', () => {
  it('shares the words out instead of leaving one alone', () => {
    const cues = fitCues([
      {
        start: 6,
        end: 11.5,
        text: 'First, the new seeds that arrived last week, second, the watering plan for the summer,',
      },
    ])
    expect(cues.map((cue) => cue.text.replace(/\n/g, ' '))).toEqual([
      'First, the new seeds that arrived last week,',
      'second, the watering plan for the summer,',
    ])
    expect(cues[0].start).toBe(6)
    expect(cues[1].start).toBeCloseTo(cues[0].end)
    expect(cues[1].end).toBeCloseTo(11.5)
  })

  it('never writes more than two rows of the chosen width, in any script', () => {
    const texts = [
      'word '.repeat(90),
      'पहले एक कप पानी उबालें और उसमें चाय डालें। '.repeat(6),
      'あ'.repeat(300),
      `${'x'.repeat(130)} end`,
    ]
    for (const text of texts) {
      const cues = fitCues([{ start: 0, end: 30, text }], 32)
      for (const cue of cues) {
        const rows = cue.text.split('\n')
        expect(rows.length).toBeLessThanOrEqual(2)
        for (const row of rows) expect([...row].length).toBeLessThanOrEqual(32)
      }
      expect(
        cues
          .map((cue) => cue.text)
          .join(' ')
          .replace(/\s/g, ''),
      ).toBe(text.replace(/\s/g, ''))
      expect(cues.at(-1)!.end).toBeCloseTo(30)
    }
  })
})

describe('overlapping subtitles', () => {
  it('ends each line where the next one begins', () => {
    const fixed = fixOverlaps([
      { start: 0, end: 3, text: 'a' },
      { start: 2, end: 4, text: 'b' },
      { start: 5, end: 6, text: 'c' },
    ])
    expect(fixed.map((cue) => [cue.start, cue.end])).toEqual([
      [0, 2],
      [2, 4],
      [5, 6],
    ])
  })
})

describe('tapping along', () => {
  it('takes one line of text for each subtitle', () => {
    expect(linesToTime('Hello there\n\n  Second line  \r\n\r\nतीसरी लाइन')).toEqual([
      'Hello there',
      'Second line',
      'तीसरी लाइन',
    ])
    expect(linesToTime('  \n ')).toEqual([])
  })

  it('gives a very short tap a readable length', () => {
    const cue = closeLine(2, 2.05, 'Hi')
    expect(cue.start).toBe(2)
    expect(cue.end).toBeGreaterThan(2.2)
  })

  it('cuts the line before when the new one starts earlier than it ended', () => {
    const list = addTapped([{ start: 0, end: 5, text: 'a' }], { start: 3, end: 4, text: 'b' })
    expect(list.map((cue) => [cue.start, cue.end])).toEqual([
      [0, 3],
      [3, 4],
    ])
  })
})

describe('saving subtitles', () => {
  const cues = [
    { start: 0, end: 2, text: 'Hello <i>there</i>.' },
    { start: 2, end: 4, text: 'How are you?' },
    { start: 70, end: 72, text: 'ठीक हूँ।' },
  ]

  it('starts a new paragraph after a pause', () => {
    const blocks = transcriptBlocks(cues, 'talk', false)
    expect(blocks).toHaveLength(3)
    expect(blocks[1]).toEqual({ kind: 'p', runs: [{ text: 'Hello there. How are you?' }] })
    expect(captionText('txt', cues)).toContain('ठीक हूँ।')
    expect(captionText('txt-times', cues)).toContain('[1:10]')
  })

  it('writes files that open again', async () => {
    const file = await captionFile('srt', cues, 'talk')
    expect(file.name).toBe('talk.srt')
    expect(parseSrt(captionText('srt', cues))).toHaveLength(3)
    expect(captionText('lrc', cues)).toContain('[01:10.00]ठीक हूँ।')
  })
})
