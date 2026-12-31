import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { coverGrid, coverPixels, coverRect, drawMark, MarkupPainter, type Mark } from '../lib/markup'
import { applyMask, keptShare, objectInput, objectMask, scoreAlpha, type Mask } from '../lib/cutoutMask'
import { segmentPhoto, type CutoutStep } from '../lib/cutout'
import { grantEngineConsent, hasEngineConsent } from '../lib/cdnConsent'
import { UndoContext, useUndoState } from '../lib/undo'
import type { CutoutRequest } from '../workers/cutoutWorker'

/** Digits as 5 by 7 dots, enough to stand in for a line of text. */
const DIGITS: Record<string, string> = {
  '0': '01110100011001110101110011000101110',
  '1': '00100011000010000100001000010001110',
  '4': '00010001100101010010111110001000010',
  '5': '11111100001111000001000011000101110',
  '7': '11111000010001000100010000100001000',
  '8': '01110100011000101110100011000101110',
  '9': '01110100011000101111000010001001100',
}

/** Black digits on white, `dot` pixels to a dot, with one dot of space all round. */
function textStrip(text: string, dot: number, clear = false) {
  const w = (text.length * 6 + 1) * dot
  const h = 9 * dot
  const data = new Uint8ClampedArray(w * h * 4).fill(clear ? 0 : 255)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const col = Math.floor(x / dot) - 1
      const row = Math.floor(y / dot) - 1
      const inside = col >= 0 && row >= 0 && row < 7 && col % 6 < 5
      if (!inside || DIGITS[text[Math.floor(col / 6)]]?.[row * 5 + (col % 6)] !== '1') continue
      data.set([0, 0, 0, 255], (y * w + x) * 4)
    }
  }
  return { data, w, h }
}

/** The biggest jump in one channel over the width of a letter's stroke. Reading needs jumps; a wash has none. */
function sharpest(data: Uint8ClampedArray, w: number, h: number, dot: number, channel = 0): number {
  let most = 0
  for (let y = 0; y < h; y += 1) {
    for (let x = dot; x < w; x += 1) {
      const jump = Math.abs(data[(y * w + x) * 4 + channel] - data[(y * w + x - dot) * 4 + channel])
      if (jump > most) most = jump
    }
  }
  return most
}

describe('hiding part of a picture', () => {
  // Text height in pixels and the size of the screenshot it sits in, including the audit's 26px on 1280 by 800.
  const cases = [
    { dot: 2, width: 400, height: 300 },
    { dot: 4, width: 1280, height: 800 },
    { dot: 7, width: 2880, height: 1800 },
    { dot: 9, width: 1280, height: 800 },
    { dot: 24, width: 1280, height: 800 },
  ]

  it.each(cases)('leaves nothing readable when one line of text is blurred: $dot in $width', (item) => {
    const { data, w, h } = textStrip('9820455173', item.dot)
    expect(sharpest(data, w, h, item.dot)).toBe(255)
    const { cols, rows } = coverGrid(w, h, item.width, item.height)
    coverPixels(data, w, h, cols, rows, 'blur')
    expect(sharpest(data, w, h, item.dot)).toBeLessThan(45)
  })

  it.each(cases)('makes every cell at least half as tall as the line it hides: $dot in $width', (item) => {
    const { w, h } = textStrip('9820455173', item.dot)
    const { cols, rows } = coverGrid(w, h, item.width, item.height)
    expect(rows).toBeLessThanOrEqual(2)
    expect(w / cols).toBeGreaterThan(item.dot * 4)
  })

  it('cuts the shorter side in two at most, so one big digit is not left as a few telling squares', () => {
    for (const [w, h] of [
      [190, 230],
      [300, 300],
      [900, 640],
    ]) {
      const { cols, rows } = coverGrid(w, h, 1000, 800)
      expect(Math.min(cols, rows)).toBeLessThanOrEqual(2)
    }
  })

  it.each(['blur', 'pixel'] as const)('keeps only the average of each cell for %s', (style) => {
    const w = 120
    const h = 40
    const { cols, rows } = coverGrid(w, h, 1280, 800)
    const one = new Uint8ClampedArray(w * h * 4).fill(255)
    const two = new Uint8ClampedArray(w * h * 4).fill(255)
    // The same amount of ink in the first cell, in two different shapes.
    for (let i = 0; i < 10; i += 1) {
      one.set([0, 0, 0, 255], (3 * w + i) * 4)
      two.set([0, 0, 0, 255], ((3 + i) * w + 2) * 4)
    }
    expect(one).not.toEqual(two)
    coverPixels(one, w, h, cols, rows, style)
    coverPixels(two, w, h, cols, rows, style)
    expect(one).toEqual(two)
  })

  it('hides text that is only visible through its transparency', () => {
    const { data, w, h } = textStrip('4471', 6, true)
    expect(sharpest(data, w, h, 6, 3)).toBe(255)
    const { cols, rows } = coverGrid(w, h, 800, 300)
    coverPixels(data, w, h, cols, rows, 'blur')
    expect(sharpest(data, w, h, 6, 3)).toBeLessThan(45)
  })

  it('covers whole pixels and stops at the edge of the picture', () => {
    expect(coverRect({ x: 10.6, y: 4.2, w: 5, h: 5 }, 100, 50)).toEqual({ x: 10, y: 4, w: 6, h: 6 })
    expect(coverRect({ x: -20, y: 40, w: 400, h: 400 }, 100, 50)).toEqual({ x: 0, y: 40, w: 100, h: 10 })
    expect(coverRect({ x: 200, y: 0, w: 10, h: 10 }, 100, 50)).toBeNull()
  })

  it('blurs a large part of a photo without a long wait', () => {
    const w = 2000
    const h = 1500
    const data = new Uint8ClampedArray(w * h * 4).fill(120)
    const { cols, rows } = coverGrid(w, h, 4000, 3000)
    const start = performance.now()
    coverPixels(data, w, h, cols, rows, 'blur')
    // The old loop grew with the blur radius as well and needed minutes for this.
    expect(performance.now() - start).toBeLessThan(3000)
    expect(Array.from(data.slice(0, 4))).toEqual([120, 120, 120, 120])
  })
})

type Call = { name: string; args: unknown[]; fill: unknown; alpha: unknown }

/** A canvas that records what was asked of it. jsdom has none of its own. */
function fakeSurface(width: number, height: number) {
  const calls: Call[] = []
  const state: Record<string, unknown> = { fillStyle: '', globalAlpha: 1 }
  const canvas = { width, height } as HTMLCanvasElement
  const ctx = new Proxy(state, {
    get: (target, key: string) => {
      if (key in target) return target[key]
      return (...args: unknown[]) => {
        calls.push({ name: key, args, fill: target.fillStyle, alpha: target.globalAlpha })
        if (key !== 'getImageData') return undefined
        const [, , w, h] = args as number[]
        return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }
      }
    },
  }) as unknown as CanvasRenderingContext2D
  const count = (name: string) => calls.filter((call) => call.name === name).length
  return { canvas, ctx, calls, count }
}

const blur = (id: string): Mark => ({ id, kind: 'blur', x: 0, y: 0, w: 4000, h: 3000 })
const arrow = (id: string): Mark => ({ id, kind: 'arrow', x: 5, y: 5, w: 90, h: 40, color: '#e23d2b' })

describe('drawing marks', () => {
  it('redacts with solid, fully opaque black', () => {
    const { ctx, calls } = fakeSurface(100, 50)
    drawMark(ctx, { id: 'a', kind: 'redact', x: 10.5, y: 5.5, w: 20, h: 10 }, 100, 50)
    expect(calls.filter((call) => call.name === 'fillRect')).toEqual([
      { name: 'fillRect', args: [10, 5, 21, 11], fill: '#000000', alpha: 1 },
    ])
  })

  function painter() {
    const made: ReturnType<typeof fakeSurface>[] = []
    const made4000 = new MarkupPainter({} as CanvasImageSource, 4000, 3000, (w, h) => {
      made.push(fakeSurface(w, h))
      return made[made.length - 1]
    })
    return { painter: made4000, layer: made[0], draft: made[1], screen: fakeSurface(4000, 3000) }
  }

  it('does not work out a finished blur again while another mark is dragged', () => {
    const { painter: marks, layer, draft, screen } = painter()
    marks.commit([blur('one')])
    expect(layer.count('getImageData')).toBe(1)
    for (let i = 0; i < 20; i += 1) marks.paint(screen.ctx, arrow('draft'))
    expect(layer.count('getImageData') + draft.count('getImageData') + screen.count('getImageData')).toBe(1)
  })

  it('adds a new mark without redrawing the ones before it, and starts again after an undo', () => {
    const { painter: marks, layer } = painter()
    const first = blur('one')
    const second = arrow('two')
    marks.commit([first])
    marks.commit([first, second])
    expect(layer.count('getImageData')).toBe(1)
    expect(layer.count('drawImage')).toBe(1)
    marks.commit([])
    expect(layer.count('drawImage')).toBe(2)
    expect(layer.count('getImageData')).toBe(1)
  })

  it('works out a dragged blur on a small copy, and never on the picture that gets saved', () => {
    const { painter: marks, layer, draft, screen } = painter()
    marks.commit([])
    const before = layer.calls.length
    marks.paint(screen.ctx, blur('draft'))
    expect(layer.calls.length).toBe(before)
    const [, , w, h] = draft.calls.find((call) => call.name === 'getImageData')!.args as number[]
    expect(w * h).toBeLessThanOrEqual(480 * 480)
    expect(marks.canvas).toBe(layer.canvas)
  })
})

vi.mock('../lib/image/compress', () => ({ decodeImage: async () => ({ width: 200, height: 100 }) }))
vi.mock('../lib/download', () => ({ triggerDownload: vi.fn() }))

/** Stands in for the app shell, whose undo slot answers Ctrl+Z. */
function WithUndo({ children }: { children?: ReactNode }) {
  return createElement(UndoContext.Provider, { value: useUndoState() }, children)
}

describe('the markup page', () => {
  let root: Root
  let host: HTMLDivElement

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => fakeSurface(200, 100).ctx as unknown as null,
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['png'])))
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
    } as DOMRect)
    HTMLCanvasElement.prototype.setPointerCapture = () => undefined
    const { default: MarkupTool } = await import('../tools/markup/MarkupTool')
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root.render(
        createElement(
          WithUndo,
          null,
          createElement(MemoryRouter, { initialEntries: ['/markup'] }, createElement(MarkupTool)),
        ),
      ),
    )
    await open()
  })

  const open = async () => {
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'shot.png', { type: 'image/png' })] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  }
  const press = async (name: string) => {
    const button = [...host.querySelectorAll('button')].find((item) => item.textContent?.includes(name))!
    await act(async () => button.click())
  }
  const undoKey = () =>
    act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true })))
  const label = () => host.querySelector('canvas')?.getAttribute('aria-label')

  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const drag = async (endY = 40, button = 0) => {
    const canvas = host.querySelector('canvas')!
    for (const [type, x, y] of [
      ['pointerdown', 10, 10],
      ['pointermove', 60, 30],
      ['pointerup', 80, endY],
    ] as const) {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button })
      Object.defineProperty(event, 'pointerId', { value: 1 })
      await act(async () => canvas.dispatchEvent(event))
    }
  }

  it('offers Redact first and starts with it', () => {
    const first = host.querySelector('[role=radio]')!
    expect(first.textContent).toBe('Redact')
    expect(first.getAttribute('aria-checked')).toBe('true')
  })

  it('stops offering the last download to other tools once a mark is added', async () => {
    await drag()
    const save = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Download PNG'))!
    await act(async () => save.click())
    expect(host.querySelector('.send-to')).not.toBeNull()
    await drag()
    expect(host.querySelector('.send-to')).toBeNull()
  })

  it('never puts cleared marks onto the next picture', async () => {
    const drawn = vi.spyOn(MarkupPainter.prototype, 'commit')
    const picture = () => drawn.mock.contexts[drawn.mock.contexts.length - 1]
    await drag()
    const first = picture()
    await press('Clear all')
    await press('Use a different image')
    await open()
    expect(label()).toBe('Your picture with 0 marks')
    expect(picture()).not.toBe(first)
    await undoKey()
    expect(label()).toBe('Your picture with 1 mark')
    expect(picture()).toBe(first)
  })

  it('does not trade new marks for an older picture when Ctrl+Z is pressed', async () => {
    await drag()
    await press('Use a different image')
    await open()
    await drag()
    await drag()
    await undoKey()
    expect(label()).toBe('Your picture with 2 marks')
  })

  it('ignores a right click and a swipe too flat to cover anything', async () => {
    await drag(40, 2)
    await drag(11)
    expect(label()).toBe('Your picture with 0 marks')
    await drag()
    expect(label()).toBe('Your picture with 1 mark')
  })
})

describe('background cutout', () => {
  it('feeds the object model the way U2-Net was trained', () => {
    const input = objectInput(new Uint8ClampedArray([200, 100, 0, 255, 0, 0, 0, 0]))
    expect(input.length).toBe(6)
    expect(input[0]).toBeCloseTo((1 - 0.485) / 0.229, 4)
    expect(input[2]).toBeCloseTo((0.5 - 0.456) / 0.224, 4)
    expect(input[5]).toBeCloseTo(-0.406 / 0.225, 4)
  })

  it('says so when nothing stands out, instead of stretching noise into a shape', () => {
    expect(objectMask(Float32Array.of(0.01, 0.02, 0.05, 0.03), 2)).toBeNull()
    expect(objectMask(new Float32Array(4), 2)).toBeNull()
    expect(objectMask(new Float32Array(4).fill(NaN), 2)).toBeNull()
    const mask = objectMask(Float32Array.of(0.1, 0.9, 0.5, 0.1), 2)!
    expect(Array.from(mask.data).map((score) => Number(score.toFixed(3)))).toEqual([0, 1, 0.5, 0])
  })

  it('leaves no ghost of the background behind', () => {
    expect(scoreAlpha(0.35, 0.5)).toBe(0)
    expect(scoreAlpha(0.65, 0.5)).toBe(1)
    expect(scoreAlpha(0.5, 0.5)).toBeCloseTo(0.5)
  })

  it('keeps the subject whole, clears the rest and respects transparency already there', () => {
    const mask: Mask = { data: Float32Array.of(0, 1), width: 2, height: 1 }
    const pixels = () => new Uint8ClampedArray(8 * 4).fill(255)
    const kept = pixels()
    kept[7 * 4 + 3] = 100
    applyMask(kept, 8, 1, mask, 0.5, false)
    expect([0, 1, 6, 7].map((x) => kept[x * 4 + 3])).toEqual([0, 0, 255, 100])
    const flipped = pixels()
    applyMask(flipped, 8, 1, mask, 0.5, true)
    expect([0, 1, 6, 7].map((x) => flipped[x * 4 + 3])).toEqual([255, 255, 0, 0])
    expect(keptShare(mask, 0.5, false)).toBe(0.5)
  })

  it('downloads the model once when a second photo is started before the first is done', async () => {
    const asked: CutoutRequest[] = []
    class FakeWorker {
      onmessage?: (event: { data: unknown }) => void
      terminate() {}
      postMessage(request: CutoutRequest) {
        asked.push(request)
        const scores = request.input && Float32Array.from({ length: 320 * 320 }, (_, i) => (i % 2 ? 0.9 : 0.1))
        queueMicrotask(() => this.onmessage?.({ data: { id: request.id, scores } }))
      }
    }
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('crypto', {})
    const fetched = vi.fn(async () => new Response(new Uint8Array(4_574_861)))
    vi.stubGlobal('fetch', fetched)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => fakeSurface(320, 320).ctx as unknown as null,
    )
    const steps: CutoutStep['step'][] = []
    const [first, second] = await Promise.all([
      segmentPhoto(new Blob(['a']), 'object'),
      segmentPhoto(new Blob(['b']), 'object', ({ step }) => steps.push(step)),
    ])
    expect(first.mask.width).toBe(320)
    expect(second.mask.width).toBe(320)
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(asked.filter((request) => request.model)).toHaveLength(1)
    // The newest photo is the one on screen, so it is the one that hears about the download.
    expect(new Set(steps)).toEqual(new Set(['model', 'engine', 'finding']))
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('asks before the object model even when other engines were already allowed', () => {
    localStorage.clear()
    grantEngineConsent()
    expect(hasEngineConsent()).toBe(true)
    expect(hasEngineConsent('cutout-object')).toBe(false)
    grantEngineConsent('cutout-object')
    expect(hasEngineConsent('cutout-object')).toBe(true)
    localStorage.clear()
  })
})
