/**
 * Waves, peaks and blobs that fill a picture of any size, as SVG paths. The
 * same settings and seed always give the same drawing.
 */
import { mixColors } from './colorMix'
import { mulberry32 } from './paletteExtract'

export type SceneKind = 'waves' | 'peaks' | 'blobs'
export type Spread = 'scattered' | 'corners' | 'middle'

export type Scene = {
  kind: SceneKind
  width: number
  height: number
  /** Layers of a wave or a peak, or the number of blobs. */
  layers: number
  /** Crests across the width, or bumps around a blob. */
  points: number
  /** How uneven it is, 0 to 100. */
  wild: number
  /** How much of the height the layers take, or how large blobs are, 5 to 100. */
  reach: number
  /** Hangs from the top instead of standing on the ground. */
  top: boolean
  spread: Spread
  from: string
  to: string
  /** Null leaves it see-through. */
  background: string | null
  seed: number
}

type Point = [number, number]

const n = (value: number) => String(Math.round(value * 10) / 10)

/** Soft hills through the points: level at every crest and in every dip. */
function softLine(points: readonly Point[]): string {
  return points
    .slice(1)
    .map(([x, y], i) => {
      const [px, py] = points[i]
      const middle = n((px + x) / 2)
      return `C${middle} ${n(py)} ${middle} ${n(y)} ${n(x)} ${n(y)}`
    })
    .join('')
}

/** A closed curve that runs smoothly around the points. */
function softRing(points: readonly Point[]): string {
  const count = points.length
  const middle = (i: number): Point => {
    const [a, b] = [points[i % count], points[(i + 1) % count]]
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  }
  const [sx, sy] = middle(0)
  let path = `M${n(sx)} ${n(sy)}`
  for (let i = 1; i <= count; i += 1) {
    const [cx, cy] = points[i % count]
    const [x, y] = middle(i)
    path += `Q${n(cx)} ${n(cy)} ${n(x)} ${n(y)}`
  }
  return `${path}Z`
}

function layerPaths(scene: Scene, random: () => number): string[] {
  const { width, height, layers, points, kind, top } = scene
  const depth = (height * scene.reach) / 100
  const step = depth / layers
  const swing = (step * (0.25 + (scene.wild / 100) * 1.35)) / (layers === 1 ? 1.6 : 1)
  const steps = kind === 'waves' ? points * 2 : points * 3
  return Array.from({ length: layers }, (_, layer) => {
    // The layer at the back reaches the farthest.
    const middle = height - depth + step * layer + swing / 2
    const flip = random() < 0.5
    const line = Array.from({ length: steps + 1 }, (_, i): Point => {
      const uneven = scene.wild / 100
      const side = (i % 2 === 0) === flip ? -1 : 1
      const sway = side * (1 - uneven * 0.7 * random()) * (swing / 2)
      const shift = i === 0 || i === steps ? 0 : (random() - 0.5) * (width / steps) * uneven * 0.8
      return [(i / steps) * width + shift, Math.max(0, Math.min(height, middle + sway))]
    })
    const y = (value: number) => (top ? height - value : value)
    const placed = line.map(([x, value]): Point => [x, y(value)])
    const run = kind === 'waves' ? softLine(placed) : placed.map(([x, value]) => `L${n(x)} ${n(value)}`).join('')
    return `M0 ${n(y(height))}L${n(placed[0][0])} ${n(placed[0][1])}${run}L${n(width)} ${n(y(height))}Z`
  })
}

function blobPaths(scene: Scene, random: () => number): string[] {
  const { width, height, layers, points, spread } = scene
  const side = Math.min(width, height)
  const base = (side * scene.reach) / 100
  const ring = (cx: number, cy: number, radius: number, bumps: number[]) =>
    softRing(
      bumps.map((bump, i): Point => {
        const angle = (i / bumps.length) * Math.PI * 2
        return [cx + Math.cos(angle) * radius * bump, cy + Math.sin(angle) * radius * bump]
      }),
    )
  const around = Math.max(3, points + 2)
  const bumps = () => Array.from({ length: around }, () => 1 + (random() - 0.5) * (scene.wild / 100) * 1.1)

  if (spread === 'middle' || spread === 'corners') {
    // One shape inside the other, like the lines of a map.
    const shapes = spread === 'middle' ? [[0.5, 0.5]] : random() < 0.5 ? [[0, 0], [1, 1]] : [[1, 0], [0, 1]] // prettier-ignore
    return shapes.flatMap(([px, py]) => {
      const own = bumps()
      return Array.from({ length: layers }, (_, layer) =>
        ring(
          px * width,
          py * height,
          (base * (spread === 'middle' ? 0.6 : 0.9) * (layers - layer)) / layers,
          own.map((bump) => bump + (random() - 0.5) * (scene.wild / 100) * 0.2),
        ),
      )
    })
  }
  const centres: Point[] = []
  // Off the very edge, or the farthest free place would always be a corner.
  const inside = () => 0.08 + random() * 0.84
  return Array.from({ length: layers }, () => {
    // Of several places the one farthest from the others, so that they spread out.
    let best: Point = [inside() * width, inside() * height]
    let room = -1
    for (let i = 0; i < 6; i += 1) {
      const spot: Point = [inside() * width, inside() * height]
      const free = Math.min(Infinity, ...centres.map(([x, y]) => Math.hypot(x - spot[0], y - spot[1])))
      if (free > room) [best, room] = [spot, free]
    }
    centres.push(best)
    return ring(best[0], best[1], base * 0.45 * (0.55 + random() * 0.9), bumps())
  })
}

export function sceneSvg(scene: Scene): string {
  const { width, height, kind } = scene
  const random = mulberry32(scene.seed * 7919 + 17)
  const paths = kind === 'blobs' ? blobPaths(scene, random) : layerPaths(scene, random)
  const colours = scene.layers === 1 ? [scene.from] : mixColors(scene.from, scene.to, scene.layers)
  const box = `width="${width}" height="${height}"`
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${box} viewBox="0 0 ${width} ${height}">`,
    ...(scene.background ? [`<rect ${box} fill="${scene.background}"/>`] : []),
    ...paths.map((path, i) => `<path fill="${colours[i % colours.length]}" d="${path}"/>`),
    '</svg>',
  ].join('\n')
}
