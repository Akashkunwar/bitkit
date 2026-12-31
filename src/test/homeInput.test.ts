import { afterEach, describe, expect, it, vi } from 'vitest'
import { payloadFor, TEXT_ONLY, toolsForFiles } from '../lib/fileRoutes'
import { clearHomeInput, peekHomeInput, stageHomeInput, subscribeHomeInput } from '../lib/homeStage'
import { PASTE_KINDS } from '../lib/pasteKind'
import { getTool } from '../registry'

const file = (name: string, type = '') => new File(['x'], name, { type })
const ids = (...files: File[]) => toolsForFiles(files).map((tool) => tool.id)

describe('tools offered for a file dropped on Home', () => {
  it('offers the newer sound and video tools for MP4 and MP3', () => {
    expect(ids(file('clip.mp4', 'video/mp4'))).toEqual(
      expect.arrayContaining(['media', 'videotransform', 'videoframes', 'audio']),
    )
    expect(ids(file('song.mp3', 'audio/mpeg'))).toEqual(
      expect.arrayContaining(['audio', 'audioconvert', 'audiojoin', 'spectrum']),
    )
    expect(ids(file('a.mp3'), file('b.mp3'))[0]).toBe('audiojoin')
  })

  it('offers the font preview for fonts, with or without a type', () => {
    for (const name of ['Inter.ttf', 'Inter.OTF', 'Inter.woff', 'Inter.woff2'])
      expect(ids(file(name))[0]).toBe('fontview')
    expect(ids(file('Inter', 'font/woff2'))[0]).toBe('fontview')
  })

  it('offers the newer PDF tools', () => {
    expect(ids(file('form.pdf', 'application/pdf'))).toEqual(
      expect.arrayContaining(['pdflock', 'pdfview', 'pdfinspect', 'compare', 'pdfpages', 'pages']),
    )
  })

  it('opens a CSV in Data table, then the other CSV tools', () => {
    const csv = ['table', 'chart', 'csvkit', 'profile', 'sheetsplit', 'sqlgen']
    // Windows calls a CSV an Excel file, and some systems give it no type.
    for (const type of ['text/csv', 'application/vnd.ms-excel', '']) {
      const offered = ids(file('people.csv', type))
      expect(offered.slice(0, csv.length)).toEqual(csv)
      expect(offered).not.toContain('text')
    }
    expect(ids(file('people.tsv')).slice(0, 2)).toEqual(['table', 'chart'])
  })

  it('goes by the name where it says more than the type', () => {
    expect(ids(file('query.sql', 'text/plain'))[0]).toBe('text')
    expect(ids(file('page.har'))[0]).toBe('har')
    expect(ids(file('flow.mmd'))[0]).toBe('diagram')
    expect(ids(file('film.srt'))[0]).toBe('captions')
    expect(ids(file('a.txt'), file('b.txt'))[0]).toBe('diff')
  })
})

describe('every tool that is offered can take what it is given', () => {
  const sources = import.meta.glob('../tools/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<
    string,
    string
  >
  const catalog = Object.values(
    import.meta.glob('../catalog/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
  ).join('\n')

  /** The code of the tool's handoff, from every file in its folder. */
  const arrivals = (id: string) => {
    const from = catalog.indexOf(`id: '${id}',`)
    const folder = /import\('\.\.\/tools\/([^/]+)\//.exec(catalog.slice(from))?.[1]
    return Object.entries(sources)
      .filter(([path]) => path.startsWith(`../tools/${folder}/`))
      .flatMap(([, source]) => source.split('useHandoff((').slice(1))
      .map((rest) => rest.slice(0, 700))
      .join('\n')
  }
  // `handoffFiles` gives the files, or the text as a file, so it takes both.
  const takesFiles = (id: string) => /\.files\b|handoffFiles\(/.test(arrivals(id))
  const takesText = (id: string) => /\.text\b|handoffText\(|handoffFiles\(/.test(arrivals(id))

  const samples = (
    'a.png a.svg a.pdf a.docx a.pptx a.xlsx a.csv a.md a.json a.yaml a.txt a.srt a.sql a.mmd a.har a.html a.zip ' +
    'a.mp4 a.mp3 a.ttf a.xyz'
  ).split(' ')

  it.each(samples)('for %s', (name) => {
    const offered = new Set([...ids(file(name)), ...ids(file(name), file(`b${name}`))])
    for (const id of offered) {
      expect(TEXT_ONLY.has(id) ? takesText(id) : takesFiles(id), `${id} is offered for ${name} but ignores it`).toBe(
        true,
      )
    }
  })

  it.each(Object.entries(PASTE_KINDS))('for a pasted %s', (kind, { tools, file: asFile }) => {
    for (const id of tools) {
      expect(getTool(id), `${id} is not a tool`).toBeTruthy()
      const reads = takesText(id) || (!!asFile && takesFiles(id))
      expect(reads, `${id} is offered for a pasted ${kind} but ignores it`).toBe(true)
    }
  })
})

describe('payloadFor', () => {
  it('reads the text of a file only for tools that take nothing else', async () => {
    // jsdom's File has no arrayBuffer().
    const list = Object.assign(file('list.txt', 'text/plain'), {
      arrayBuffer: async () => new TextEncoder().encode('one\ntwo').buffer,
    })
    expect((await payloadFor(getTool('lists')!, [list])).text).toBe('one\ntwo')
    const photo = file('a.png', 'image/png')
    expect(await payloadFor(getTool('compress')!, [photo])).toEqual({ files: [photo] })
  })

  it('passes a pasted token on as text, and a pasted table both ways', async () => {
    expect(await payloadFor(getTool('encode')!, [], 'abc')).toEqual({ text: 'abc' })
    const csv = file('pasted.csv', 'text/csv')
    expect(await payloadFor(getTool('table')!, [csv], 'a,b')).toEqual({ files: [csv], text: 'a,b' })
  })

  it('names the type of a video that came without one', async () => {
    const { files } = await payloadFor(getTool('media')!, [file('holiday.MOV')])
    expect(files?.[0].type).toBe('video/quicktime')
    expect(files?.[0].name).toBe('holiday.MOV')
  })
})

describe('what Home is holding', () => {
  afterEach(clearHomeInput)

  it('keeps a pasted table as a file for the next tool, but not a login token', () => {
    expect(stageHomeInput([], 'name,age\nAsha,31\nRavi,28').map((one) => one.name)).toEqual(['pasted.csv'])
    expect(peekHomeInput()?.pasted?.kind).toBe('table')
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl'
    expect(stageHomeInput([], token)).toEqual([])
    expect(peekHomeInput()?.pasted?.kind).toBe('jwt')
  })

  it('leaves what is there alone when an empty paste arrives, and tells the page when it changes', () => {
    const heard = vi.fn()
    const stop = subscribeHomeInput(heard)
    stageHomeInput([file('a.png', 'image/png')])
    stageHomeInput([], '   ')
    expect(peekHomeInput()?.files).toHaveLength(1)
    clearHomeInput()
    expect(heard).toHaveBeenCalledTimes(2)
    stop()
  })
})
