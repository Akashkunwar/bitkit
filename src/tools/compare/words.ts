import type { WordChange } from '../../lib/pdfCompare'
import type { Comparison, PageDiff } from './run'

type L = (en: string, hi: string) => string

export const percent = (share: number) => {
  const value = share * 100
  return value > 0 && value < 0.01 ? '<0.01%' : `${value.toFixed(2)}%`
}

export const differs = (page: PageDiff) => page.changed > 0

export function pageHeading({ a, b, changed, scaled, unsure }: PageDiff, L: L): string {
  return [
    a !== null && b !== null && a !== b
      ? L(`Page ${a}, now page ${b}`, `पेज ${a}, अब पेज ${b}`)
      : L(`Page ${a ?? b}`, `पेज ${a ?? b}`),
    a === null
      ? L('only in the revised PDF', 'सिर्फ़ बदली हुई PDF में')
      : b === null
        ? L('only in the original PDF', 'सिर्फ़ मूल PDF में')
        : changed
          ? L(`${percent(changed)} looks different`, `${percent(changed)} अलग दिखता है`)
          : unsure
            ? L('could not be compared', 'मिलाया नहीं जा सका')
            : L('no visible change', 'कोई बदलाव नहीं दिखा'),
    scaled ? L('sizes differ, the second was scaled', 'आकार अलग हैं, दूसरे को पहले के बराबर किया गया') : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** What happened to the pages, such as "1 added, 2 changed". */
export function pageSummary({ pages }: Comparison, L: L): string {
  const added = pages.filter(({ a }) => a === null).length
  const removed = pages.filter(({ b }) => b === null).length
  const changed = pages.filter((page) => page.a !== null && page.b !== null && differs(page)).length
  if (!added && !removed && !changed) return L('No page looks different.', 'कोई पेज अलग नहीं दिखता।')
  const count = (n: number, en: string, one: string, many: string) =>
    n ? [L(`${n} ${n === 1 ? 'page' : 'pages'} ${en}`, `${n} पेज ${n === 1 ? one : many}`)] : []
  const all = [
    ...count(changed, 'changed', 'बदला', 'बदले'),
    ...count(added, 'added', 'जोड़ा गया', 'जोड़े गए'),
    ...count(removed, 'removed', 'हटाया गया', 'हटाए गए'),
  ].join(', ')
  return L(`${all}.`, `${all}।`)
}

export function wordSummary({ words }: Comparison, L: L): string {
  if (!words.added && !words.removed) return L('The words are the same.', 'शब्द एक जैसे हैं।')
  const many = (n: number) => (n === 1 ? 'word' : 'words')
  return L(
    `${words.added} ${many(words.added)} added, ${words.removed} ${many(words.removed)} removed.`,
    `${words.added} शब्द ${words.added === 1 ? 'जोड़ा गया' : 'जोड़े गए'}, ${words.removed} शब्द ${words.removed === 1 ? 'हटाया गया' : 'हटाए गए'}।`,
  )
}

export function changePlace({ pageA, pageB, parts }: WordChange, L: L): string {
  // Added words have no page in the original, and the other way round.
  if (!parts.some(({ type }) => type === 'del'))
    return L(`Page ${pageB} of the revised PDF`, `बदली हुई PDF का पेज ${pageB}`)
  if (!parts.some(({ type }) => type === 'add'))
    return L(`Page ${pageA} of the original PDF`, `मूल PDF का पेज ${pageA}`)
  return pageA === pageB
    ? L(`Page ${pageA}`, `पेज ${pageA}`)
    : L(`Page ${pageA}, now page ${pageB}`, `पेज ${pageA}, अब पेज ${pageB}`)
}
