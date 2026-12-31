import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fileKind, handoffFiles, SEND_TARGETS } from '../lib/handoff'
import { orderTargets } from '../lib/sendOrder'
import { tools } from '../registry'

const file = (name: string, type = '') => new File(['x'], name, { type })

/** Where each tool lives, as the catalogue files say. */
function sources(): Map<string, string> {
  const found = new Map<string, string>()
  const dir = join(process.cwd(), 'src/catalog')
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.ts')) continue
    const text = readFileSync(join(dir, name), 'utf8')
    for (const part of text.split(/\n {2}\{\n/).slice(1)) {
      const id = /^\s*id: '([^']+)'/m.exec(part)?.[1]
      const path = /import\('\.\.\/([^']+)'\)/.exec(part)?.[1]
      if (id && path) found.set(id, join(process.cwd(), 'src', `${path}.tsx`))
    }
  }
  return found
}

describe('Send to', () => {
  it('offers only tools that load what they are sent', () => {
    const where = sources()
    const deaf = SEND_TARGETS.filter(({ id }) => {
      const path = where.get(id)
      if (!path) return true
      const text = readFileSync(path, 'utf8')
      // Some tools take it in a part beside the main file.
      const beside = [...text.matchAll(/from '\.\/([\w]+)'/g)].map((match) => match[1])
      const parts = readdirSync(dirname(path)).filter((name) => beside.includes(name.replace(/\.tsx?$/, '')))
      return ![text, ...parts.map((name) => readFileSync(join(dirname(path), name), 'utf8'))].some((body) =>
        /\b(?:useHandoff|useArrival)\(/.test(body),
      )
    })
    expect(deaf.map((tool) => tool.id)).toEqual([])
  })

  it('has somewhere to send sound, video, office files and archives', () => {
    const able = (kind: string) => tools.filter((tool) => tool.accepts?.some((one) => one === kind)).map((t) => t.id)
    expect(able('audio')).toEqual(expect.arrayContaining(['audio', 'audioconvert', 'audiojoin', 'media', 'archive']))
    expect(able('video')).toEqual(expect.arrayContaining(['media', 'videoframes', 'videotransform', 'archive']))
    expect(able('sheet')).toEqual(expect.arrayContaining(['table', 'office', 'profile', 'archive']))
    expect(able('document')).toEqual(expect.arrayContaining(['office', 'doc-image', 'archive']))
    expect(able('slides')).toEqual(expect.arrayContaining(['office', 'archive']))
    expect(able('zip')).toEqual(['archive'])
  })

  it('knows a file by its name when it has no type', () => {
    expect(fileKind(file('talk.m4a'))).toBe('audio')
    expect(fileKind(file('clip.mov'))).toBe('video')
    expect(fileKind(file('book.xlsx'))).toBe('sheet')
    expect(fileKind(file('letter.docx'))).toBe('document')
    expect(fileKind(file('deck.pptx'))).toBe('slides')
    expect(fileKind(file('all.zip'))).toBe('zip')
    expect(fileKind(file('table.csv'))).toBe('text')
  })

  it('goes by the type first, since a sound recording can be called .webm', () => {
    expect(fileKind(file('recording.webm', 'audio/webm'))).toBe('audio')
  })

  it('puts the usual next step first', () => {
    const first = (kind: 'audio' | 'video' | 'sheet' | 'zip') =>
      orderTargets(
        SEND_TARGETS.filter((tool) => tool.accepts.includes(kind)),
        { kinds: [kind], files: 1 },
      )[0]?.id
    expect(first('audio')).toBe('audio')
    expect(first('video')).toBe('media')
    expect(first('sheet')).toBe('table')
    expect(first('zip')).toBe('archive')
  })

  it('hands text to tools that only open files', () => {
    const [made] = handoffFiles({ text: 'hello' })
    expect(made.name).toBe('text.txt')
    expect(made.size).toBe(5)
    expect(handoffFiles({ text: '  ' })).toEqual([])
    const picture = file('a.png', 'image/png')
    expect(handoffFiles({ files: [picture], text: 'hello' })).toEqual([picture])
  })
})
