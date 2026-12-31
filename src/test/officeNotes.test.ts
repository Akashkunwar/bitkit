import { describe, expect, it } from 'vitest'
import { blocksToText } from '../lib/docBlocks'
import { markPageNumbers, writePageNumbers } from '../lib/docxLayout'
import { readEpub } from '../lib/epubBlocks'
import { missingWords } from '../lib/exactPages'
import { lostNotes } from '../lib/officeNotes'
import { zipStore } from '../lib/zip'

describe('what did not come along', () => {
  it('is said in words, in both languages, and only when there is something', () => {
    expect(lostNotes({}, 'en')).toEqual([])
    expect(lostNotes({ charts: 0, comments: 3 }, 'en')).toEqual(['3 comments are left out.'])
    expect(lostNotes({ comments: 1 }, 'en')).toEqual(['A comment is left out.'])
    expect(lostNotes({ hiddenSheets: 2 }, 'hi')).toEqual(['2 छिपी शीट छोड़ दी गई।'])
  })

  it('leaves out what the chosen look does show', () => {
    expect(lostNotes({ headers: 1, notes: 2 }, 'en', ['headers'])).toEqual([
      '2 slides have speaker notes, which are left out.',
    ])
  })
})

describe('words that are not on the exact pages', () => {
  it('are counted, however the words are cut up', () => {
    expect(missingWords('Hello bright world', 'hel lo BRIGHT\nworld')).toBe(0)
    expect(missingWords('Hello bright world', 'Hello')).toBe(2)
    expect(missingWords('नमस्ते दुनिया', 'नमस्ते')).toBe(1)
  })
})

describe('page numbers in the header of a Word file', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  const run = (inner: string) => `<w:r>${inner}</w:r>`

  it('follow the page instead of the number that was saved', () => {
    const field = (code: string, saved: string) =>
      run('<w:fldChar w:fldCharType="begin"/>') +
      run(`<w:instrText> ${code} </w:instrText>`) +
      run('<w:fldChar w:fldCharType="separate"/>') +
      run(`<w:t>${saved}</w:t>`) +
      run('<w:fldChar w:fldCharType="end"/>')
    const marked = markPageNumbers(
      `<w:hdr ${W}><w:p>${run('<w:t>Page </w:t>')}${field('PAGE', '7')}${run('<w:t> of </w:t>')}<w:fldSimple w:instr=" NUMPAGES "><w:r><w:t>9</w:t></w:r></w:fldSimple></w:p></w:hdr>`,
    )
    const page = document.createElement('p')
    page.textContent = [...marked.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((part) => part[1]).join('')
    writePageNumbers(page, 2, 12)
    expect(page.textContent).toBe('Page 2 of 12')
  })
})

describe('notes in a book', () => {
  it('carry a number that does not run into the words', async () => {
    const files = {
      'META-INF/container.xml': '<container><rootfiles><rootfile full-path="a.opf"/></rootfiles></container>',
      'a.opf':
        '<package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>',
      'a.xhtml':
        '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>It was late<a href="#n1" role="doc-noteref">1</a>.</p><aside id="n1"><p>Past ten.</p></aside></body></html>',
    }
    const zip = zipStore(Object.entries(files).map(([name, body]) => ({ name, data: new TextEncoder().encode(body) })))
    const text = blocksToText((await readEpub(zip)).blocks)
    expect(text).toContain('late[1].')
    expect(text).toContain('[1] Past ten.')
  })
})
