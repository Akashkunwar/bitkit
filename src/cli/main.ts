import { readFile, writeFile } from 'node:fs/promises'
import type { Io } from './io'
import { run } from './run'

declare const __CLI_VERSION__: string

const { env, stderr, stdin, stdout } = process

const io: Io = {
  readFile: async (path) => new Uint8Array(await readFile(path)),
  readStdin: async () => {
    const parts: Buffer[] = []
    for await (const part of stdin) parts.push(part as Buffer)
    return new Uint8Array(Buffer.concat(parts))
  },
  writeFile: (path, bytes, replace) => writeFile(path, bytes, { flag: replace ? 'w' : 'wx' }),
  stdout: (bytes) => new Promise((done, failed) => stdout.write(bytes, (error) => (error ? failed(error) : done()))),
  stderr: (text) => void stderr.write(`${text}\n`),
  stdinIsScreen: Boolean(stdin.isTTY),
  stdoutIsScreen: Boolean(stdout.isTTY),
  language: /^hi/i.test(env.LC_ALL || env.LC_MESSAGES || env.LANG || '') ? 'hi' : 'en',
}

// `bitkit ... | head` closes the pipe early, which is not a failure.
stdout.on('error', (error: NodeJS.ErrnoException) => process.exit(error.code === 'EPIPE' ? 0 : 1))

// Not awaited here: in the one-file package the parts loaded later stand below this line, and would never be reached.
void run(process.argv.slice(2), io, __CLI_VERSION__).then((code) => {
  process.exitCode = code
})
