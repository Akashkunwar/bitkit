import { describe, expect, it, vi } from 'vitest'
import { applyShare, findSecrets, packShare, shareLinkFor, unpackShare } from '../lib/shareLink'

describe('a link that carries what is in a tool', () => {
  it('brings back text in any language, line breaks and settings', async () => {
    const values = { text: 'नमस्ते 👋\n<b>&"quotes"</b>', indent: '4', on: true, n: 0.1, rows: ['a', ''] }
    expect(await unpackShare(await packShare(values))).toEqual(values)
  })

  it('puts it after the # and drops what was there', async () => {
    const link = await shareLinkFor({ a: 'x' }, 'https://example.com/json?mode=tree#old')
    expect(link).toMatch(/^https:\/\/example\.com\/json\?mode=tree#share=[zp][\w-]+$/)
  })

  it('squeezes long text', async () => {
    expect((await packShare({ text: 'the same words again '.repeat(500) })).length).toBeLessThan(400)
  })

  it('returns nothing for a link that was cut, changed or made up', async () => {
    const packed = await packShare({ text: 'the same words again '.repeat(50) })
    expect(await unpackShare(packed.slice(0, -12))).toBeNull()
    expect(await unpackShare('')).toBeNull()
    expect(await unpackShare('z%%%')).toBeNull()
    expect(await unpackShare(`p${btoa('[1,2]')}`)).toBeNull()
  })

  it('refuses a small link that unpacks to something huge', async () => {
    expect(await unpackShare(await packShare({ text: 'a'.repeat(4_000_000) }))).toBeNull()
  })

  it('takes only values the tool knows', () => {
    const set = { text: vi.fn(), indent: vi.fn(), size: vi.fn(), box: vi.fn(), list: vi.fn() }
    const used = applyShare(
      { text: 5, indent: 'huge', size: 12, box: { w: 1, h: 'x', extra: 1 }, list: [1], unknown: 1 },
      {
        text: ['', set.text],
        indent: ['2', set.indent, ['2', '4']],
        size: [1, set.size, (n) => (n as number) < 20],
        box: [{ w: 1, h: 2 }, set.box],
        list: [['a'], set.list],
      },
    )
    expect(used).toBe(true)
    expect(set.size).toHaveBeenCalledWith(12)
    for (const name of ['text', 'indent', 'box', 'list'] as const) expect(set[name]).not.toHaveBeenCalled()
  })

  it('keeps only the known parts of an object', () => {
    const set = vi.fn()
    applyShare({ box: { w: 3, h: 4, extra: 1 } }, { box: [{ w: 1, h: 2 }, set] })
    expect(set).toHaveBeenCalledWith({ w: 3, h: 4 })
  })
})

describe('warning about secrets', () => {
  it.each([
    ['-----BEGIN RSA PRIVATE KEY-----', 'key'],
    ['AKIAIOSFODNN7EXAMPLE', 'key'],
    ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abc', 'token'],
    ['Authorization: Bearer abcdefghijklmnop1234', 'token'],
    ['{"password": "hunter22"}', 'password'],
    ['postgres://admin:letmein@db.example.com/x', 'password'],
    ['4111 1111 1111 1111', 'card'],
    ['write to asha@example.com', 'email'],
  ])('%s', (text, kind) => {
    expect(findSecrets(text)).toContain(kind)
  })

  it('stays quiet about ordinary text', () => {
    expect(findSecrets('0 9 * * 1-5 $.store.book[0] https://example.com/a?b=c 1234567890123')).toEqual([])
  })
})
