export type Loaded = {
  file: File
  bytes: Uint8Array
  pages: number
  first: { width: number; height: number } | null
  sizes: { width: number; height: number }[]
}

/** `told` is what happened, for the line above the result. */
export type Work = (main: Loaded, base: string) => Promise<{ bytes: Uint8Array; name: string; told?: string }>

export type PanelProps = {
  main: Loaded | null
  busy: boolean
  /** Does the work, shows what went wrong, and offers the new file. */
  make: (work: Work) => Promise<void>
}

export const SHEETS = [
  ['a4', 'A4'],
  ['letter', 'Letter'],
  ['a3', 'A3'],
  ['legal', 'Legal'],
] as const
