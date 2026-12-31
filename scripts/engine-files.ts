/**
 * Vite plugin: puts the engines listed in src/lib/engineAssets.ts into the build.
 *
 * It stops the build when a package has moved on from the version in the
 * address, or a file no longer has the size the visitor is told.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { ENGINE_ASSETS, ENGINE_DIR, MEDIAPIPE, TESSERACT } from '../src/lib/engineAssets'

const MODULES = join(dirname(fileURLToPath(import.meta.url)), '../node_modules')

const PACKAGES: [folder: string, name: string][] = [
  [TESSERACT, 'tesseract.js'],
  [TESSERACT, 'tesseract.js-core'],
  [MEDIAPIPE, '@mediapipe/tasks-vision'],
]

export function engineFiles(): Plugin {
  return {
    name: 'bitkit-engine-files',
    apply: 'build',
    generateBundle() {
      for (const [folder, name] of PACKAGES) {
        const { version } = JSON.parse(readFileSync(join(MODULES, name, 'package.json'), 'utf8')) as { version: string }
        if (!folder.endsWith(`-${version}`)) {
          this.error(`${name} is now ${version}, but src/lib/engineAssets.ts still serves it as ${folder}.`)
        }
      }
      for (const { path, source, bytes } of ENGINE_ASSETS) {
        const file = readFileSync(join(MODULES, source))
        if (file.length !== bytes)
          this.error(`${source} is ${file.length} bytes, not ${bytes}. Update engineAssets.ts.`)
        this.emitFile({ type: 'asset', fileName: `${ENGINE_DIR}${path}`, source: file })
      }
    },
  }
}
