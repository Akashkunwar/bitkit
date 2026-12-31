import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { describe, expect, it } from 'vitest'
import { EMBEDS, embedCode } from '../lib/embeds'
import { I18nContext, makeTranslator } from '../lib/i18n'
import type { SignRequest } from '../lib/signPlaces'
import { SignView } from '../tools/signrequest/SignView'

const request: SignRequest = {
  title: 'Lease',
  from: 'علی',
  message: '',
  language: 'en',
  pages: 1,
  rows: [
    { page: 1, y: 300 },
    { page: 1, y: 200 },
  ],
  fingerprint: '0'.repeat(64),
  people: ['محمد', 'Ravi'],
  places: [],
  signed: [{ name: 'محمد', at: '2026-12-30T18:05:00+05:30' }, null],
}

describe('names written from right to left', () => {
  it.each(['en', 'hi'] as const)('do not turn the date beside them round (%s)', (language) => {
    const value = { language, t: makeTranslator(language), setLanguage: () => undefined }
    const view = createElement(SignView, {
      file: new File([], 'lease.pdf'),
      bytes: new Uint8Array(),
      doc: { numPages: 2 } as PDFDocumentProxy,
      request,
      onSigned: () => undefined,
    })
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(I18nContext.Provider, { value }, view)),
    )
    expect(html).toContain('2026-12-30 18:05')
    // Every name inside a sentence stands between the marks that keep its direction to itself.
    expect(html).toContain('\u2068محمد\u2069')
    expect(html).toContain('\u2068علی\u2069')
  })
})

describe('a calculator on another site', () => {
  it('may copy its result', () => {
    const code = embedCode(
      { embed: EMBEDS[0], language: 'en', theme: 'auto', fit: false },
      'https://a.test',
      '/finance',
    )
    expect(code).toContain('allow="clipboard-write"')
  })
})
