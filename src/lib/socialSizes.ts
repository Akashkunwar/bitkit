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
  hi?: string
  x: number
  y: number
  w: number
  h: number
  /**
   * 'safe' keeps content inside; 'covered' marks what the platform hides;
   * 'crop' is a smaller cut shown in some places, which does not move the text.
   */
  role: 'safe' | 'covered' | 'crop'
}

export type SocialSize = {
  id: string
  platform: string
  label: string
  hi: string
  width: number
  height: number
  guides: Guide[]
}

const rect =
  (role: Guide['role']) =>
  (label: string, hi: string, x: number, y: number, w: number, h: number): Guide => ({
    kind: 'rect',
    label,
    hi,
    x,
    y,
    w,
    h,
    role,
  })
const safe = rect('safe')
const covered = rect('covered')
const crop = rect('crop')
const photo = (x: number, y: number, side: number): Guide => ({
  ...covered('Profile photo', 'प्रोफ़ाइल फ़ोटो', x, y, side, side),
  kind: 'circle',
})
/** The profile grid on Instagram shows the middle of every post in a 3:4 frame. */
const grid = (x: number, y: number, w: number, h: number) =>
  crop('Shown in the profile grid', 'प्रोफ़ाइल ग्रिड में दिखता हिस्सा', x, y, w, h)

type Row = [id: string, label: string, hi: string, width: number, height: number, guides?: Guide[]]
const of = (platform: string, rows: Row[]): SocialSize[] =>
  rows.map(([id, label, hi, width, height, guides = []]) => ({ id, platform, label, hi, width, height, guides }))

export const SOCIAL_SIZES: SocialSize[] = [
  ...of('Instagram', [
    ['ig-post', 'Post', 'पोस्ट', 1080, 1080, [grid(135, 0, 810, 1080)]],
    ['ig-portrait', 'Portrait post', 'खड़ी पोस्ट', 1080, 1350, [grid(34, 0, 1012, 1350)]],
    [
      'ig-tall',
      'Tall post (3:4)',
      'लंबी पोस्ट (3:4)',
      1080,
      1440,
      [
        grid(0, 0, 1080, 1440),
        crop('Middle square, for places that cut it', 'बीच का चौकोर, जहाँ तस्वीर कटती है', 0, 180, 1080, 1080),
      ],
    ],
    [
      'story',
      'Story / Reel',
      'स्टोरी / रील',
      1080,
      1920,
      [
        covered('Profile and close buttons', 'प्रोफ़ाइल और बंद करने के बटन', 0, 0, 1080, 250),
        covered('Reply bar and caption', 'जवाब की पट्टी और कैप्शन', 0, 1580, 1080, 340),
        safe('Safe area', 'सुरक्षित जगह', 60, 250, 960, 1330),
      ],
    ],
    [
      'ig-reel-cover',
      'Reel cover',
      'रील का कवर',
      1080,
      1920,
      [
        grid(0, 240, 1080, 1440),
        safe('Clear of the buttons and in the grid', 'बटन से बचा और ग्रिड में दिखता', 60, 260, 960, 1320),
      ],
    ],
  ]),
  ...of('WhatsApp', [
    [
      'wa-status',
      'Status',
      'स्टेटस',
      1080,
      1920,
      [
        covered('Name and time', 'नाम और समय', 0, 0, 1080, 220),
        covered('Reply box', 'जवाब का बॉक्स', 0, 1680, 1080, 240),
        safe('Safe area', 'सुरक्षित जगह', 60, 220, 960, 1460),
      ],
    ],
    [
      'wa-photo',
      'Profile photo',
      'प्रोफ़ाइल फ़ोटो',
      640,
      640,
      [
        { ...crop('Shown as a circle', 'गोल दिखता है', 0, 0, 640, 640), kind: 'circle' },
        safe('Inside the circle', 'गोले के भीतर', 94, 94, 452, 452),
      ],
    ],
  ]),
  ...of('TikTok', [
    [
      'tiktok',
      'Video or cover',
      'वीडियो या कवर',
      1080,
      1920,
      [
        covered('Tabs and search', 'टैब और खोज', 0, 0, 1080, 160),
        covered('Buttons', 'बटन', 940, 760, 140, 780),
        covered('Name, caption and music', 'नाम, कैप्शन और संगीत', 0, 1540, 1080, 380),
        safe('Safe area', 'सुरक्षित जगह', 60, 160, 880, 1380),
      ],
    ],
  ]),
  ...of('Threads', [['threads', 'Post', 'पोस्ट', 1080, 1350]]),
  ...of('X', [
    ['x-post', 'Post image', 'पोस्ट की तस्वीर', 1600, 900],
    [
      'x-header',
      'Header',
      'हेडर',
      1500,
      500,
      [photo(40, 330, 240), safe('Visible on most screens', 'ज़्यादातर स्क्रीन पर दिखता', 0, 60, 1500, 380)],
    ],
  ]),
  ...of('YouTube', [
    ['yt-thumb', 'Thumbnail', 'थंबनेल', 1280, 720, [covered('Video length', 'वीडियो की लंबाई', 1110, 640, 150, 64)]],
    [
      'yt-banner',
      'Channel banner',
      'चैनल बैनर',
      2560,
      1440,
      [
        safe('Desktop', 'कंप्यूटर', 0, 508, 2560, 423),
        safe('Tablet', 'टैबलेट', 352, 508, 1855, 423),
        safe('Mobile and safe area', 'मोबाइल और सुरक्षित जगह', 507, 508, 1546, 423),
      ],
    ],
  ]),
  ...of('Facebook', [
    ['fb-post', 'Post', 'पोस्ट', 1080, 1350],
    ['fb-cover', 'Page cover', 'पेज कवर', 1640, 624, [safe('Mobile crop', 'मोबाइल पर दिखता', 265, 0, 1110, 624)]],
    ['fb-event', 'Event cover', 'इवेंट कवर', 1920, 1005],
  ]),
  ...of('LinkedIn', [
    ['li-post', 'Post image', 'पोस्ट की तस्वीर', 1200, 627],
    ['li-portrait', 'Portrait post', 'खड़ी पोस्ट', 1080, 1350],
    ['li-banner', 'Profile banner', 'प्रोफ़ाइल बैनर', 1584, 396, [photo(48, 200, 300)]],
  ]),
  ...of('Pinterest', [['pinterest', 'Pin', 'पिन', 1000, 1500]]),
  ...of('Discord', [
    [
      'dc-banner',
      'Server banner',
      'सर्वर बैनर',
      960,
      540,
      [covered('Server name', 'सर्वर का नाम', 0, 0, 960, 110), safe('Safe area', 'सुरक्षित जगह', 40, 110, 880, 390)],
    ],
    ['dc-profile', 'Profile banner', 'प्रोफ़ाइल बैनर', 600, 240, [photo(28, 160, 160)]],
    ['dc-event', 'Event cover', 'इवेंट कवर', 800, 320],
  ]),
  ...of('Twitch', [
    ['tw-banner', 'Profile banner', 'प्रोफ़ाइल बैनर', 1200, 480],
    ['tw-offline', 'Offline screen', 'ऑफ़लाइन स्क्रीन', 1920, 1080],
    ['tw-panel', 'Panel', 'पैनल', 320, 160],
  ]),
  ...of('Web', [['og', 'Link preview (OG)', 'लिंक की झलक (OG)', 1200, 630]]),
]

export const SOCIAL_PLATFORMS = [...new Set(SOCIAL_SIZES.map((size) => size.platform))]

/** The name of a size without its platform, in the visitor's language. */
export const sizeWord = (size: SocialSize, language: string): string => (language === 'hi' ? size.hi : size.label)

export const CUSTOM_SIZE = 'custom'
export const SMALLEST_SIDE = 64
export const LARGEST_SIDE = 8192

/** A size the visitor typed. */
export function customSize(width: number, height: number): SocialSize {
  const side = (value: number) => Math.round(Math.min(LARGEST_SIDE, Math.max(SMALLEST_SIDE, value || SMALLEST_SIDE)))
  const [w, h] = [side(width), side(height)]
  return { id: CUSTOM_SIZE, platform: 'Custom', label: 'size', hi: 'अपना आकार', width: w, height: h, guides: [] }
}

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
