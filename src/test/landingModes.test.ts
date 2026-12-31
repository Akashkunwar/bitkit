import { describe, expect, it } from 'vitest'
import { explainChmod, httpStatus, jsonToTypes } from '../lib/codes'
import { gstBill, readAmount, rupees } from '../lib/gst'
import { exact } from '../lib/exact'
import { parseUrlParts, TextLabError } from '../lib/textlab'

/** What people paste into the pages for one job, such as /chmod-calculator. */
describe('chmod', () => {
  it('shows the setuid, setgid and sticky bits, and reads them back', () => {
    for (const [octal, symbolic] of [
      ['4755', 'rwsr-xr-x'],
      ['2644', 'rw-r-Sr--'],
      ['1777', 'rwxrwxrwt'],
      ['7000', '--S--S--T'],
    ]) {
      expect(explainChmod(octal)).toEqual({ octal, symbolic })
      expect(explainChmod(symbolic)).toEqual({ octal, symbolic })
    }
  })

  it('reads letters as ls -l prints them', () => {
    expect(explainChmod('-rw-r--r--@').octal).toBe('0644')
    expect(explainChmod('drwxr-xr-x').symbolic).toBe('rwxr-xr-x')
    expect(explainChmod('0o600').octal).toBe('0600')
  })

  it('refuses the rest in both languages', () => {
    for (const wrong of ['888', '77', '75512', 'rwtr-xr-x', 'rwxr-xr-s', 'rwx'])
      expect(() => explainChmod(wrong), wrong).toThrow(TextLabError)
  })
})

describe('HTTP status', () => {
  it('knows the codes that are not seen every day', () => {
    expect(httpStatus('206')).toBe('206 Partial Content')
    expect(httpStatus('303')).toBe('303 See Other')
    expect(httpStatus('418')).toBe("418 I'm a teapot")
    expect(httpStatus('451')).toBe('451 Unavailable For Legal Reasons')
  })

  it('finds the code inside a pasted line', () => {
    expect(httpStatus('HTTP/1.1 404 Not Found')).toBe('404 Not Found')
    expect(httpStatus('५०३')).toBe('503 Service Unavailable')
  })

  it('says which of the two is wrong: no code, or an unknown one', () => {
    expect(() => httpStatus('4040')).toThrow('three digits')
    expect(() => httpStatus('200.5')).toThrow('three digits')
    expect(() => httpStatus('520')).toThrow('520 is not a standard code')
  })
})

describe('parts of a web address', () => {
  it('does not take a sentence for a host', () => {
    expect(() => parseUrlParts('not a url')).toThrow(TextLabError)
  })

  it('names the user and password in front of the host', () => {
    expect(parseUrlParts('https://asha:pw@example.com:8443/')).toMatchObject({
      username: 'asha',
      password: 'pw',
      host: 'example.com:8443',
    })
  })
})

it('gives an empty object a type that TypeScript checks', () => {
  expect(jsonToTypes('{"a":{},"b":[{}]}')).toBe(
    'export type Root = {\n  a: Record<string, unknown>\n  b: Record<string, unknown>[]\n}',
  )
})

it('reads an amount that ends in /-', () => {
  const bill = gstBill(readAmount('Rs. 1,500/-')!, exact(18), { inside: false, sameState: true })
  expect(rupees(bill.total)).toBe('₹1,770.00')
  expect(readAmount('5/2')).toBeNull()
})
