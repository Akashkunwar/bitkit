/** What the command line tool needs from the computer. The tests hand in their own. */
export type Io = {
  readFile: (path: string) => Promise<Uint8Array>
  readStdin: () => Promise<Uint8Array>
  /** Rejects with code EEXIST when the file is there and `replace` is false. */
  writeFile: (path: string, bytes: Uint8Array, replace: boolean) => Promise<void>
  stdout: (bytes: Uint8Array) => void | Promise<void>
  stderr: (text: string) => void
  /** Whether a person is typing input, or looking at output, instead of a pipe or a file. */
  stdinIsScreen: boolean
  stdoutIsScreen: boolean
  language: 'en' | 'hi'
}

export type Say = (en: string, hi: string) => string

/** A mistake in what was typed. Ends with code 2; every other failure ends with 1. */
export class UsageError extends Error {}
