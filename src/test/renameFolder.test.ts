import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NameTakenError, listDirectory, writeNewFile } from '../lib/folder'
import {
  applyRename,
  conflictsWithExisting,
  leaveAlone,
  planRename,
  renameInFolder,
  renameSteps,
  type RenamePlan,
} from '../lib/rename'

const saved = vi.hoisted(() => {
  // The tool asks once, as it loads, whether this browser can open a folder.
  Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, writable: true, configurable: true })
  return { blobs: [] as Blob[] }
})
vi.mock('../lib/download', () => ({
  downloadNamed: (blob: Blob, name: string) => {
    saved.blobs.push(blob)
    return Promise.resolve(name)
  },
}))

const fail = (name: string) => Object.assign(new Error(name), { name })

type FakeOptions = {
  /** Like macOS and Windows: "A.txt" and "a.txt" are one file. */
  insensitive?: boolean
  /** Names whose write fails halfway. */
  broken?: Set<string>
  /** Names that cannot be removed. */
  locked?: Set<string>
}

/** A folder in memory that follows the rules of the real thing, including the browser's own bad-name check. */
class FakeFolder {
  readonly kind = 'directory'
  readonly name = 'photos'
  readonly files = new Map<string, string>()
  constructor(
    files: Record<string, string>,
    readonly folders: string[] = [],
    readonly options: FakeOptions = {},
  ) {
    for (const [name, body] of Object.entries(files)) this.files.set(name, body)
  }
  private find(name: string): string | undefined {
    if (this.files.has(name)) return name
    if (!this.options.insensitive) return undefined
    return [...this.files.keys()].find((other) => other.toLowerCase() === name.toLowerCase())
  }
  async getFileHandle(name: string, { create = false } = {}) {
    if (!name || /[/\\:?*]/.test(name) || /[. ]$/.test(name)) throw new TypeError('Name is not allowed.')
    if (this.folders.includes(name)) throw fail('TypeMismatchError')
    if (this.find(name) === undefined) {
      if (!create) throw fail('NotFoundError')
      this.files.set(name, '')
    }
    const key = this.find(name) as string
    return {
      kind: 'file' as const,
      name: key,
      getFile: async () => {
        const body = this.files.get(key)
        if (body === undefined) throw fail('NotFoundError')
        return { size: body.length, body } as unknown as File
      },
      createWritable: async () => {
        let pending = ''
        return {
          write: async (data: { body: string }) => {
            pending = data.body
          },
          close: async () => {
            if (this.options.broken?.has(key)) throw fail('QuotaExceededError')
            this.files.set(key, pending)
          },
        }
      },
    }
  }
  async removeEntry(name: string) {
    const key = this.find(name)
    if (key === undefined) throw fail('NotFoundError')
    if (this.options.locked?.has(key)) throw fail('NoModificationAllowedError')
    this.files.delete(key)
  }
  async *entries(): AsyncGenerator<[string, { kind: string }]> {
    for (const name of [...this.files.keys()]) yield [name, await this.getFileHandle(name)]
    for (const name of this.folders) yield [name, { kind: 'directory' }]
  }
  get handle() {
    return this as unknown as FileSystemDirectoryHandle
  }
  /** Contents to name, to follow a file through its renames. */
  get byBody() {
    return Object.fromEntries([...this.files].map(([name, body]) => [body, name]))
  }
}

const body = (size: number) => ({ size, body: 'x'.repeat(size) }) as unknown as Blob

describe('listing a folder', () => {
  it('reads every name, past 500, in natural order and with subfolders', async () => {
    const files = Object.fromEntries(Array.from({ length: 1234 }, (_, i) => [`img${1234 - i}.jpg`, `${i}`]))
    const found = await listDirectory(new FakeFolder(files, ['raw', 'edits']).handle)
    expect(found.files).toHaveLength(1234)
    expect(found.files.slice(0, 3).map((file) => file.name)).toEqual(['img1.jpg', 'img2.jpg', 'img3.jpg'])
    expect(found.files[1233].name).toBe('img1234.jpg')
    expect(found.folders).toEqual(['edits', 'raw'])
  })
})

describe('writing a file that must not replace another', () => {
  it('refuses a name used by a file, a file in other capitals, or a folder', async () => {
    const folder = new FakeFolder({ 'keep.txt': 'precious' }, ['notes'], { insensitive: true })
    await expect(writeNewFile(folder.handle, 'keep.txt', body(3))).rejects.toBeInstanceOf(NameTakenError)
    await expect(writeNewFile(folder.handle, 'KEEP.TXT', body(3))).rejects.toBeInstanceOf(NameTakenError)
    await expect(writeNewFile(folder.handle, 'notes', body(3))).rejects.toBeInstanceOf(NameTakenError)
    expect([...folder.files]).toEqual([['keep.txt', 'precious']])
  })

  it('leaves no empty file behind when the disk fills up', async () => {
    const folder = new FakeFolder({}, [], { broken: new Set(['new.txt']) })
    await expect(writeNewFile(folder.handle, 'new.txt', body(3))).rejects.toThrow()
    expect(folder.files.size).toBe(0)
  })
})

describe('planning new names', () => {
  it('keeps odd characters in a name and never leaves a dot at the end', () => {
    expect(applyRename('cost$$ $& {n}.txt', '{nn}-{name}.{ext}', 0)).toBe('01-cost$$ $& {n}.txt')
    expect(applyRename('README', '{n}-{name}.{ext}', 0)).toBe('1-README')
    expect(applyRename('Photo.JPG', '{name}_{ext}', 0)).toBe('Photo_JPG')
  })

  it('spots a clash that differs only in capitals or in how an accent is written', () => {
    expect(() => planRename(['a.TXT', 'a.txt'], '{name}.{ext}')).toThrow(/twice/)
    expect(conflictsWithExisting([{ from: 'a.txt', to: 'caf\u00e9.txt' }], ['a.txt', 'CAFE\u0301.txt'])).toBe(
      'café.txt',
    )
    expect(conflictsWithExisting([{ from: 'a.txt', to: 'b.txt' }], ['a.txt', 'c.txt'])).toBeNull()
  })

  it('leaves hidden files alone but lists the leftovers of an old, interrupted rename', () => {
    expect(['.DS_Store', '.env', 'Thumbs.db', 'desktop.ini'].every(leaveAlone)).toBe(true)
    expect(['a.txt', 'README', '.bitkit-rename-1234'].some(leaveAlone)).toBe(false)
  })
})

describe('the order of a rename', () => {
  const finish = (names: string[], steps: { from: string; to: string }[]) => {
    const now = new Map(names.map((name) => [name, name]))
    for (const step of steps) {
      expect(now.has(step.to), `${step.to} must be free`).toBe(false)
      const file = now.get(step.from)
      expect(file, `${step.from} must be there`).toBeDefined()
      now.delete(step.from)
      now.set(step.to, file as string)
    }
    return Object.fromEntries([...now].map(([name, file]) => [file, name]))
  }

  it('moves a long chain from its far end, with no spare names', () => {
    const plan = Array.from({ length: 5000 }, (_, i) => ({ from: `${i + 1}.jpg`, to: `${i + 2}.jpg` }))
    const steps = renameSteps(plan)
    expect(steps).toHaveLength(5000)
    expect(
      finish(
        plan.map((row) => row.from),
        steps,
      )['1.jpg'],
    ).toBe('2.jpg')
  })

  it('swaps and rotates names through one spare name each', () => {
    const plan: RenamePlan[] = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
      { from: '1', to: '2' },
      { from: '2', to: '3' },
      { from: '3', to: '1' },
      { from: 'same', to: 'same' },
    ]
    const steps = renameSteps(plan)
    expect(steps).toHaveLength(7)
    expect(
      finish(
        plan.map((row) => row.from),
        steps,
      ),
    ).toEqual({ a: 'b', b: 'a', 1: '2', 2: '3', 3: '1', same: 'same' })
  })

  it('never picks a spare name that is in use', () => {
    const steps = renameSteps([{ from: 'A.txt', to: 'a.txt' }], ['renaming A.txt'])
    expect(steps.map((step) => step.to)).toEqual(['renaming 2 A.txt', 'a.txt'])
  })
})

describe('renaming inside a folder', () => {
  it('stops before it replaces a file that was never listed', async () => {
    const folder = new FakeFolder({ 'a.txt': 'A', 'b.txt': 'B', '2-b.txt': 'precious' })
    const plan = planRename(['a.txt', 'b.txt'], '{n}-{name}.{ext}')
    const outcome = await renameInFolder(folder.handle, plan)
    expect(outcome.failed).toMatchObject({ from: 'b.txt', to: '2-b.txt' })
    expect(outcome.failed?.error).toBeInstanceOf(NameTakenError)
    expect(folder.byBody).toEqual({ A: '1-a.txt', B: 'b.txt', precious: '2-b.txt' })
  })

  it('swaps names and changes only the capitals on a disk that ignores them', async () => {
    const folder = new FakeFolder({ 'a.txt': 'A', 'b.txt': 'B', 'PHOTO.JPG': 'P' }, [], { insensitive: true })
    const outcome = await renameInFolder(folder.handle, [
      { from: 'a.txt', to: 'b.txt' },
      { from: 'b.txt', to: 'a.txt' },
      { from: 'PHOTO.JPG', to: 'photo.jpg' },
    ])
    expect(outcome).toMatchObject({ failed: null, stopped: false, stranded: [] })
    expect(outcome.renamed).toHaveLength(3)
    expect(folder.byBody).toEqual({ A: 'b.txt', B: 'a.txt', P: 'photo.jpg' })
  })

  it('keeps every file when the browser refuses a name, the disk is full, or a file is locked', async () => {
    const files = { 'a.txt': 'A', 'b.txt': 'B' }
    for (const [to, options] of [
      ['what?.txt', {}],
      ['full.txt', { broken: new Set(['full.txt']) }],
      ['new.txt', { locked: new Set(['b.txt']) }],
    ] as [string, FakeOptions][]) {
      const folder = new FakeFolder(files, [], options)
      const outcome = await renameInFolder(folder.handle, [
        { from: 'a.txt', to: 'one.txt' },
        { from: 'b.txt', to },
      ])
      expect(outcome.failed?.from).toBe('b.txt')
      expect(folder.byBody).toEqual({ A: 'one.txt', B: 'b.txt' })
    }
  })

  it('puts a waiting file back when the other half of a swap fails', async () => {
    const folder = new FakeFolder({ a: 'A', b: 'B' }, [], { locked: new Set(['b']) })
    const outcome = await renameInFolder(folder.handle, [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ])
    expect(outcome).toMatchObject({ renamed: [], stranded: [] })
    expect(folder.byBody).toEqual({ A: 'a', B: 'b' })
  })

  it('can be stopped, and undone from there', async () => {
    const files = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`f${i}`, `body ${i}`]))
    const folder = new FakeFolder(files)
    const before = folder.byBody
    const controller = new AbortController()
    const outcome = await renameInFolder(folder.handle, planRename(Object.keys(files), 'g{n}'), {
      signal: controller.signal,
      onProgress: (done) => done === 4 && controller.abort(),
    })
    expect(outcome.stopped).toBe(true)
    expect(outcome.renamed).toHaveLength(4)
    expect(folder.files.size).toBe(10)
    await renameInFolder(
      folder.handle,
      outcome.renamed.map((row) => ({ from: row.to, to: row.from })),
    )
    expect(folder.byBody).toEqual(before)
  })
})

describe('the Batch rename page', () => {
  let root: Root
  let host: HTMLElement

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    saved.blobs.length = 0
    const { default: RenameTool } = await import('../tools/rename/RenameTool')
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root.render(createElement(MemoryRouter, null, createElement(RenameTool))))
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((node) => node.textContent === name) as HTMLButtonElement
  const settle = async (done: () => boolean) => {
    for (let i = 0; i < 200 && !done(); i += 1) await act(async () => new Promise((next) => setTimeout(next, 5)))
    expect(done()).toBe(true)
  }

  it('keeps both files when two share a name', async () => {
    const input = host.querySelector('input[type=file]') as HTMLInputElement
    const file = (text: string) => ({
      name: 'img.jpg',
      type: 'image/jpeg',
      size: text.length,
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(text).buffer),
    })
    Object.defineProperty(input, 'files', { value: [file('FIRST'), file('SECOND')] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    await act(async () => button('Download renamed ZIP').click())
    await settle(() => saved.blobs.length === 1)

    const reader = new FileReader()
    const read = new Promise((done) => (reader.onload = done))
    reader.readAsArrayBuffer(saved.blobs[0])
    await read
    const { unzip } = await import('../lib/zipRead')
    const files = await unzip(new Uint8Array(reader.result as ArrayBuffer))
    expect(files.map((item) => [item.name, new TextDecoder().decode(item.data)])).toEqual([
      ['1-img.jpg', 'FIRST'],
      ['2-img.jpg', 'SECOND'],
    ])
  })

  it('lists a whole folder, says so, and refuses a name held by a file past the first 500', async () => {
    const files = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`photo${i}.jpg`, `p${i}`]))
    const folder = new FakeFolder({ ...files, 'trip.jpg': 'precious', '.DS_Store': 'x' }, ['trip1.jpg'])
    window.showDirectoryPicker = () => Promise.resolve(folder.handle)
    await act(async () => button('Choose folder').click())
    await settle(() => /901 files to rename/.test(host.textContent ?? ''))
    expect(host.textContent).toContain('Showing the first 200 of 901')

    const pattern = host.querySelector('input:not([type=file])') as HTMLInputElement
    const type = (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(pattern, value)
        pattern.dispatchEvent(new Event('input', { bubbles: true }))
      })
    // "trip1.jpg" is a subfolder.
    await type('trip{n}.{ext}')
    expect(host.querySelector('[role=alert]')?.textContent).toContain('“trip1.jpg” is already in this folder')
    expect(button('Rename in folder').disabled).toBe(true)

    // A file that appears after the list was read is caught just before the rename.
    await type('new{n}.{ext}')
    expect(host.querySelector('[role=alert]')).toBeNull()
    folder.files.set('new777.jpg', 'arrived later')
    await act(async () => button('Rename in folder').click())
    await settle(() => !!host.querySelector('[role=alert]'))
    expect(host.querySelector('[role=alert]')?.textContent).toContain('“new777.jpg” is already in this folder')
    expect(folder.files.size).toBe(903)
    expect(folder.files.get('photo0.jpg')).toBe('p0')

    // The list was read again, so the newcomer is now part of it.
    await type('done{n}.{ext}')
    await act(async () => button('Rename in folder').click())
    await settle(() => /Renamed 902 files/.test(host.textContent ?? ''))
    expect(folder.files.get('done2.jpg')).toBe('p0')
    expect(folder.files.get('.DS_Store')).toBe('x')
    expect([...folder.files.values()].filter((text) => text === 'precious')).toHaveLength(1)

    // When the old names cannot go back yet, the button stays for another try.
    folder.files.delete('done5.jpg')
    await act(async () => button('Put the old names back').click())
    await settle(() => /“done5.jpg” is no longer in the folder/.test(host.textContent ?? ''))
    folder.files.set('done5.jpg', 'p3')
    await act(async () => button('Put the old names back').click())
    await settle(() => /The old names are back/.test(host.textContent ?? ''))
    expect(folder.files.get('photo899.jpg')).toBe('p899')
    expect(folder.files.get('trip.jpg')).toBe('precious')
  })
})
