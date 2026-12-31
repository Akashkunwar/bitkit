import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { offlineList, references, toolSources, type BuiltFile } from '../../scripts/offline-files'
import { keepIfReal, pwaOptions, TOOL_CACHE } from '../../scripts/pwa-options'
import { fillPlan } from '../lib/offlineFill'
import { offlineStateOf } from '../lib/offlineTools'
import { tools } from '../registry'

const file = (size: number, needs: string[] = [], more: Partial<BuiltFile> = {}): BuiltFile => ({
  size,
  needs: needs.map((name) => `assets/${name}`),
  later: [],
  sources: [],
  ...more,
})

const built = new Map<string, BuiltFile>(
  Object.entries({
    'index.js': file(800, ['index.css']),
    'index.css': file(70, ['inter-latin.woff2', 'inter-greek.woff2']),
    'inter-latin.woff2': file(48),
    'inter-greek.woff2': file(20),
    'FeedbackDialog.js': file(5, ['index.js'], { page: 'src/app/FeedbackDialog.tsx' }),
    'toolStyles.js': file(1, ['toolStyles.css'], { sources: ['src/toolStyles.ts'] }),
    'toolStyles.css': file(160),
    'PdfTool.js': file(20, ['index.js', 'shared.js'], {
      later: ['assets/pdf.js'],
      sources: ['src/tools/pdf/PdfTool.tsx'],
    }),
    'shared.js': file(3),
    'pdf.js': file(500, ['pdf.worker.mjs', 'noto-sans-tamil.woff']),
    'pdf.worker.mjs': file(1300),
    'noto-sans-tamil.woff': file(40),
    'DiagramTool.js': file(10, ['mermaidFrame.js'], { sources: ['src/tools/diagram/DiagramTool.tsx'] }),
    'mermaidFrame.js': file(900, [], { later: ['assets/flowDiagram.js'] }),
    'flowDiagram.js': file(60, ['shared.js']),
    'CutoutTool.js': file(10, ['ort-wasm.wasm'], { sources: ['src/tools/cutout/CutoutTool.tsx'] }),
    'ort-wasm.wasm': file(14_000_000),
    'unused.js': file(9),
  }).map(([name, entry]) => [`assets/${name}`, entry]),
)

const list = offlineList(
  built,
  ['assets/index.js'],
  {
    pdf: 'src/tools/pdf/PdfTool.tsx',
    diagram: 'src/tools/diagram/DiagramTool.tsx',
    cutout: 'src/tools/cutout/CutoutTool.tsx',
  },
  [['app-shell.html', 5]],
)
const names = (places: number[]) => places.map((at) => list.files[at][0].replace('assets/', '')).sort()

describe('what a build needs offline', () => {
  it('stores only the frame of the app on a first visit', () => {
    expect(names(list.shell)).toEqual([
      'FeedbackDialog.js',
      'app-shell.html',
      'index.css',
      'index.js',
      'inter-latin.woff2',
    ])
  })

  it('follows a tool to everything it loads, also later, and leaves out rare extras', () => {
    expect(names(list.tools.pdf)).toEqual([
      'PdfTool.js',
      'pdf.js',
      'pdf.worker.mjs',
      'shared.js',
      'toolStyles.css',
      'toolStyles.js',
    ])
    expect(names(list.extras)).toEqual(['noto-sans-tamil.woff'])
  })

  it('sets large engines apart, with their own parts', () => {
    expect(names(list.tools.diagram)).toEqual(['DiagramTool.js', 'toolStyles.css', 'toolStyles.js'])
    expect(names(list.engines.diagram)).toEqual(['flowDiagram.js', 'mermaidFrame.js', 'shared.js'])
    expect(names(list.engines.cutout)).toEqual(['ort-wasm.wasm'])
    expect(list.engines.pdf).toBeUndefined()
  })

  it('stops the build when a tool has no page in it, or the styles all tools share are missing', () => {
    expect(() => offlineList(built, [], { ghost: 'src/tools/ghost/GhostTool.tsx' })).toThrow(/ghost/)
    const bare = new Map([...built].filter(([name]) => !name.includes('toolStyles')))
    expect(() => offlineList(bare, [], { pdf: 'src/tools/pdf/PdfTool.tsx' })).toThrow(/toolStyles/)
  })

  it('finds a part that is only styles, which the build leaves without a script', () => {
    const known = new Map([['c.css', 'assets/c.css']])
    const code =
      'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/b.js","assets/c.css"])))=>i;' +
      'P(()=>Promise.resolve({}),__vite__mapDeps([1]))'
    expect(references('assets/me.js', code, known)).toEqual({ needs: [], later: ['assets/c.css'] })
  })

  it('reads the names of other files from the code', () => {
    const known = new Map(['a.js', 'b.js', 'c.css', 'w.js'].map((name) => [name, `assets/${name}`]))
    const code =
      'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/b.js","assets/c.css"])))=>i;' +
      'import{x}from"./a.js";const l=()=>import("./b.js");new Worker(new URL("/assets/w.js",import.meta.url))'
    expect(references('assets/me.js', code, known)).toEqual({
      needs: ['assets/a.js', 'assets/w.js'],
      later: ['assets/b.js'],
    })
  })

  it('finds the page of every tool in the catalogue', () => {
    const found = toolSources(resolve(__dirname, '../..'))
    expect(tools.filter((tool) => !found[tool.id]).map((tool) => tool.id)).toEqual([])
  })
})

describe('which tools are ready', () => {
  const have = (...stored: string[]) => new Set(stored.map((name) => (name.includes(':') ? name : `assets/${name}`)))
  const styles = ['toolStyles.js', 'toolStyles.css']
  const pdf = [...styles, 'PdfTool.js', 'pdf.js', 'pdf.worker.mjs', 'shared.js']

  it('counts a tool only when all of it is there', () => {
    expect([...offlineStateOf(list, have(...pdf)).ready]).toEqual(['pdf'])
    expect(offlineStateOf(list, have(...pdf.slice(1))).ready.size).toBe(0)
    expect(offlineStateOf(list, new Set()).ready.size).toBe(0)
  })

  it('does not call a tool ready without its engine', () => {
    const page = [...styles, 'DiagramTool.js']
    expect(offlineStateOf(list, have(...page)).ready.has('diagram')).toBe(false)
    const all = have(...page, 'mermaidFrame.js', 'flowDiagram.js', 'shared.js')
    expect(offlineStateOf(list, all).ready.has('diagram')).toBe(true)
  })

  it('takes either engine of a tool that has two', () => {
    const page = [...styles, 'CutoutTool.js']
    const state = offlineStateOf(list, have(...page))
    expect(state.ready.has('cutout')).toBe(false)
    expect(state.askFirst.has('cutout')).toBe(true)
    const object = have(...page, 'ort-wasm.wasm', 'https://models.example/u2netp.onnx')
    expect(offlineStateOf(list, object).ready.has('cutout')).toBe(true)
    const person = have(
      ...[...page, 'engines/mediapipe-1.0.1/vision.js', 'engines/mediapipe-1.0.1/vision.wasm'],
      'https://models.example/selfie_segmenter.tflite',
    )
    expect(offlineStateOf(list, person).ready.has('cutout')).toBe(true)
  })

  it('counts what is still to come, once for each file', () => {
    expect(offlineStateOf(list, have(...pdf)).missing).toBe(10 + 10)
  })
})

describe('what is stored without being asked', () => {
  const visit = { online: true, returning: true, installed: false }
  it.each([
    ['nothing with data saving on', { ...visit, connection: { saveData: true } }, 'nothing'],
    ['nothing while offline', { ...visit, online: false }, 'nothing'],
    ['only the open tool on a first visit', { ...visit, returning: false }, 'open'],
    ['only the open tool on mobile data', { ...visit, installed: true, connection: { type: 'cellular' } }, 'open'],
    ['only the open tool on a slow line', { ...visit, connection: { effectiveType: '3g' } }, 'open'],
    ['likely tools for somebody who came back', { ...visit, connection: { effectiveType: '4g' } }, 'likely'],
    ['every tool for the installed app', { ...visit, installed: true }, 'all'],
  ])('%s', (_, given, plan) => expect(fillPlan(given)).toBe(plan))
})

describe('the service worker keeps only real files', () => {
  const answer = (type: string, status = 200) =>
    keepIfReal({ response: new Response(status === 200 ? 'x' : null, { status, headers: { 'content-type': type } }) })

  it('refuses a page that arrives in place of a script', async () => {
    expect(await answer('text/html; charset=utf-8')).toBeNull()
    expect(await answer('text/javascript', 404)).toBeNull()
    expect(await answer('text/javascript')).not.toBeNull()
  })

  it('checks every file under /assets that way', () => {
    const rule = pwaOptions.workbox?.runtimeCaching?.find((entry) => entry.options?.cacheName === TOOL_CACHE)
    expect(rule?.options?.plugins?.[0]).toMatchObject({ cacheWillUpdate: keepIfReal })
  })
})
