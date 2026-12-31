import { describe, expect, it } from 'vitest'
import {
  CaptionError,
  captionFormat,
  changeFrameRate,
  cleanCues,
  cueAt,
  cueProblems,
  fitCues,
  formatLrc,
  formatSbv,
  formatSrt,
  formatTranscript,
  formatVtt,
  insertAfter,
  joinNext,
  parseCaptions,
  parseClock,
  readCaptions,
  showClock,
  splitCue,
  twoPointSync,
  type Cue,
} from '../lib/captions'
import { decodeText, detectEncoding, readText } from '../lib/textEncoding'
import { parseSrt } from '../lib/media'

const texts = (cues: Cue[]) => cues.map((cue) => cue.text)

describe('reading subtitles', () => {
  it('keeps a subtitle that is only a number', () => {
    const cues = parseSrt(
      '1\n00:00:01,000 --> 00:00:02,000\nWhat year is it?\n\n2\n00:00:02,000 --> 00:00:03,000\n2024\n\n3\n00:00:04,000 --> 00:00:05,000\nReally?',
    )
    expect(texts(cues)).toEqual(['What year is it?', '2024', 'Really?'])
  })

  it('keeps a number even when the blank line before the next one is missing', () => {
    const cues = parseSrt('1\n00:00:01,000 --> 00:00:02,000\n2024\n2\n00:00:02,000 --> 00:00:03,000\n7\n8\n')
    expect(texts(cues)).toEqual(['2024', '7\n8'])
  })

  it('leaves WebVTT cue names, notes and styles out of the spoken text', () => {
    const file = readCaptions(
      'WEBVTT - A title\n\nSTYLE\n::cue { color: red }\n\nintro\n00:01.000 --> 00:02.000 line:10% align:start\nHello\n\nNOTE a comment\nover two lines\n\nq2\n00:03.000 --> 00:04.000\n2024\n',
      'a.vtt',
    )
    expect(file.format).toBe('vtt')
    expect(texts(file.cues)).toEqual(['Hello', '2024'])
    expect(file.cues[0].settings).toBe('line:10% align:start')
    expect(formatVtt(file.cues)).toContain('00:00:01.000 --> 00:00:02.000 line:10% align:start\nHello')
  })

  it('handles blank lines, loose times, Windows line ends and a missing number', () => {
    const cues = parseCaptions(
      '\uFEFF1\r\n0:00:01.5 --> 0:00:02,25\r\nFirst\r\n\r\nstill first\r\n\r\n00:01:03,000 --> 00:01:04,000\r\nSecond\r\n',
      'x.srt',
    )
    expect(cues).toEqual([
      { start: 1.5, end: 2.25, text: 'First\nstill first' },
      { start: 63, end: 64, text: 'Second' },
    ])
  })

  it('reports lines with a broken time instead of failing or guessing', () => {
    const file = readCaptions(
      '1\n00:00:01,000 --> 00:00:02,000\nA\n\n2\n00:00:xx --> 00:00:04,000\nB\n\n3\n00:00:05,000 --> 00:00:06,000\nC',
    )
    expect(texts(file.cues)).toEqual(['A', 'C'])
    expect(file.badLines).toEqual([6])
    expect(() => readCaptions('just some words --> here')).toThrow(CaptionError)
  })

  it('escapes and restores the characters WebVTT reserves', () => {
    const cues = parseCaptions('WEBVTT\n\n00:01.000 --> 00:02.000\nTom &amp; Jerry &lt;3 <i>yes</i>')
    expect(cues[0].text).toBe('Tom & Jerry <3 <i>yes</i>')
    expect(formatVtt(cues)).toContain('Tom &amp; Jerry &lt;3 <i>yes</i>')
    expect(formatSrt(cues)).toContain('Tom & Jerry <3 <i>yes</i>')
    expect(parseCaptions('WEBVTT\n\n00:01.000 --> 00:02.000\n<v Asha>Hello')).toHaveLength(1)
    expect(formatSrt(parseCaptions('WEBVTT\n\n00:01.000 --> 00:02.000\n<v Asha>Hello</v>'))).toContain('Asha: Hello')
  })

  it('reads ASS and SSA with their own column order, commas and codes', () => {
    const ass = [
      '[Script Info]',
      'Title: x',
      '[V4+ Styles]',
      'Format: Name, Fontname',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      'Dialogue: 0,0:00:05.50,0:00:07.00,Default,,0,0,0,,{\\an8}Well, {\\i1}hello{\\i0}\\Nthere',
      'Comment: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,not shown',
      'Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\p1}m 0 0 l 5 5{\\p0}',
      'Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,First',
    ].join('\n')
    const file = readCaptions(ass, 'film.ass')
    expect(file.format).toBe('ass')
    expect(file.cues).toEqual([
      { start: 1, end: 2, text: 'First' },
      { start: 5.5, end: 7, text: 'Well, <i>hello</i>\nthere' },
    ])
  })

  it('reads SBV and LRC', () => {
    expect(readCaptions('0:00:01.000,0:00:02.500\nHello[br]there\n\n0:00:03.000,0:00:04.000\n12\n').cues).toEqual([
      { start: 1, end: 2.5, text: 'Hello\nthere' },
      { start: 3, end: 4, text: '12' },
    ])
    const lrc = readCaptions(
      '[ar:Someone]\n[offset:500]\n[00:10.50][00:30.50]Again\n[00:20.00]Once <00:20.50>more\n[00:25.00]\n',
    )
    expect(lrc.format).toBe('lrc')
    expect(lrc.cues).toEqual([
      { start: 10, end: 19.5, text: 'Again' },
      { start: 19.5, end: 24.5, text: 'Once more' },
      { start: 30, end: 35, text: 'Again' },
    ])
  })

  it('goes by the contents when the name is wrong', () => {
    expect(captionFormat('WEBVTT\n\n00:01.000 --> 00:02.000\nx', 'a.srt')).toBe('vtt')
    expect(captionFormat('1\n00:00:01,000 --> 00:00:02,000\nx', '')).toBe('srt')
    expect(captionFormat('intro\n00:01.000 --> 00:02.000\nx', '')).toBe('vtt')
  })
})

describe('writing subtitles', () => {
  const cues: Cue[] = [
    { start: 1, end: 2.5, text: 'नमस्ते <i>दोस्तों</i>\n{\\an8}आज' },
    { start: 2.6, end: 4, text: 'चाय बनाएँ।' },
    { start: 70.006, end: 72, text: 'Later' },
  ]
  it('writes lyrics, SBV and transcripts without codes', () => {
    expect(formatLrc(cues)).toBe(
      '[00:01.00]नमस्ते दोस्तों आज\n[00:02.60]चाय बनाएँ।\n[00:04.00]\n[01:10.01]Later\n[01:12.00]\n',
    )
    expect(formatSbv(cues)).toContain('0:00:01.000,0:00:02.500\nनमस्ते दोस्तों\nआज')
    expect(formatTranscript(cues)).toBe('नमस्ते दोस्तों आज चाय बनाएँ।\n\nLater\n')
    expect(formatTranscript(cues, true)).toContain('[1:10] Later')
  })
  it('reads back what it wrote', () => {
    for (const format of [formatSrt, formatVtt]) {
      const back = parseCaptions(format(cues))
      expect(back.map((c) => [c.start, c.end])).toEqual(cues.map((c) => [c.start, c.end]))
      expect(back[1].text).toBe(cues[1].text)
    }
  })
  it('shows and reads clock times', () => {
    expect(showClock(3725.5)).toBe('1:02:05.500')
    expect(showClock(59.9996)).toBe('1:00.000')
    expect(parseClock('1:02:05,5')).toBeCloseTo(3725.5)
    expect(parseClock('75.25')).toBe(75.25)
    expect(parseClock('soon')).toBeNull()
  })
})

describe('timing', () => {
  const cues: Cue[] = [
    { start: 10, end: 12, text: 'a' },
    { start: 60, end: 62, text: 'b' },
    { start: 110, end: 112, text: 'c' },
  ]
  it('repairs drift from two lines', () => {
    const fixed = twoPointSync(cues, { from: 10, to: 12 }, { from: 110, to: 116 })
    expect(fixed.map((c) => c.start)).toEqual([12, 64, 116])
    expect(fixed[0].end).toBeCloseTo(14.08)
    expect(() => twoPointSync(cues, { from: 10, to: 20 }, { from: 110, to: 20 })).toThrow(CaptionError)
    expect(() => twoPointSync(cues, { from: 10, to: 20 }, { from: 10, to: 30 })).toThrow(CaptionError)
  })
  it('converts frame rates with the exact 23.976', () => {
    const slowed = changeFrameRate([{ start: 5400, end: 5402, text: 'x' }], 25, 24000 / 1001)
    expect(slowed[0].start).toBeCloseTo(5630.625, 3)
  })
})

describe('editing', () => {
  const cues: Cue[] = [
    { start: 0, end: 4, text: 'One two three four' },
    { start: 5, end: 6, text: 'Five' },
  ]
  it('splits at the cursor, at the playhead, or in the middle', () => {
    expect(splitCue(cues, 0, 7).slice(0, 2)).toEqual([
      { start: 0, end: expect.closeTo(4 * (7 / 17), 5), text: 'One two' },
      { start: expect.closeTo(4 * (7 / 17), 5), end: 4, text: 'three four' },
    ])
    expect(splitCue(cues, 0, 7, 3)[1].start).toBe(3)
    expect(texts(splitCue(cues, 0))).toEqual(['One two', 'three four', 'Five'])
    expect(splitCue([{ start: 0, end: 1, text: 'x' }], 0)).toHaveLength(1)
  })
  it('joins and inserts', () => {
    expect(joinNext(cues, 0)).toEqual([{ start: 0, end: 6, text: 'One two three four\nFive' }])
    expect(insertAfter(cues, 0)[1]).toEqual({ start: 4, end: 5, text: '' })
    expect(insertAfter([], -1)).toEqual([{ start: 0, end: 2, text: '' }])
  })
  it('cleans tags, sounds and speaker names but keeps lyrics', () => {
    const dirty: Cue[] = [
      { start: 0, end: 1, text: '<i>[door slams]</i>' },
      { start: 1, end: 2, text: 'ASHA: <font color="#fff">Come in</font> (laughs)' },
      { start: 2, end: 3, text: '♪ la la ♪' },
      { start: 3, end: 4, text: '♪♪' },
      { start: 4, end: 5, text: '- [sighs]\n- No.' },
      { start: 5, end: 6, text: 'Note: 5 < 6' },
    ]
    expect(texts(cleanCues(dirty, { tags: true, sounds: true, speakers: true }))).toEqual([
      'Come in',
      '♪ la la ♪',
      '- No.',
      'Note: 5 < 6',
    ])
    expect(texts(cleanCues(dirty, { tags: true, sounds: false, speakers: false }))[1]).toBe('ASHA: Come in (laughs)')
  })
  it('breaks long subtitles and points out problems', () => {
    const long = fitCues([{ start: 0, end: 10, text: 'word '.repeat(40).trim() }])
    expect(long.length).toBeGreaterThan(1)
    expect(long.every((c) => c.text.split('\n').length <= 2 && c.text.split('\n').every((l) => l.length <= 42))).toBe(
      true,
    )
    expect(long[long.length - 1].end).toBeCloseTo(10)
    expect(
      fitCues([{ start: 0, end: 1, text: 'あ'.repeat(100) }])
        .map((c) => c.text.replace('\n', ''))
        .join(''),
    ).toBe('あ'.repeat(100))
    const bad: Cue[] = [
      { start: 0, end: 3, text: 'ok' },
      { start: 2, end: 2, text: 'x' },
      { start: 3, end: 3.2, text: 'far too many letters for this' },
    ]
    expect(cueProblems(bad, 0)).toEqual(['overlap'])
    expect(cueProblems(bad, 1)).toEqual(['backwards'])
    expect(cueProblems(bad, 2)).toEqual(['fast'])
    expect(cueAt(bad, 2.5)).toBe('ok')
  })
})

describe('text encodings', () => {
  const srt = (text: string) => `1\r\n00:00:01,000 --> 00:00:03,000\r\n${text}\r\n`
  const utf16 = (text: string, little: boolean, mark: boolean) => {
    const out: number[] = mark ? (little ? [0xff, 0xfe] : [0xfe, 0xff]) : []
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i)
      out.push(...(little ? [code & 255, code >> 8] : [code >> 8, code & 255]))
    }
    return Uint8Array.from(out)
  }
  /** TextEncoder only writes UTF-8, so the older tables are turned around here. */
  const encodeAs = (text: string, encoding: string) => {
    const table = new Map<string, number[]>()
    const add = (bytes: number[]) => {
      const ch = new TextDecoder(encoding).decode(Uint8Array.from(bytes))
      if ([...ch].length === 1 && ch !== '\ufffd' && !table.has(ch)) table.set(ch, bytes)
    }
    for (let a = 0; a < 256; a += 1) add([a])
    if (!/^windows|koi8/.test(encoding))
      for (let a = 0x81; a < 0xff; a += 1) for (let b = 0x40; b < 0xff; b += 1) add([a, b])
    return Uint8Array.from([...text].flatMap((ch) => table.get(ch) ?? [63]))
  }

  it('opens UTF-16 with and without a byte order mark', async () => {
    const text = srt('नमस्ते दुनिया')
    for (const little of [true, false])
      for (const mark of [true, false]) {
        const bytes = utf16(text, little, mark)
        // jsdom's Blob has no arrayBuffer().
        const read = await readText({ arrayBuffer: async () => bytes.buffer } as unknown as Blob)
        expect(read.text).toBe(text)
        expect(read.encoding).toBe(little ? 'utf-16le' : 'utf-16be')
      }
  })

  it('keeps UTF-8 as UTF-8', () => {
    for (const text of [srt('नमस्ते'), srt('plain'), srt('café “ok”'), '\uFEFFx'])
      expect(detectEncoding(new TextEncoder().encode(text))).toBe('utf-8')
    expect(decodeText(new TextEncoder().encode('\uFEFFx'), 'utf-8')).toBe('x')
  })

  it.each([
    ['windows-1252', 'Où est le garçon ? Il était là, à côté de la fenêtre. Señor, ¿qué pasó mañana?'],
    ['windows-1250', 'Dziękuję, że przyszłaś. Gdzie są moje książki? Příliš žluťoučký kůň úpěl.'],
    ['windows-1251', 'Привет, как дела? Я не знаю, где он сейчас живёт.'],
    ['koi8-r', 'Привет, как дела? Я не знаю, где он сейчас живёт.'],
    ['windows-1253', 'Καλημέρα, πώς είσαι σήμερα; Δεν ξέρω πού είναι.'],
    ['windows-1254', 'Günaydın, nasılsın? Şimdi değil, akşam görüşürüz. İyi mi?'],
    ['windows-1255', 'שלום, מה שלומך היום? אני לא יודע איפה הוא.'],
    ['windows-1256', 'مرحبا، كيف حالك اليوم؟ لا أعرف أين هو الآن'],
    ['windows-874', 'สวัสดีครับ วันนี้เป็นอย่างไรบ้าง ผมไม่รู้ว่าเขาอยู่ที่ไหน'],
    ['shift_jis', 'こんにちは、お元気ですか。彼がどこにいるのか分かりません。'],
    ['euc-jp', 'こんにちは、お元気ですか。彼がどこにいるのか分かりません。'],
    ['euc-kr', '안녕하세요, 오늘은 어떠세요? 그가 어디에 있는지 모르겠어요.'],
    ['gb18030', '你好，你今天怎么样？我不知道他在哪里，这个是我们的。'],
    ['big5', '你好，你今天怎麼樣？我不知道他在哪裡，這個是我們的。'],
  ])('recognises %s', (encoding, text) => {
    const bytes = encodeAs(srt(text), encoding)
    expect(detectEncoding(bytes)).toBe(encoding)
    expect(decodeText(bytes, encoding)).toBe(srt(text))
  })
})
