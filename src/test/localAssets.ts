import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { vi } from 'vitest'

/**
 * Lets code under test fetch files the app bundles with `?url`. In a unit test
 * their address is a path inside the project. The PDF fonts do not need it. Call it in
 * `beforeAll`, and `vi.unstubAllGlobals()` when done.
 */
export function serveBundledFiles(): void {
  vi.stubGlobal('fetch', async (input: string) => {
    const file = input.startsWith('/@fs/') ? input.slice(4) : path.join(process.cwd(), input)
    return new Response(new Uint8Array(await readFile(file)))
  })
}
