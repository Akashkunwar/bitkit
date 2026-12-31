/** Which page of one file belongs to which page of another, and which words differ. No drawing, no pdf.js. */

/** What a page is recognised by. `look` is a small grey picture, only needed for pages with hardly any words. */
export type PageLook = { words: string[]; look?: Uint8Array; blank?: boolean }

/** Page numbers from 0. Null when the page is in the other file only. */
export type PagePair = { a: number | null; b: number | null }

const FEW = 5
/** Below this, two pages have too little in common to be versions of one page. */
const ALIKE = 0.35

/**
 * One pair of equal pages is worth more than two pairs that are only alike.
 * Forms and invoices share most of their words from page to page, and without
 * this a removed page would shift all pages after it.
 */
const worth = (alike: number) => alike ** 4

export function hasWords(page: PageLook): boolean {
  return page.words.length >= FEW
}

/** Splits at spaces. Scripts written without spaces are taken sign by sign. */
export function wordsOf(text: string): string[] {
  const alone = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}`
  return text.normalize('NFKC').match(new RegExp(`[${alone}]\\p{M}*|[^\\s${alone}]+`, 'gu')) ?? []
}

/** 1 for the same picture, 0 for unrelated ones. A light shift in brightness does not count. */
export function sameLook(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length)
  let sumA = 0
  let sumB = 0
  for (let i = 0; i < n; i += 1) {
    sumA += a[i]
    sumB += b[i]
  }
  const meanA = sumA / n
  const meanB = sumB / n
  let both = 0
  let onlyA = 0
  let onlyB = 0
  for (let i = 0; i < n; i += 1) {
    const x = a[i] - meanA
    const y = b[i] - meanB
    both += x * y
    onlyA += x * x
    onlyB += y * y
  }
  if (onlyA < n && onlyB < n) return 1
  if (onlyA < n || onlyB < n) return 0
  // Any two pages of black lines on white have something in common, so the scale starts halfway.
  return Math.max(0, both / Math.sqrt(onlyA * onlyB) - 0.5) * 2
}

/** Shared words as a share of all words, from two sorted lists of word numbers. */
function shared(a: Int32Array | Float64Array, b: Int32Array | Float64Array): number {
  let i = 0
  let j = 0
  let same = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      same += 1
      i += 1
      j += 1
    } else if (a[i] < b[j]) i += 1
    else j += 1
  }
  return (2 * same) / (a.length + b.length)
}

/** Every two neighbouring words as one number, so that the order of the words counts too. */
function neighbours(words: Int32Array, kinds: number): Float64Array {
  return Float64Array.from({ length: words.length - 1 }, (_, i) => words[i] * kinds + words[i + 1]).sort()
}

/**
 * Finds the pages that belong together, in order, so that one added page does
 * not make every page after it look changed. A page that was rewritten so much
 * that nothing matches is still paired when its neighbours leave no other choice.
 */
export function matchPages(a: readonly PageLook[], b: readonly PageLook[]): PagePair[] {
  const numbers = new Map<string, number>()
  const coded = (page: PageLook) =>
    Int32Array.from(page.words, (word) => {
      const known = numbers.get(word)
      if (known !== undefined) return known
      numbers.set(word, numbers.size)
      return numbers.size - 1
    })
  const inOrder = [a.map(coded), b.map(coded)]
  const pairsOf = inOrder.map((pages) => pages.map((page) => neighbours(page, numbers.size)))
  const [codesA, codesB] = inOrder.map((pages) => pages.map((page) => page.slice().sort()))
  const likeness = (i: number, j: number): number => {
    const [left, right] = [a[i], b[j]]
    if (left.blank || right.blank) return left.blank && right.blank ? 1 : 0
    if (hasWords(left) && hasWords(right)) {
      const alike = shared(codesA[i], codesB[j])
      if (alike < ALIKE) return alike
      return Math.max(ALIKE, (alike + shared(pairsOf[0][i], pairsOf[1][j])) / 2)
    }
    return left.look && right.look ? sameLook(left.look, right.look) : 0
  }

  const n = a.length
  const m = b.length
  const width = m + 1
  const best = new Float32Array((n + 1) * width)
  const like = new Float32Array(n * m)
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      const alike = likeness(i, j)
      like[i * m + j] = alike
      const together = alike >= ALIKE ? worth(alike) + best[(i + 1) * width + j + 1] : 0
      best[i * width + j] = Math.max(together, best[(i + 1) * width + j], best[i * width + j + 1])
    }
  }

  const pairs: PagePair[] = []
  let onlyA: number[] = []
  let onlyB: number[] = []
  const flush = () => {
    const lone = (i: number, j: number) => Boolean(a[i].blank) !== Boolean(b[j].blank)
    if (onlyA.length === onlyB.length && !onlyA.some((i, at) => lone(i, onlyB[at])))
      onlyA.forEach((i, at) => pairs.push({ a: i, b: onlyB[at] }))
    else pairs.push(...onlyA.map((i) => ({ a: i, b: null })), ...onlyB.map((j) => ({ a: null, b: j })))
    onlyA = []
    onlyB = []
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    const here = best[i * width + j]
    const alike = like[i * m + j]
    if (alike >= ALIKE && here <= worth(alike) + best[(i + 1) * width + j + 1] + 1e-4) {
      flush()
      pairs.push({ a: i, b: j })
      i += 1
      j += 1
    } else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) onlyA.push(i++)
    else onlyB.push(j++)
  }
  while (i < n) onlyA.push(i++)
  while (j < m) onlyB.push(j++)
  flush()
  return pairs
}

/** A stretch of words. `a` and `b` say where it starts in each list. */
export type WordRun = { type: 'equal' | 'add' | 'del'; words: string[]; a: number; b: number }

/** More changed words than this and the search would take too much memory. */
const MOST_CHANGES = 4000

/** So many words in a row that stand once in each text are the same place in both. */
const ANCHOR = 5

/** The places both texts surely share, in order: the longest list of them that does not cross. */
function anchors(a: readonly string[], b: readonly string[]): { a: number; b: number }[] {
  const once = (words: readonly string[]) => {
    const places = new Map<string, number>()
    for (let i = 0; i + ANCHOR <= words.length; i += 1) {
      const key = words.slice(i, i + ANCHOR).join(' ')
      places.set(key, places.has(key) ? -1 : i)
    }
    return places
  }
  const inB = once(b)
  const both = [...once(a)].flatMap(([key, at]) => {
    const other = inB.get(key) ?? -1
    return at >= 0 && other >= 0 ? [{ a: at, b: other }] : []
  })
  // The last place of the best list of each length, and what came before each place.
  const ends: number[] = []
  const before = new Int32Array(both.length).fill(-1)
  both.forEach(({ b: at }, i) => {
    let low = 0
    let high = ends.length
    while (low < high) {
      const half = (low + high) >> 1
      if (both[ends[half]].b < at) low = half + 1
      else high = half
    }
    if (low) before[i] = ends[low - 1]
    ends[low] = i
  })
  const list: { a: number; b: number }[] = []
  for (let i = ends.at(-1) ?? -1; i >= 0; i = before[i]) list.push(both[i])
  return list.reverse()
}

/**
 * The shortest list of added and removed words. Texts too far apart for that
 * are cut at the places they share, so that a moved chapter does not make all
 * the words round it look changed.
 */
export function diffWords(a: readonly string[], b: readonly string[]): WordRun[] {
  const short = shortest(a, b)
  if (short) return short
  const runs: WordRun[] = []
  const add = (run: WordRun) => {
    const last = runs.at(-1)
    if (last?.type === 'equal' && run.type === 'equal') for (const word of run.words) last.words.push(word)
    else if (run.words.length) runs.push(run)
  }
  const from = { a: 0, b: 0 }
  for (const place of [...anchors(a, b), { a: a.length, b: b.length }]) {
    const [left, right] = [a.slice(from.a, place.a), b.slice(from.b, place.b)]
    const between = shortest(left, right) ?? [
      { type: 'del' as const, words: left, a: 0, b: 0 },
      { type: 'add' as const, words: right, a: left.length, b: 0 },
    ]
    for (const run of between) add({ ...run, a: run.a + from.a, b: run.b + from.b })
    if (place.a < a.length) add({ type: 'equal', words: [a[place.a]], ...place })
    from.a = place.a + 1
    from.b = place.b + 1
  }
  return runs
}

/** After Myers. Null when the texts have too little in common. */
function shortest(a: readonly string[], b: readonly string[]): WordRun[] | null {
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail])
    tail += 1
  const n = a.length - head - tail
  const m = b.length - head - tail

  const runs: WordRun[] = []
  const push = (type: WordRun['type'], from: number, to: number, start: { a: number; b: number }) => {
    if (to > from) runs.push({ type, words: (type === 'add' ? b : a).slice(from, to), ...start })
  }
  push('equal', 0, head, { a: 0, b: 0 })

  const most = Math.min(n + m, MOST_CHANGES)
  const reach = new Int32Array(2 * most + 3)
  const middle = most + 1
  const steps: Int32Array[] = []
  let found = n + m === 0
  for (let d = 0; d <= most && !found; d += 1) {
    steps.push(reach.slice(middle - d, middle + d + 1))
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && reach[middle + k - 1] < reach[middle + k + 1])
      let x = down ? reach[middle + k + 1] : reach[middle + k - 1] + 1
      while (x < n && x - k < m && a[head + x] === b[head + x - k]) x += 1
      reach[middle + k] = x
      if (x >= n && x - k >= m) {
        found = true
        break
      }
    }
  }

  if (!found) return null

  // Followed back from the end, one changed word at a time.
  const back: { type: WordRun['type']; x: number; y: number }[] = []
  let x = n
  let y = m
  for (let d = steps.length - 1; d > 0; d -= 1) {
    const old = steps[d]
    const at = (k: number) => (Math.abs(k) <= d ? old[k + d] : -1)
    const k = x - y
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1))
    const from = down ? at(k + 1) : at(k - 1)
    const fromY = from - (down ? k + 1 : k - 1)
    while (x > (down ? from : from + 1)) back.push({ type: 'equal', x: (x -= 1), y: (y -= 1) })
    back.push({ type: down ? 'add' : 'del', x: from, y: fromY })
    x = from
    y = fromY
  }
  while (x > 0) back.push({ type: 'equal', x: (x -= 1), y: (y -= 1) })
  // Between two equal words, everything removed is shown before everything added.
  let removed: number[] = []
  let added: number[] = []
  let start = { a: head, b: head }
  let same = 0
  const settle = () => {
    push('del', start.a, start.a + removed.length, start)
    push('add', start.b, start.b + added.length, { a: start.a + removed.length, b: start.b })
    start = { a: start.a + removed.length, b: start.b + added.length }
    removed = []
    added = []
  }
  const settleSame = () => {
    push('equal', start.a, start.a + same, start)
    start = { a: start.a + same, b: start.b + same }
    same = 0
  }
  for (const step of back.reverse()) {
    if (step.type === 'equal') {
      if (removed.length || added.length) settle()
      same += 1
    } else {
      if (same) settleSame()
      ;(step.type === 'del' ? removed : added).push(step.type === 'del' ? step.x : step.y)
    }
  }
  if (same) settleSame()
  settle()
  push('equal', a.length - tail, a.length, { a: a.length - tail, b: b.length - tail })
  return runs
}

/** One place where words changed, with a few words round it. Pages count from 1. */
export type WordChange = { pageA: number; pageB: number; parts: WordRun[] }

const ROUND = 6

export function wordChanges(runs: readonly WordRun[], startsA: readonly number[], startsB: readonly number[]) {
  const pageAt = (starts: readonly number[], word: number) => {
    let page = 0
    while (page + 1 < starts.length && starts[page + 1] <= word) page += 1
    return page + 1
  }
  const changes: WordChange[] = []
  let current: WordChange | null = null
  runs.forEach((run, at) => {
    if (run.type !== 'equal') {
      if (!current) {
        current = { pageA: pageAt(startsA, run.a), pageB: pageAt(startsB, run.b), parts: [] }
        const before = runs[at - 1]
        if (before) current.parts.push({ ...before, words: before.words.slice(-ROUND) })
        changes.push(current)
      }
      current.parts.push(run)
    } else if (current) {
      // Changes close together read better as one.
      const last = at === runs.length - 1
      if (run.words.length > 2 * ROUND || last) {
        current.parts.push({ ...run, words: run.words.slice(0, ROUND) })
        current = null
      } else current.parts.push(run)
    }
  })
  return changes
}

export function countWords(runs: readonly WordRun[]): { added: number; removed: number } {
  const count = (type: WordRun['type']) =>
    runs.reduce((sum, run) => (run.type === type ? sum + run.words.length : sum), 0)
  return { added: count('add'), removed: count('del') }
}
