import {
  ADAPTIVE_DP,
  ANDROID_DENSITIES,
  LAUNCHER_DP,
  adaptiveIconXml,
  androidPixels,
  encodePngRgb,
  headLinks,
  hexToRgb,
  iosContentsJson,
  iosFileName,
  iosPixelSizes,
  manifestIcons,
  type AppDetails,
} from '../../lib/appIcons'
import { canvasToBlob } from '../../lib/canvasPaint'
import { buildIco, ICO_SIZES } from '../../lib/favicon'
import type { ZipEntry } from '../../lib/zip'
import { renderIcon, type IconSource, type Variant } from './renderIcon'

type Job = { path: string; size: number; variant: Variant; rgb?: boolean }

const FAVICON_PNGS = [16, 32, 48]

function iosJobs(): Job[] {
  return iosPixelSizes().map((px) => ({
    path: `ios/AppIcon.appiconset/${iosFileName(px)}`,
    size: px,
    variant: 'square',
    rgb: true,
  }))
}

function androidJobs(): Job[] {
  return [
    ...ANDROID_DENSITIES.flatMap((d) => {
      const dir = `android/res/mipmap-${d.id}`
      const legacy = androidPixels(LAUNCHER_DP, d.scale)
      const layer = androidPixels(ADAPTIVE_DP, d.scale)
      return [
        { path: `${dir}/ic_launcher.png`, size: legacy, variant: 'tile' as const },
        { path: `${dir}/ic_launcher_round.png`, size: legacy, variant: 'round' as const },
        { path: `${dir}/ic_launcher_foreground.png`, size: layer, variant: 'foreground' as const },
        { path: `${dir}/ic_launcher_background.png`, size: layer, variant: 'background' as const },
      ]
    }),
    { path: 'android/playstore-icon.png', size: 512, variant: 'square' },
  ]
}

function webJobs(): Job[] {
  return [
    ...FAVICON_PNGS.map((size) => ({ path: `web/icon-${size}.png`, size, variant: 'tile' as const })),
    { path: 'web/apple-touch-icon.png', size: 180, variant: 'square', rgb: true },
    { path: 'web/icon-192.png', size: 192, variant: 'tile' },
    { path: 'web/icon-512.png', size: 512, variant: 'tile' },
    { path: 'web/icon-maskable-512.png', size: 512, variant: 'maskable' },
  ]
}

async function canvasBytes(canvas: HTMLCanvasElement, rgb: boolean, matte: string): Promise<Uint8Array> {
  if (rgb) {
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      return encodePngRgb(data, canvas.width, canvas.height, hexToRgb(matte))
    }
  }
  const blob = await canvasToBlob(canvas, 'image/png')
  return new Uint8Array(await blob.arrayBuffer())
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

export async function drawIco(spec: IconSource): Promise<Uint8Array> {
  const parts = []
  for (const size of ICO_SIZES) {
    const blob = await canvasToBlob(renderIcon(spec, size, 'tile'), 'image/png')
    parts.push({ size, bytes: new Uint8Array(await blob.arrayBuffer()) })
  }
  return buildIco(parts)
}

export type SetOptions = {
  ios: boolean
  android: boolean
  web: boolean
  svg: string | null
  app: AppDetails
}

/** Every file of the icon set. Ends early, with null, when `signal` is stopped. */
export async function buildIconSet(
  spec: IconSource,
  options: SetOptions,
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<ZipEntry[] | null> {
  const { ios, android, web, svg, app } = options
  const { background } = spec
  const matte = background.kind === 'solid' ? background.color : (background.stops[0] ?? '#ffffff')
  const jobs = [...(ios ? iosJobs() : []), ...(android ? androidJobs() : []), ...(web ? webJobs() : [])]
  const entries: ZipEntry[] = []
  const text = (name: string, body: string) => entries.push({ name, data: new TextEncoder().encode(body) })
  for (const [at, job] of jobs.entries()) {
    onProgress(at / jobs.length)
    await tick()
    if (signal.aborted) return null
    entries.push({ name: job.path, data: await canvasBytes(renderIcon(spec, job.size, job.variant), !!job.rgb, matte) })
  }
  if (ios) text('ios/AppIcon.appiconset/Contents.json', iosContentsJson())
  if (android) {
    text('android/res/mipmap-anydpi-v26/ic_launcher.xml', adaptiveIconXml())
    text('android/res/mipmap-anydpi-v26/ic_launcher_round.xml', adaptiveIconXml())
  }
  if (web) {
    entries.push({ name: 'web/favicon.ico', data: await drawIco(spec) })
    if (svg) text('web/favicon.svg', svg)
    text('web/manifest.webmanifest', manifestIcons(app))
    text('web/head.html', `${headLinks(!!svg, app.theme)}\n`)
  }
  return signal.aborted ? null : entries
}
