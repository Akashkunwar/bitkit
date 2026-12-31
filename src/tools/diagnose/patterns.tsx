import { useEffect, useRef } from 'react'
import { GAMMAS, halfLight, shadeEdges, slideX } from '../../lib/screenTest'
import type { Words } from './words'

type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number, ratio: number) => void

/** A canvas with one dot for every dot of the screen, so nothing is scaled or smoothed. */
function PixelCanvas({ draw, label, className }: { draw: Draw; label: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const paint = (width: number, height: number) => {
      canvas.width = Math.max(1, width)
      canvas.height = Math.max(1, height)
      draw(ctx, canvas.width, canvas.height, window.devicePixelRatio || 1)
    }
    const watcher = new ResizeObserver(([entry]) => {
      const exact = entry.devicePixelContentBoxSize?.[0]
      const ratio = window.devicePixelRatio || 1
      const width = Math.round(entry.contentRect.width * ratio)
      const height = Math.round(entry.contentRect.height * ratio)
      // The exact size may differ by a dot of rounding. Further off means it is not counting real dots.
      if (exact && Math.abs(exact.inlineSize - width) < 2) paint(exact.inlineSize, exact.blockSize)
      else paint(width, height)
    })
    try {
      watcher.observe(canvas, { box: 'device-pixel-content-box' })
    } catch {
      watcher.observe(canvas) // Safari cannot report exact dots.
    }
    return () => watcher.disconnect()
  }, [draw])
  return <canvas ref={ref} className={className ?? 'diag-canvas'} role="img" aria-label={label} />
}

const drawShades: Draw = (ctx, width, height) => {
  const edges = shadeEdges(width)
  const bands: ((value: number) => string)[] = [
    (v) => `rgb(${v} ${v} ${v})`,
    (v) => `rgb(${v} 0 0)`,
    (v) => `rgb(0 ${v} 0)`,
    (v) => `rgb(0 0 ${v})`,
  ]
  bands.forEach((colour, band) => {
    const top = Math.round((band / bands.length) * height)
    const bottom = Math.round(((band + 1) / bands.length) * height)
    for (let shade = 0; shade < 256; shade += 1) {
      ctx.fillStyle = colour(shade)
      ctx.fillRect(edges[shade], top, edges[shade + 1] - edges[shade], bottom - top)
    }
  })
}

export function ShadesPattern({ L }: { L: Words }) {
  return (
    <PixelCanvas
      draw={drawShades}
      label={L(
        'Grey, red, green and blue, each running from black to full',
        'स्लेटी, लाल, हरा और नीला, काले से पूरे रंग तक',
      )}
    />
  )
}

const drawGamma: Draw = (ctx, width, height, ratio) => {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, width, height)
  const across = width > height
  const slots = GAMMAS.length
  const text = Math.round(16 * ratio)
  const room = { width: across ? width / slots : width, height: across ? height * 0.7 : (height * 0.72) / slots }
  // Beside the patch on a tall screen, under it on a wide one.
  const size = Math.floor(
    across ? Math.min(room.width * 0.86, room.height - text * 3) : Math.min(room.height * 0.86, room.width - text * 6),
  )
  GAMMAS.forEach((gamma, index) => {
    const left = Math.round(across ? room.width * index + (room.width - size) / 2 : (width - size - text * 4) / 2)
    const top = Math.round(across ? Math.max(text * 5, (room.height - size) / 2) : height * 0.06 + room.height * index)
    // Lines run sideways: a panel can switch between rows cleanly, but not always between dots in a row.
    for (let y = 0; y < size; y += 1) {
      ctx.fillStyle = y % 2 ? '#fff' : '#000'
      ctx.fillRect(left, top + y, size, 1)
    }
    const grey = halfLight(gamma)
    ctx.fillStyle = `rgb(${grey} ${grey} ${grey})`
    const inner = Math.round(size * 0.5)
    ctx.fillRect(left + Math.round((size - inner) / 2), top + Math.round((size - inner) / 2), inner, inner)
    ctx.fillStyle = '#fff'
    ctx.font = `600 ${text}px system-ui, sans-serif`
    ctx.textAlign = across ? 'center' : 'left'
    ctx.textBaseline = across ? 'top' : 'middle'
    if (across) ctx.fillText(gamma.toFixed(1), left + size / 2, top + size + text * 0.6)
    else ctx.fillText(gamma.toFixed(1), left + size + text, top + size / 2)
  })
}

export function GammaPattern({ L }: { L: Words }) {
  return (
    <PixelCanvas
      draw={drawGamma}
      label={L(
        'Five striped squares marked 1.8 to 2.6, each with a grey centre',
        'पाँच धारीदार चौकोर, 1.8 से 2.6 तक, हर एक के बीच में स्लेटी',
      )}
    />
  )
}

const drawLines: Draw = (ctx, width, height) => {
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#000'
  const part = Math.floor(width / 4)
  for (let x = 0; x < part; x += 2) ctx.fillRect(x, 0, 1, height)
  for (let y = 0; y < height; y += 2) ctx.fillRect(part, y, part, 1)
  for (let x = part * 2; x < part * 3; x += 4) ctx.fillRect(x, 0, 2, height)
  // A chequer of single dots, built from one small tile.
  const tile = document.createElement('canvas')
  tile.width = 2
  tile.height = 2
  const tiny = tile.getContext('2d')
  if (!tiny) return
  tiny.fillRect(0, 0, 1, 1)
  tiny.fillRect(1, 1, 1, 1)
  const fill = ctx.createPattern(tile, 'repeat')
  if (!fill) return
  ctx.fillStyle = fill
  ctx.fillRect(part * 3, 0, width - part * 3, height)
}

const TEXT_SIZES = [10, 12, 14, 18, 24]

export function TextPattern({ L }: { L: Words }) {
  return (
    <div className="diag-text">
      <PixelCanvas
        draw={drawLines}
        className="diag-lines"
        label={L('Patches of very fine lines and dots', 'बहुत बारीक रेखाओं और बिंदुओं के टुकड़े')}
      />
      <div className="diag-text-halves">
        {(['light', 'dark'] as const).map((side) => (
          <div key={side} data-side={side}>
            {TEXT_SIZES.map((size) => (
              <p key={size} style={{ fontSize: size }}>
                {size} The quick brown fox jumps, Illi1 O0 <span lang="hi">क्षेत्र में ऋषि और ज्ञानी</span>
              </p>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Thin bars with gaps of 2, 4 and 8 points between them. Smearing closes the narrow gaps first. */
const BARS = [
  { x: 0, width: 10 },
  { x: 12, width: 10 },
  { x: 26, width: 10 },
  { x: 44, width: 10 },
]
const SHAPE = 54

export function MotionPattern({ speed, running, L }: { speed: number; running: boolean; L: Words }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const names = [
    L('Every frame', 'हर फ़्रेम'),
    L('Every 2nd frame', 'हर दूसरा फ़्रेम'),
    L('Every 4th frame', 'हर चौथा फ़्रेम'),
  ]
  const label = names.join('|')

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const lanes = label.split('|')
    const ratio = window.devicePixelRatio || 1
    let frame = 0
    let count = 0
    let begun = 0
    const drawnAt = [0, 0, 0]
    const place = (index: number) => {
      const lane = canvas.height / 6
      return { lane, top: canvas.height * 0.06 + lane * 1.45 * index }
    }
    const paint = () => {
      const { width } = canvas
      lanes.forEach((_, index) => {
        const { top, lane } = place(index)
        ctx.fillStyle = '#8a8a8a'
        ctx.fillRect(0, top, width, lane)
        const x = Math.round(slideX(drawnAt[index], speed * ratio, width, SHAPE * ratio))
        BARS.forEach((bar, at) => {
          ctx.fillStyle = at % 2 ? '#fff' : '#000'
          ctx.fillRect(x + Math.round(bar.x * ratio), top + lane * 0.12, Math.round(bar.width * ratio), lane * 0.76)
        })
      })
    }
    // The names stay put, so they are drawn once and not with every frame.
    const clear = () => {
      ctx.fillStyle = '#1c1c1c'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = '#fff'
      ctx.font = `600 ${Math.round(14 * ratio)}px system-ui, sans-serif`
      ctx.textBaseline = 'top'
      lanes.forEach((name, index) => {
        const { top, lane } = place(index)
        ctx.fillText(name, 14 * ratio, top + lane + 6 * ratio)
      })
    }
    const size = () => {
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio))
      clear()
      // Standing still, the shapes wait where they can be seen.
      if (!running) drawnAt.fill(((canvas.width * 0.5) / (speed * ratio)) * 1000)
      paint()
    }
    size()
    const watcher = new ResizeObserver(size)
    watcher.observe(canvas)
    if (running) {
      const step = (now: number) => {
        begun ||= now
        const elapsed = now - begun
        count += 1
        drawnAt[0] = elapsed
        if (count % 2 === 0) drawnAt[1] = elapsed
        if (count % 4 === 0) drawnAt[2] = elapsed
        paint()
        frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }
    return () => {
      cancelAnimationFrame(frame)
      watcher.disconnect()
    }
  }, [speed, running, label])

  return (
    <canvas
      ref={ref}
      className="diag-canvas"
      role="img"
      aria-label={L('Three rows of bars moving to the right', 'दाईं ओर चलती पट्टियों की तीन कतारें')}
    />
  )
}
