import { describe, expect, it } from 'vitest'
import {
  countWords,
  diffWords,
  matchPages,
  sameLook,
  wordChanges,
  wordsOf,
  type PageLook,
  type WordRun,
} from '../lib/pdfCompare'

const page = (text: string): PageLook => ({ words: wordsOf(text) })
const blank: PageLook = { words: [], blank: true }
const texts = [
  'the first chapter tells how the river was found long ago',
  'second comes a list of tools ropes boats and maps needed',
  'third some people disagree about money rent food wages taxes',
  'lastly thanks go to everybody helping with proofs and printing',
]
const show = (pairs: ReturnType<typeof matchPages>) => pairs.map(({ a, b }) => `${a ?? '-'}:${b ?? '-'}`).join(' ')

describe('pages that belong together', () => {
  const file = texts.map(page)

  it('keeps every page matched when a blank one is put in front', () => {
    expect(show(matchPages(file, [blank, ...file]))).toBe('-:0 0:1 1:2 2:3 3:4')
  })

  it('finds a page that was taken out, and one put in the middle', () => {
    expect(show(matchPages(file, [file[0], file[2], file[3]]))).toBe('0:0 1:- 2:1 3:2')
    const added = page('an entirely new page about gardens flowers bees honey')
    expect(show(matchPages(file, [file[0], added, ...file.slice(1)]))).toBe('0:0 -:1 1:2 2:3 3:4')
  })

  it('keeps an edited page with its older version', () => {
    const edited = page(texts[1].replace('ropes', 'chains').replace('maps', 'charts'))
    expect(show(matchPages(file, [file[0], edited, file[2], file[3]]))).toBe('0:0 1:1 2:2 3:3')
  })

  it('pairs a rewritten page when its neighbours fit, but never with a blank one', () => {
    const other = page('nothing here resembles what stood before at any point whatsoever')
    expect(show(matchPages(file, [file[0], other, file[2], file[3]]))).toBe('0:0 1:1 2:2 3:3')
    expect(show(matchPages(file, [file[0], blank, file[2], file[3]]))).toBe('0:0 1:- -:1 2:2 3:3')
  })

  it('goes by the look of pages without words', () => {
    const scan = (seed: number): PageLook => ({
      words: [],
      look: Uint8Array.from({ length: 300 }, (_, i) => ((i * seed * 7919) % 97 > 48 ? 255 : 20)),
    })
    const scans = [scan(1), scan(5), scan(11)]
    expect(show(matchPages(scans, [scan(23), ...scans]))).toBe('-:0 0:1 1:2 2:3')
  })

  it('takes an empty side', () => {
    expect(show(matchPages([], file.slice(0, 2)))).toBe('-:0 -:1')
    expect(matchPages([], [])).toEqual([])
  })

  it('is quick for two long files', () => {
    const long = Array.from({ length: 400 }, (_, i) =>
      page(Array.from({ length: 300 }, (_, k) => `w${(i * 31 + k * 17) % 5000}`).join(' ')),
    )
    const start = performance.now()
    expect(matchPages(long, [blank, ...long])).toHaveLength(401)
    expect(performance.now() - start).toBeLessThan(5000)
  })
})

describe('likeness of pictures', () => {
  it('ignores a change of brightness', () => {
    const a = Uint8Array.from({ length: 100 }, (_, i) => (i % 7) * 20)
    expect(
      sameLook(
        a,
        a.map((v) => v + 30),
      ),
    ).toBeCloseTo(1)
    expect(sameLook(a, new Uint8Array(100).fill(255))).toBe(0)
  })
})

describe('words', () => {
  it('splits at spaces, and sign by sign where there are none', () => {
    expect(wordsOf('Pay the\nrent,  now')).toEqual(['Pay', 'the', 'rent,', 'now'])
    expect(wordsOf('नमस्ते दुनिया')).toEqual(['नमस्ते', 'दुनिया'])
    expect(wordsOf('東京都 2026')).toEqual(['東', '京', '都', '2026'])
    // One sign for "fi" is the same as two letters.
    expect(wordsOf('ﬁnal')).toEqual(['final'])
    expect(wordsOf('  ')).toEqual([])
  })
})

describe('changed words', () => {
  const brief = (runs: WordRun[]) =>
    runs.map(({ type, words }) => ({ equal: '=', add: '+', del: '-' })[type] + words.join(' '))
  const rebuilt = (runs: WordRun[], skip: WordRun['type']) =>
    runs.filter(({ type }) => type !== skip).flatMap(({ words }) => words)

  it('names a replaced word', () => {
    expect(brief(diffWords(wordsOf('we pay 40 euros a month'), wordsOf('we pay 55 euros a month')))).toEqual([
      '=we pay',
      '-40',
      '+55',
      '=euros a month',
    ])
  })

  it('handles empty and equal texts', () => {
    expect(diffWords([], [])).toEqual([])
    expect(brief(diffWords([], ['new']))).toEqual(['+new'])
    expect(brief(diffWords(['old'], []))).toEqual(['-old'])
    expect(brief(diffWords(['same'], ['same']))).toEqual(['=same'])
  })

  it('gives both texts back, for any pair, with the right places', () => {
    let seed = 7
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let round = 0; round < 300; round += 1) {
      const a = Array.from({ length: next(14) }, () => 'abcd'[next(4)])
      const b = Array.from({ length: next(14) }, () => 'abcd'[next(4)])
      const runs = diffWords(a, b)
      expect(rebuilt(runs, 'add')).toEqual(a)
      expect(rebuilt(runs, 'del')).toEqual(b)
      for (const run of runs) {
        if (run.type !== 'add') expect(a.slice(run.a, run.a + run.words.length)).toEqual(run.words)
        if (run.type !== 'del') expect(b.slice(run.b, run.b + run.words.length)).toEqual(run.words)
      }
    }
  })

  it('does not choke on two long texts with nothing in common', () => {
    const a = Array.from({ length: 20000 }, (_, i) => `a${i}`)
    const b = Array.from({ length: 20000 }, (_, i) => `b${i}`)
    expect(countWords(diffWords(a, b))).toEqual({ added: 20000, removed: 20000 })
  })

  it('shows each change once, with its pages and a few words round it', () => {
    const start = Array.from({ length: 30 }, (_, i) => `s${i}`)
    const end = Array.from({ length: 30 }, (_, i) => `e${i}`)
    const a = [...start, 'old', ...end]
    const b = ['title', ...start, 'new', ...end]
    const changes = wordChanges(diffWords(a, b), [0, 25], [0, 10, 26])
    expect(changes.map(({ pageA, pageB }) => [pageA, pageB])).toEqual([
      [1, 1],
      [2, 3],
    ])
    expect(brief(changes[1].parts)).toEqual(['=s24 s25 s26 s27 s28 s29', '-old', '+new', '=e0 e1 e2 e3 e4 e5'])
  })
})
