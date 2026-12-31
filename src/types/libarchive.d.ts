/** The program inside libarchive.js, without its own worker around it. See src/lib/archiveEngine.ts. */
declare module 'libarchive.js/src/webworker/wasm-gen/libarchive.js' {
  type Kind = 'number' | 'string' | null
  type Module = {
    HEAPU8: Uint8Array
    _malloc: (size: number) => number
    _free: (at: number) => void
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    cwrap: (name: string, result: Kind, args: Kind[]) => (...args: any[]) => any
  }
  const start: (options: {
    locateFile: (name: string) => string
    print: (line: string) => void
    printErr: (line: string) => void
  }) => Promise<Module>
  export default start
}
