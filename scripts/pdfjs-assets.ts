/**
 * Vite plugin: puts the files pdf.js fetches at run time into the build.
 *
 * Nothing imports them, so without this they are simply absent from dist/ and
 * scanned pages come out blank. In development the runtime reads the same
 * files straight from node_modules, so there is nothing to do there.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'
import { PDF_ASSET_FOLDERS, pdfAssetDir } from '../src/lib/pdfAssets'

/** quickjs runs scripts embedded in a PDF, which BitKit never does. */
const UNUSED = /^quickjs/

export function pdfjsAssets(): Plugin {
  const manifest = createRequire(import.meta.url).resolve('pdfjs-dist/package.json')
  const root = dirname(manifest)
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string }
  return {
    name: 'bitkit-pdfjs-assets',
    apply: 'build',
    generateBundle() {
      for (const folder of Object.values(PDF_ASSET_FOLDERS)) {
        for (const file of readdirSync(join(root, folder))) {
          if (UNUSED.test(file)) continue
          this.emitFile({
            type: 'asset',
            fileName: `${pdfAssetDir(version)}${folder}${file}`,
            source: readFileSync(join(root, folder, file)),
          })
        }
      }
    },
  }
}
