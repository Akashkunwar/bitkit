import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SECURITY_TXT, securityTxt, wellKnown } from '../../scripts/well-known'
import { SOURCE_URL } from '../content/site'

const NOW = new Date('2026-12-30T10:00:00Z')
const field = (text: string, name: string) =>
  text
    .split('\n')
    .filter((line) => line.startsWith(`${name}: `))
    .map((line) => line.slice(name.length + 2))

describe('/.well-known/security.txt', () => {
  const text = securityTxt('https://bitkit.example', NOW, '')

  it('has the fields the format asks for, once each', () => {
    expect(field(text, 'Contact')).toEqual([`${SOURCE_URL}/security/advisories/new`])
    expect(field(text, 'Canonical')).toEqual(['https://bitkit.example/.well-known/security.txt'])
    expect(field(text, 'Policy')).toEqual([`${SOURCE_URL}/blob/main/SECURITY.md`])
    expect(field(text, 'Preferred-Languages')).toEqual(['en, hi'])
    expect(field(text, 'Expires')).toEqual(['2027-12-25T00:00:00Z'])
  })

  it('stops counting less than a year after the build', () => {
    const days = (Date.parse(field(text, 'Expires')[0]) - NOW.getTime()) / 86_400_000
    expect(days).toBeGreaterThan(300)
    expect(days).toBeLessThan(365)
  })

  it('names the owner’s address first once there is one', () => {
    const filled = securityTxt('https://bitkit.example', NOW, 'hello@bitkit.example')
    expect(field(filled, 'Contact')).toEqual(['mailto:hello@bitkit.example', `${SOURCE_URL}/security/advisories/new`])
  })

  it('is written by the build, which the site config asks for', () => {
    const files: { fileName: string; source: string }[] = []
    const plugin = wellKnown('https://bitkit.example')
    const write = plugin.generateBundle as unknown as (this: { emitFile: (file: (typeof files)[0]) => void }) => void
    write.call({ emitFile: (file) => files.push(file) })
    expect(files.map(({ fileName }) => fileName)).toContain(SECURITY_TXT)
    expect(files[0].source).toContain('Contact: ')
    expect(readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf8')).toContain('wellKnown(SITE_URL)')
  })

  it('points at a policy that exists and explains how to report in private', () => {
    expect(existsSync(join(process.cwd(), 'SECURITY.md'))).toBe(true)
    expect(readFileSync(join(process.cwd(), 'SECURITY.md'), 'utf8')).toContain(`${SOURCE_URL}/security/advisories/new`)
  })
})
