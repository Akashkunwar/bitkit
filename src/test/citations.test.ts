import { describe, expect, it } from 'vitest'
import {
  citationStyles,
  emptySource,
  looksTitleCased,
  readDate,
  readEdition,
  readLink,
  toSentenceCase,
  writeCitation,
  type Source,
  toItem,
  type StyleId,
} from '../lib/cite'
import { writeReference } from '../lib/csl/engine'
import { toText } from '../lib/csl/rich'
import { looksLikeOrganisation, parseNames, suggestRow, type Author } from '../lib/citeNames'

const person = (given: string, family: string): Author => ({ kind: 'person', given, family })
const organisation = (family: string): Author => ({ kind: 'organisation', given: '', family })

const styles = citationStyles()

function cite(style: StyleId, source: Partial<Source>): string {
  return writeCitation(styles, style, { ...emptySource(), ...source }).text
}

const book: Partial<Source> = {
  title: 'Notes on the analytical engine',
  publisher: 'Taylor and Francis',
  year: '1843',
}
const ada = person('Ada', 'Lovelace')
const charles = person('Charles', 'Babbage')
const mary = person('Mary Fairfax', 'Somerville')

describe('authors in each citation style', () => {
  it('never turns an organisation around', () => {
    const source = { ...book, authors: [organisation('World Health Organization')] }
    expect(cite('apa', source)).toBe(
      'World Health Organization. (1843). Notes on the analytical engine. Taylor and Francis.',
    )
    expect(cite('mla', source)).toBe(
      'World Health Organization. Notes on the Analytical Engine. Taylor and Francis, 1843.',
    )
    expect(cite('chicago', source)).toBe(
      'World Health Organization. Notes on the Analytical Engine. Taylor and Francis, 1843.',
    )
  })

  it('prints initials in APA and full names in MLA and Chicago', () => {
    const source = { ...book, authors: [person('Augusta Ada', 'King')] }
    expect(cite('apa', source)).toMatch(/^King, A\. A\. \(1843\)\./)
    expect(cite('mla', source)).toMatch(/^King, Augusta Ada\. /)
    expect(cite('chicago', source)).toMatch(/^King, Augusta Ada\. /)
  })

  it('reads a whole name or a whole list typed into one box', () => {
    const typed = (family: string, given = '') =>
      cite('apa', { ...book, authors: [person(given, family)] }).split(' (')[0]
    expect(typed('Lovelace, Ada')).toBe('Lovelace, A.')
    expect(typed('', 'Lovelace, Ada')).toBe('Lovelace, A.')
    expect(typed('Lovelace, Ada; Babbage, Charles')).toBe('Lovelace, A., & Babbage, C.')
    expect(typed('Ada Lovelace and World Health Organization')).toBe('Lovelace, A., & World Health Organization.')
    expect(typed('King, Jr.', 'Martin Luther')).toBe('King, M. L., Jr.')
    expect(typed('World Health Organization')).toBe('World Health Organization.')
    expect(suggestRow(person('World Health', 'Organization'))).toEqual([organisation('World Health Organization')])
    expect(suggestRow(person('', 'Ada Lovelace'))).toEqual([ada])
    expect(suggestRow(person('Ada', 'Lovelace'))).toBeNull()
    expect(suggestRow(person('', 'van Gogh'))).toBeNull()
    expect(suggestRow(person('Mary Fairfax Somerville', ''))).toEqual([mary])
    expect(typed('', 'Premchand')).toBe('Premchand.')
  })

  it('names both of two authors, turning only the first around in MLA and Chicago', () => {
    const source = { ...book, authors: [ada, charles] }
    expect(cite('apa', source)).toMatch(/^Lovelace, A\., & Babbage, C\. \(1843\)/)
    expect(cite('mla', source)).toMatch(/^Lovelace, Ada, and Charles Babbage\. /)
    expect(cite('chicago', source)).toMatch(/^Lovelace, Ada, and Charles Babbage\. /)
  })

  it('uses "et al." from three authors in MLA only', () => {
    const source = { ...book, authors: [ada, charles, mary] }
    expect(cite('apa', source)).toMatch(/^Lovelace, A\., Babbage, C\., & Somerville, M\. F\. \(1843\)/)
    expect(cite('mla', source)).toMatch(/^Lovelace, Ada, et al\. /)
    expect(cite('chicago', source)).toMatch(/^Lovelace, Ada, Charles Babbage, and Mary Fairfax Somerville\. /)
  })

  it('shortens long lists where each manual says', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => person('Gi', `Name${String.fromCharCode(65 + index)}`))
    expect(cite('apa', { ...book, authors: many(20) })).toContain('NameS, G., & NameT, G. (1843)')
    expect(cite('apa', { ...book, authors: many(21) })).toContain('NameS, G., … NameU, G. (1843)')
    expect(cite('chicago', { ...book, authors: many(6) })).toContain('Gi NameE, and Gi NameF.')
    expect(cite('chicago', { ...book, authors: many(7) })).toMatch(/^NameA, Gi, Gi NameB, Gi NameC, et al\. /)
  })

  it('starts with the title when there is no author', () => {
    expect(cite('apa', book)).toBe('Notes on the analytical engine. (1843). Taylor and Francis.')
    expect(cite('mla', book)).toBe('Notes on the Analytical Engine. Taylor and Francis, 1843.')
    expect(cite('chicago', book)).toBe('Notes on the Analytical Engine. Taylor and Francis, 1843.')
  })

  it('handles hyphens, initials, Jr. and small words in names', () => {
    const apa = (author: Author) => cite('apa', { ...book, authors: [author] }).split(' (')[0]
    expect(apa(person('Jean-Paul', 'Sartre'))).toBe('Sartre, J.-P.')
    expect(apa(person('J.R.R.', 'Tolkien'))).toBe('Tolkien, J. R. R.')
    expect(apa(person('JK', 'Rowling'))).toBe('Rowling, J. K.')
    expect(apa(person('ADA', 'LOVELACE'))).toBe('LOVELACE, A.')
    expect(apa(person('Martin Luther', 'King Jr'))).toBe('King, M. L., Jr.')
    expect(apa(person('Vincent', 'van Gogh'))).toBe('van Gogh, V.')
    expect(apa(person('', 'Plato'))).toBe('Plato.')
    expect(cite('chicago', { ...book, authors: [person('Vincent', 'van Gogh')] })).toMatch(/^Gogh, Vincent van\. /)
    expect(cite('chicago', { ...book, authors: [person('Charles', 'De Gaulle')] })).toMatch(/^De Gaulle, Charles\. /)
  })

  it('keeps names in other scripts readable', () => {
    expect(cite('mla', { ...book, authors: [person('महादेवी', 'वर्मा')] })).toMatch(/^वर्मा, महादेवी\. /)
    expect(cite('apa', { ...book, authors: [person('महादेवी', 'वर्मा')] })).toMatch(/^वर्मा, म\. /)
    expect(cite('mla', { ...book, authors: [person('泽东', '毛')] })).toMatch(/^毛泽东\. /)
  })

  it('follows the rule for an organisation that publishes its own work', () => {
    const source = {
      ...book,
      authors: [organisation('World Health Organization')],
      publisher: 'World Health Organization',
    }
    expect(cite('apa', source)).toBe('World Health Organization. (1843). Notes on the analytical engine.')
    expect(cite('mla', source)).toBe('Notes on the Analytical Engine. World Health Organization, 1843.')
    expect(cite('chicago', source)).toMatch(/^World Health Organization\. .*World Health Organization, 1843\.$/)
  })
})

describe('the rest of a reference', () => {
  const article: Partial<Source> = {
    kind: 'article',
    authors: [ada, charles],
    title: 'Sexism in the academy: a review of the evidence',
    container: 'Journal of higher education',
    volume: '34',
    issue: '2',
    pages: 'pp. 123-128',
    year: '2019',
    month: '3',
    link: 'https://doi.org/10.1000/xyz123.',
  }

  it('writes a journal article', () => {
    expect(cite('apa', article)).toBe(
      'Lovelace, A., & Babbage, C. (2019). Sexism in the academy: A review of the evidence. Journal of Higher Education, 34(2), 123–128. https://doi.org/10.1000/xyz123',
    )
    expect(cite('mla', article)).toBe(
      'Lovelace, Ada, and Charles Babbage. “Sexism in the Academy: A Review of the Evidence.” Journal of Higher Education, vol. 34, no. 2, Mar. 2019, pp. 123–28, https://doi.org/10.1000/xyz123.',
    )
    expect(cite('chicago', article)).toBe(
      'Lovelace, Ada, and Charles Babbage. “Sexism in the Academy: A Review of the Evidence.” Journal of Higher Education 34, no. 2 (2019): 123–28. https://doi.org/10.1000/xyz123.',
    )
  })

  it('writes a web page, with the day it was read only where the style wants it', () => {
    const page: Partial<Source> = {
      kind: 'website',
      authors: [ada],
      title: 'How to cite a page',
      container: 'BBC News',
      link: 'https://example.com/page',
      accessed: '2024-12-01',
    }
    expect(cite('apa', page)).toBe(
      'Lovelace, A. (n.d.). How to cite a page. BBC News. Retrieved December 1, 2024, from https://example.com/page',
    )
    expect(cite('apa', { ...page, year: '2024', month: '3', day: '12' })).toBe(
      'Lovelace, A. (2024, March 12). How to cite a page. BBC News. https://example.com/page',
    )
    expect(cite('mla', { ...page, year: '2024', month: '3', day: '12' })).toBe(
      'Lovelace, Ada. “How to Cite a Page.” BBC News, 12 Mar. 2024, https://example.com/page.',
    )
    expect(cite('mla', page)).toContain('https://example.com/page. Accessed 1 Dec. 2024.')
    expect(cite('chicago', page)).toContain('Accessed December 1, 2024. https://example.com/page.')
  })

  it('never changes a web address', () => {
    const link = 'https://example.com/a..b/../c?q=1,,2&x=..'
    for (const style of ['apa', 'mla', 'chicago'] as const) {
      expect(cite(style, { ...book, authors: [ada], link })).toContain(link)
    }
  })

  it('settles punctuation and nested quotation marks where parts meet', () => {
    const titled = (title: string) => cite('mla', { ...article, title }).split('Babbage. ')[1]
    expect(titled('What is this?')).toMatch(/^“What Is This\?” Journal/)
    expect(titled('Reading "Hamlet" today')).toMatch(/^“Reading ‘Hamlet’ Today\.” Journal/)
    expect(titled('The "end"')).toMatch(/^“The ‘End\.’” Journal/)
    expect(cite('mla', { ...book, publisher: 'Knopf Inc.' })).toContain('Knopf Inc., 1843.')
    expect(cite('apa', { ...book, publisher: 'Knopf Inc.' })).toMatch(/Knopf Inc\.$/)
  })

  it('marks italics and makes typed markup harmless', () => {
    const { html, runs } = writeCitation(styles, 'apa', {
      ...emptySource(),
      ...book,
      authors: [ada],
      title: 'A <script>alert(1)</script> & more',
    })
    expect(html).toBe(
      'Lovelace, A. (1843). <i>A &lt;script&gt;alert(1)&lt;/script&gt; &amp; more</i>. Taylor and Francis.',
    )
    expect(runs.filter((run) => run.italic).map((run) => run.text)).toEqual(['A <script>alert(1)</script> & more'])
  })

  it('leaves a title in another language as typed', () => {
    const title = 'À la recherche du temps perdu'
    expect(cite('mla', { ...book, title, foreign: true })).toContain(title)
  })

  it('can write the short form that goes in the text', () => {
    const inText = (style: StyleId, authors: Author[]) =>
      toText(writeReference(styles[style], toItem({ ...emptySource(), ...book, authors }, style), 'citation'))
    expect(inText('apa', [ada, charles])).toBe('(Lovelace & Babbage, 1843)')
    expect(inText('apa', [ada, charles, mary])).toBe('(Lovelace et al., 1843)')
    expect(inText('mla', [ada, charles])).toBe('(Lovelace and Babbage)')
  })

  it('gives titles the capitals each style asks for', () => {
    const title = 'a walk between the up-to-date walls: of DNA and iPhones with friends from home'
    expect(cite('mla', { ...book, title })).toContain(
      'A Walk between the Up-to-Date Walls: Of DNA and iPhones with Friends from Home',
    )
    expect(cite('chicago', { ...book, title })).toContain(
      'A Walk Between the Up-to-Date Walls: Of DNA and iPhones with',
    )
    expect(cite('apa', { ...book, title })).toContain(
      'A walk between the up-to-date walls: Of DNA and iPhones with friends from home',
    )
    expect(cite('apa', { ...book, title: 'iPhone nation: p53 and mRNA' })).toContain('iPhone nation: p53 and mRNA')
    expect(cite('apa', { ...book, title: 'le monde: une histoire', foreign: true })).toContain('le monde: une histoire')
  })
})

describe('reading what was typed', () => {
  const names = (text: string) =>
    parseNames(text).map((author) =>
      author.kind === 'organisation' ? `[${author.family}]` : `${author.family}|${author.given}`,
    )

  it.each<[string, string[]]>([
    ['Lovelace, Ada', ['Lovelace|Ada']],
    ['Ada Lovelace', ['Lovelace|Ada']],
    ['World Health Organization', ['[World Health Organization]']],
    ['Ada Lovelace and Charles Babbage', ['Lovelace|Ada', 'Babbage|Charles']],
    ['Ada Lovelace, Charles Babbage, Mary Somerville', ['Lovelace|Ada', 'Babbage|Charles', 'Somerville|Mary']],
    ['Lovelace, A., Babbage, C., & Somerville, M. F.', ['Lovelace|A.', 'Babbage|C.', 'Somerville|M. F.']],
    ['Lovelace, Ada, and Charles Babbage', ['Lovelace|Ada', 'Babbage|Charles']],
    ['Lovelace, Ada; Babbage, Charles', ['Lovelace|Ada', 'Babbage|Charles']],
    ['Lovelace, Ada\nBabbage, Charles', ['Lovelace|Ada', 'Babbage|Charles']],
    ['García Márquez, Gabriel', ['García Márquez|Gabriel']],
    ['Vincent van Gogh', ['van Gogh|Vincent']],
    ['Dr. Martin Luther King Jr.', ['King Jr.|Martin Luther']],
    ['King, Martin Luther, Jr.', ['King Jr.|Martin Luther']],
    ['Department of Health and Human Services', ['[Department of Health and Human Services]']],
    ['Food and Agriculture Organization', ['[Food and Agriculture Organization]']],
    ['National Aeronautics and Space Administration', ['[National Aeronautics and Space Administration]']],
    ['UNICEF and the World Bank', ['[UNICEF]', '[the World Bank]']],
    ['Ada Lovelace et al.', ['Lovelace|Ada']],
    ['महादेवी वर्मा और प्रेमचंद', ['वर्मा|महादेवी', 'प्रेमचंद|']],
    ['Plato', ['Plato|']],
    ['Norman DA, Nielsen J, Card SK.', ['Norman|DA', 'Nielsen|J', 'Card|SK.']],
    ['Smith, M. A., & Jones, B.A.', ['Smith|M. A.', 'Jones|B.A.']],
    ['Jane Smith, MA, and García Márquez, M. A.', ['Smith|Jane', 'García Márquez|M. A.']],
    ['By Donald A. Norman, and Jakob Nielsen.', ['Norman|Donald A.', 'Nielsen|Jakob']],
    ['Elizabeth II', ['II|Elizabeth']],
    ['王 小明, 李 雷', ['王|小明', '李|雷']],
    ['Amazon Web Services, Inc.', ['[Amazon Web Services, Inc.]']],
    ['श्री रवीन्द्रनाथ टैगोर | महादेवी वर्मा', ['टैगोर|रवीन्द्रनाथ', 'वर्मा|महादेवी']],
    ['NITI Aayog', ['[NITI Aayog]']],
    ['', []],
    [' , ; and ', []],
  ])('reads %j', (text, expected) => {
    expect(names(text)).toEqual(expected)
  })

  it('tells people from organisations', () => {
    for (const name of ['Ada Lovelace', 'Joseph Banks', 'Alonzo Church', 'JK', 'Simone de Beauvoir']) {
      expect(looksLikeOrganisation(name), name).toBe(false)
    }
    for (const name of ['University of Delhi', 'NASA', 'भारत सरकार', 'The Beatles']) {
      expect(looksLikeOrganisation(name), name).toBe(true)
    }
  })

  it('reads years, seasons and days, and says when it cannot', () => {
    const date = (year: string, month = '', day = '') => readDate({ year, month, day })
    expect(date('2024').date).toEqual({ 'date-parts': [[2024]] })
    expect(date('२०२४').date).toEqual({ 'date-parts': [[2024]] })
    expect(date('c. 1843').date).toEqual({ 'date-parts': [[1843]], circa: true })
    expect(date('380 BCE').date).toEqual({ 'date-parts': [[-380]] })
    expect(date('2019-21').date).toEqual({ 'date-parts': [[2019], [2021]] })
    expect(date('in press').date).toEqual({ literal: 'in press' })
    expect(date('n.d.')).toEqual({})
    expect(date('12/03/2024').problem).toBe('year')
    expect(date('2023', '2', '29')).toEqual({ date: { 'date-parts': [[2023, 2]] }, problem: 'day' })
    expect(date('2024', '2', '29').date).toEqual({ 'date-parts': [[2024, 2, 29]] })
    expect(date('2024', '', '5').problem).toBe('day-needs-month')
    expect(date('2024', 's1').date).toEqual({ 'date-parts': [[2024]], season: 1 })
  })

  it('reads links and editions', () => {
    expect(readLink('doi: 10.1000/xyz')).toEqual({ DOI: '10.1000/xyz' })
    expect(readLink('http://dx.doi.org/10.1000/xyz.')).toEqual({ DOI: '10.1000/xyz' })
    expect(readLink('https://example.com')).toEqual({ URL: 'https://example.com' })
    expect(readEdition('Second edition')).toBe('2')
    expect(readEdition('1st')).toBe('')
    expect(readEdition('Revised edition')).toBe('Revised ed.')
    expect(readEdition('Revised')).toBe('Revised ed.')
    expect(readEdition('King James Version')).toBe('King James Version')
  })

  it('offers small letters only for a title in capitals', () => {
    expect(looksTitleCased('The Great War and Modern Memory')).toBe(true)
    expect(looksTitleCased('The great war and modern memory')).toBe(false)
    expect(looksTitleCased('Godaan')).toBe(false)
    expect(toSentenceCase('The Role of DNA: What Do I Know?')).toBe('The role of DNA: What do I know?')
    expect(toSentenceCase('WAR AND PEACE')).toBe('War and peace')
  })
})
