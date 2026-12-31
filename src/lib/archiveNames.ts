/** Names inside archives: which are safe to write, and which nobody asked for. */
import { nameKey } from './folder'

/** Windows keeps these for itself, with any ending. */
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i

/**
 * The folders and the name of an entry, made safe to write on any system. An
 * archive can hold names such as `../../notes.txt` or `C:\Windows\a.dll` that
 * try to land somewhere else.
 */
export function safePath(name: string): string[] {
  const parts = name
    .replace(/^[a-z]:(?=[\\/])/i, '')
    .split(/[\\/]/)
    // eslint-disable-next-line no-control-regex
    .map((part) => part.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/[. ]+$/, ''))
    .filter(Boolean)
    .map((part) => (RESERVED.test(part) ? `_${part}` : part))
  return parts.length ? parts : ['file']
}

/** Files that systems add for themselves: thumbnails, folder views, and the twins that hold Finder details. */
export function isSystemFile(path: string): boolean {
  const parts = path.split(/[\\/]/)
  const name = parts[parts.length - 1]
  return parts.includes('__MACOSX') || /^(?:\.DS_Store|Thumbs\.db|ehthumbs\.db|desktop\.ini|\._.*)$/i.test(name)
}

/** Which kind of preview suits a file, by its name. */
export type PreviewKind = 'image' | 'text' | 'pdf' | 'audio' | 'video'

const KINDS: [PreviewKind, RegExp][] = [
  ['image', /\.(?:png|jpe?g|jfif|gif|webp|avif|bmp|svg|ico)$/i],
  ['pdf', /\.pdf$/i],
  ['audio', /\.(?:mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i],
  ['video', /\.(?:mp4|m4v|mov|webm|ogv)$/i],
  [
    'text',
    /(?:\.(?:txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|scss|less|[cm]?[jt]sx?|vue|svelte|py|rb|php|java|kt|swift|c|h|cc|cpp|hpp|cs|go|rs|sh|bash|zsh|bat|cmd|ps1|sql|ya?ml|toml|ini|cfg|conf|env|properties|log|srt|vtt|tex|bib|rst|diff|patch|gradle|lock|mtl|obj|svg)|(?:^|\/)(?:readme|licen[cs]e|copying|changelog|makefile|dockerfile|authors|notice|\.gitignore|\.editorconfig|\.env))$/i,
  ],
]

export const previewKind = (name: string): PreviewKind | null => KINDS.find(([, test]) => test.test(name))?.[0] ?? null

/** Shown from the start: enough to know what it is, and quick on a phone. */
export const TEXT_SHOWN = 200_000

/** The text of a file, or null when its bytes are not text. */
export function readText(bytes: Uint8Array): string | null {
  const [a, b] = bytes
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) {
    return new TextDecoder(a === 0xff ? 'utf-16le' : 'utf-16be').decode(bytes)
  }
  // Text never holds a zero.
  if (bytes.subarray(0, 8000).includes(0)) return null
  const strict = new TextDecoder('utf-8', { fatal: true })
  try {
    // The last letter may be cut in half where the preview ends.
    return strict.decode(bytes, { stream: true })
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Orders entries the way a file window does: folder by folder, with 2 before 10. */
export function byPath<T extends { name: string }>(entries: T[]): T[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  return [...entries].sort(
    (a, b) => collator.compare(folderOf(a.name), folderOf(b.name)) || collator.compare(a.name, b.name),
  )
}

export const folderOf = (name: string) => name.slice(0, name.lastIndexOf('/') + 1)
export const fileOf = (name: string) => name.slice(name.lastIndexOf('/') + 1)

/** The name of an archive without its ending, for the folder its files go into. */
export const archiveBase = (name: string) =>
  name.replace(/\.(?:tar\.(?:gz|bz2|xz|z)|tgz|tbz2?|txz|zip|rar|7z|tar|gz|iso|cab|jar|cbz|cbr|cb7)$/i, '') || 'files'

export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)
