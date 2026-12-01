/**
 * Image sizes for social platforms, with the guides that matter for each:
 * story UI bars, the avatar that covers a header, the timestamp on a video
 * thumbnail, the strip of a channel banner each screen shows. Guides are an
 * overlay in the editors only; they are never exported.
 *
 * Shared by the Social image maker and the Social resizer.
 */

export type Guide = {
  kind: 'rect' | 'circle'
  /** Text drawn beside the guide in the preview. */
  label: string
  x: number
  y: number
  w: number
  h: number
  /** 'safe' keeps content inside; 'covered' marks what the platform hides. */
  role: 'safe' | 'covered'
}

export type SocialSize = {
  id: string
  platform: string
  label: string
  width: number
  height: number
  guides: Guide[]
}

const safe = (label: string, x: number, y: number, w: number, h: number): Guide => ({
  kind: 'rect',
  label,
  x,
  y,
  w,
  h,
  role: 'safe',
})

export const SOCIAL_SIZES: SocialSize[] = [
  { id: 'ig-post', platform: 'Instagram', label: 'Post', width: 1080, height: 1080, guides: [] },
  { id: 'ig-portrait', platform: 'Instagram', label: 'Portrait post', width: 1080, height: 1350, guides: [] },
  {
    id: 'story',
    platform: 'Instagram',
    label: 'Story / Reel',
    width: 1080,
    height: 1920,
    guides: [
      { kind: 'rect', label: 'Profile and close buttons', x: 0, y: 0, w: 1080, h: 250, role: 'covered' },
      { kind: 'rect', label: 'Reply bar and caption', x: 0, y: 1580, w: 1080, h: 340, role: 'covered' },
      safe('Safe area', 60, 250, 960, 1330),
    ],
  },
  { id: 'x-post', platform: 'X', label: 'Post image', width: 1600, height: 900, guides: [] },
  {
    id: 'x-header',
    platform: 'X',
    label: 'Header',
    width: 1500,
    height: 500,
    guides: [
      { kind: 'circle', label: 'Profile photo', x: 40, y: 330, w: 240, h: 240, role: 'covered' },
      safe('Visible on most screens', 0, 60, 1500, 380),
    ],
  },
  { id: 'li-post', platform: 'LinkedIn', label: 'Post image', width: 1200, height: 627, guides: [] },
  {
    id: 'li-banner',
    platform: 'LinkedIn',
    label: 'Profile banner',
    width: 1584,
    height: 396,
    guides: [{ kind: 'circle', label: 'Profile photo', x: 48, y: 200, w: 300, h: 300, role: 'covered' }],
  },
  {
    id: 'yt-thumb',
    platform: 'YouTube',
    label: 'Thumbnail',
    width: 1280,
    height: 720,
    guides: [{ kind: 'rect', label: 'Video length', x: 1110, y: 640, w: 150, h: 64, role: 'covered' }],
  },
  {
    id: 'yt-banner',
    platform: 'YouTube',
    label: 'Channel banner',
    width: 2560,
    height: 1440,
    guides: [
      safe('Desktop', 0, 508, 2560, 423),
      safe('Tablet', 352, 508, 1855, 423),
      safe('Mobile and safe area', 507, 508, 1546, 423),
    ],
  },
  {
    id: 'fb-cover',
    platform: 'Facebook',
    label: 'Page cover',
    width: 1640,
    height: 624,
    guides: [safe('Mobile crop', 265, 0, 1110, 624)],
  },
  { id: 'og', platform: 'Web', label: 'Link preview (OG)', width: 1200, height: 630, guides: [] },
  { id: 'pinterest', platform: 'Pinterest', label: 'Pin', width: 1000, height: 1500, guides: [] },
]

export function sizeById(id: string): SocialSize {
  return SOCIAL_SIZES.find((s) => s.id === id) ?? SOCIAL_SIZES[0]
}

export function sizeLabel(size: SocialSize): string {
  return `${size.platform} ${size.label.toLowerCase()} · ${size.width}×${size.height}`
}

/** A file-name slug such as `instagram-post-1080x1080`. */
export function sizeSlug(size: SocialSize): string {
  const words = `${size.platform} ${size.label}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${words}-${size.width}x${size.height}`
}

export type Crop = { sx: number; sy: number; sw: number; sh: number }

/**
 * The part of a `sw`×`sh` source that fills an `ow`×`oh` output in cover mode,
 * centred on the focal point (`fx`, `fy` from 0 to 1) as far as the edges
 * allow. `zoom` above 1 takes a tighter crop.
 */
export function coverCrop(sw: number, sh: number, ow: number, oh: number, fx = 0.5, fy = 0.5, zoom = 1): Crop {
  const target = ow / oh
  let cw = sw
  let ch = sw / target
  if (ch > sh) {
    ch = sh
    cw = sh * target
  }
  const z = Math.max(1, zoom)
  cw /= z
  ch /= z
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  const sx = clamp(fx * sw - cw / 2, 0, sw - cw)
  const sy = clamp(fy * sh - ch / 2, 0, sh - ch)
  return { sx, sy, sw: cw, sh: ch }
}

/** Centred contain rectangle for a source inside an output, with an inset margin. */
export function containRect(
  sw: number,
  sh: number,
  ow: number,
  oh: number,
  margin = 0,
): { x: number; y: number; w: number; h: number } {
  const bw = Math.max(1, ow - margin * 2)
  const bh = Math.max(1, oh - margin * 2)
  const scale = Math.min(bw / sw, bh / sh)
  const w = sw * scale
  const h = sh * scale
  return { x: (ow - w) / 2, y: (oh - h) / 2, w, h }
}
