/** Whole folders that are dropped or chosen, with the place of every file inside them. */
import { withType } from './fileType'

const PATHS = new WeakMap<File, string>()

/** Where a file was inside the folder that was given, such as `trip/day 1/a.jpg`. Just its name for a loose file. */
export const pathOf = (file: File): string => PATHS.get(file) || file.webkitRelativePath || file.name

function placed(file: File, path: string): File {
  // The type is filled in here, since that can make a new File, which would not know its place.
  const typed = withType(file)
  PATHS.set(typed, path)
  return typed
}

export const canPickFolder = () =>
  typeof HTMLInputElement !== 'undefined' && 'webkitdirectory' in HTMLInputElement.prototype

/** What a folder input gives. */
export const fromFolderInput = (list: FileList): File[] => [...list].map((file) => placed(file, pathOf(file)))

const entriesOf = (transfer: DataTransfer): FileSystemEntry[] =>
  [...transfer.items].flatMap((item) => (item.kind === 'file' && item.webkitGetAsEntry?.()) || [])

export const hasFolder = (transfer: DataTransfer): boolean => entriesOf(transfer).some((entry) => entry.isDirectory)

const fileOf = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject))

async function inside(entry: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = entry.createReader()
  const all: FileSystemEntry[] = []
  for (;;) {
    // Browsers hand over a hundred at a time, and an empty list at the end.
    const some = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
    if (!some.length) return all
    all.push(...some)
  }
}

/** Every file of a drop, folders opened. Call it at once in the drop event: a moment later the browser has let go of it. */
export async function droppedFiles(transfer: DataTransfer): Promise<File[]> {
  const out: File[] = []
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      out.push(placed(await fileOf(entry as FileSystemFileEntry), entry.fullPath.replace(/^\//, '')))
      return
    }
    for (const next of await inside(entry as FileSystemDirectoryEntry)) await walk(next)
  }
  for (const entry of entriesOf(transfer)) await walk(entry)
  return out
}
