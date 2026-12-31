import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addHeard, dictationLanguage, DICTATION_LANGUAGES, startDictation } from '../lib/speechListen'

type Result = { isFinal: boolean; 0: { transcript: string } }

/** A recogniser that says what the test tells it to. */
class FakeRecognition {
  static made: FakeRecognition[] = []
  lang = ''
  continuous = false
  interimResults = false
  onresult: ((event: { resultIndex: number; results: Result[] }) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  results: Result[] = []
  aborted = false
  constructor() {
    FakeRecognition.made.push(this)
  }
  start() {}
  stop() {
    this.onend?.()
  }
  abort() {
    this.aborted = true
  }
  say(text: string, isFinal: boolean) {
    if (this.results.length && !this.results[this.results.length - 1].isFinal) this.results.pop()
    this.results.push({ isFinal, 0: { transcript: text } })
    this.onresult?.({ resultIndex: this.results.length - 1, results: this.results })
  }
}

const last = () => FakeRecognition.made[FakeRecognition.made.length - 1]

function begin() {
  const heard: string[] = []
  const interim: string[] = []
  const errors: string[] = []
  const ends: number[] = []
  const dictation = startDictation({
    lang: 'hi-IN',
    onText: (text, final) => void (final ? heard : interim).push(text),
    onEnd: () => void ends.push(1),
    onError: (problem) => void errors.push(problem),
  })
  return { dictation, heard, interim, errors, ends }
}

beforeEach(() => {
  vi.useFakeTimers()
  FakeRecognition.made = []
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('dictation', () => {
  it('goes on listening when the browser stops after a pause', () => {
    const { heard, ends } = begin()
    last().say('नमस्ते', true)
    vi.advanceTimersByTime(8000)
    last().onerror?.({ error: 'no-speech' })
    last().onend?.()
    vi.advanceTimersByTime(1000)
    expect(FakeRecognition.made).toHaveLength(2)
    expect(last().lang).toBe('hi-IN')
    last().say('दुनिया', true)
    expect(heard).toEqual(['नमस्ते', 'दुनिया'])
    expect(ends).toEqual([])
  })

  it('keeps words that were not final when the browser stopped', () => {
    const { heard } = begin()
    last().say('half a sentence', false)
    last().onend?.()
    expect(heard).toEqual(['half a sentence'])
  })

  it('waits for the last words after Stop, then ends once', () => {
    const { dictation, heard, ends } = begin()
    const rec = last()
    rec.stop = () => undefined
    rec.say('the last wor', false)
    dictation.stop()
    rec.say('the last words', true)
    rec.onend?.()
    vi.advanceTimersByTime(5000)
    expect(heard).toEqual(['the last words'])
    expect(ends).toEqual([1])
    expect(FakeRecognition.made).toHaveLength(1)
  })

  it('ends after Stop even when the browser never answers', () => {
    const { dictation, heard, ends } = begin()
    last().stop = () => undefined
    last().say('unfinished', false)
    dictation.stop()
    vi.advanceTimersByTime(3000)
    expect(heard).toEqual(['unfinished'])
    expect(ends).toEqual([1])
  })

  it('passes each result on once', () => {
    const { heard, interim } = begin()
    last().say('one', true)
    last().say('two', false)
    last().say('two three', true)
    expect(heard).toEqual(['one', 'two three'])
    expect(interim).toContain('two')
  })

  it('stops for good when the microphone is blocked', () => {
    const { errors, ends } = begin()
    last().onerror?.({ error: 'not-allowed' })
    last().onend?.()
    vi.advanceTimersByTime(5000)
    expect(errors).toEqual(['blocked'])
    expect(ends).toEqual([1])
    expect(FakeRecognition.made).toHaveLength(1)
  })

  it('gives up on a recogniser that keeps ending at once', () => {
    const { errors, ends } = begin()
    for (let i = 0; i < 20 && !ends.length; i += 1) {
      last().onend?.()
      vi.advanceTimersByTime(800)
    }
    expect(FakeRecognition.made).toHaveLength(5)
    expect(errors).toEqual(['stopped'])
  })

  it('calls nothing back once the page has closed', () => {
    const { dictation, ends } = begin()
    const rec = last()
    dictation.cancel()
    rec.onend?.()
    vi.advanceTimersByTime(3000)
    expect(rec.aborted).toBe(true)
    expect(ends).toEqual([])
    expect(FakeRecognition.made).toHaveLength(1)
  })
})

describe('adding words to the text', () => {
  it('puts in spaces and capitals where they belong', () => {
    expect(addHeard('', 'hello there')).toBe('Hello there')
    expect(addHeard('Hello there', ' how are you')).toBe('Hello there how are you')
    expect(addHeard('It is done.', 'next')).toBe('It is done. Next')
    expect(addHeard('One\n', 'two')).toBe('One\nTwo')
    expect(addHeard('Well', ', yes')).toBe('Well, yes')
    expect(addHeard('नमस्ते', 'दुनिया')).toBe('नमस्ते दुनिया')
    expect(addHeard('same', '  ')).toBe('same')
  })

  it('puts no space into writing that has none', () => {
    expect(addHeard('你好', '世界')).toBe('你好世界')
    expect(addHeard('今日は。', 'いい天気')).toBe('今日は。いい天気')
    expect(addHeard('สวัสดี', 'ครับ')).toBe('สวัสดีครับ')
    expect(addHeard('你好', 'BitKit')).toBe('你好 BitKit')
  })
})

describe('the first language', () => {
  it('follows the page, then the browser', () => {
    expect(dictationLanguage('hi', ['en-US'])).toBe('hi-IN')
    expect(dictationLanguage('en', ['en-GB', 'en'])).toBe('en-GB')
    expect(dictationLanguage('en', ['fr'])).toBe('fr-FR')
    expect(dictationLanguage('en', ['xx', 'mr'])).toBe('mr-IN')
    expect(dictationLanguage('en', [])).toBe('en-US')
  })

  it('offers each language once', () => {
    expect(new Set(DICTATION_LANGUAGES).size).toBe(DICTATION_LANGUAGES.length)
    expect(DICTATION_LANGUAGES.length).toBeGreaterThan(70)
  })
})
