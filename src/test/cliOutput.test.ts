import { describe, expect, it } from 'vitest'
import type { Io } from '../cli/io'
import { run } from '../cli/run'

const bytes = (text: string) => new TextEncoder().encode(text)

async function bitkit(args: string[], stdin: string, writeFile: Io['writeFile'] = () => Promise.reject(new Error())) {
  let out = ''
  const err: string[] = []
  const code = await run(args, {
    readFile: () => Promise.reject(new Error()),
    readStdin: () => Promise.resolve(bytes(stdin)),
    writeFile,
    stdout: (data) => void (out += new TextDecoder().decode(data)),
    stderr: (text) => void err.push(text),
    stdinIsScreen: false,
    stdoutIsScreen: false,
    language: 'en',
  })
  return { code, out, err: err.join('\n') }
}

describe('where the command line tool writes', () => {
  it('takes -o - as the screen, not as a file called -', async () => {
    expect(await bitkit(['json', 'minify', '-o', '-'], '[1, 2]')).toEqual({ code: 0, out: '[1,2]\n', err: '' })
  })

  it('says that the folder is missing, not the new file', async () => {
    const missing = () => Promise.reject(Object.assign(new Error(), { code: 'ENOENT', path: 'no/x.json' }))
    const { code, err } = await bitkit(['json', 'minify', '-o', 'no/x.json'], '1', missing)
    expect(code).toBe(1)
    expect(err).toBe('The folder for no/x.json does not exist. Make it first.')
  })
})

describe('data the command line tool cannot carry whole', () => {
  it('turns an empty list into an empty file', async () => {
    expect(await bitkit(['csv', 'from-json'], '[]')).toEqual({ code: 0, out: '', err: '' })
  })

  it('warns when a name with a dot looks like a path', async () => {
    const mixed = await bitkit(['json', 'flatten'], '{"a.b": 1, "a": {"b": 2}}')
    expect(mixed.err).toContain('“a.b”')
    expect((await bitkit(['json', 'flatten'], '{"a": {"b": 2.5}}')).err).toBe('')
  })
})
