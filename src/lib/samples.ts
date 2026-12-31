/**
 * Example files, made on the spot, for the "Try with a sample" button.
 *
 * Nothing is downloaded and no real photo, name or number is used. DropZone
 * picks one from its `accept` list; a tool that needs something particular,
 * such as a photo of a person, names it with the `sample` prop. This file is
 * loaded only when the button is pressed.
 */

import type { SampleKind } from './sampleKinds'

/* ---------- Pictures ---------- */

type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void

async function picture(name: string, width: number, height: number, draw: Draw, type = 'image/jpeg'): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser would not draw the sample.')
  draw(ctx, width, height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92))
  canvas.width = 0
  if (!blob) throw new Error('This browser would not save the sample.')
  return new File([blob], name, { type })
}

/** The same numbers every time, so the sample always looks the same. */
function dice(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

type Scene = { sky: [string, string]; sun: string; sunAt: [number, number]; hills: string[]; tree: string }

const SCENES: Scene[] = [
  {
    sky: ['#3f8fd2', '#ffe3b8'],
    sun: '#fff6d8',
    sunAt: [0.72, 0.3],
    hills: ['#8fb0c9', '#5f8f86', '#3f7358', '#2b5540'],
    tree: '#1f4030',
  },
  {
    sky: ['#3b2a63', '#ff9e6b'],
    sun: '#ffe0a3',
    sunAt: [0.3, 0.5],
    hills: ['#8d5f86', '#6a4573', '#45305a', '#2a2140'],
    tree: '#1b1630',
  },
  {
    sky: ['#9cc4d8', '#f4f1e6'],
    sun: '#ffffff',
    sunAt: [0.55, 0.22],
    hills: ['#c5d3d6', '#98b3a5', '#c79a4f', '#9a5f2c'],
    tree: '#6b3f1d',
  },
]

const scene =
  (index: number): Draw =>
  (ctx, w, h) => {
    const look = SCENES[index % SCENES.length]
    const roll = dice(41 + index * 97)
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.75)
    sky.addColorStop(0, look.sky[0])
    sky.addColorStop(1, look.sky[1])
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    const [sx, sy] = [look.sunAt[0] * w, look.sunAt[1] * h]
    const glow = ctx.createRadialGradient(sx, sy, h * 0.03, sx, sy, h * 0.4)
    glow.addColorStop(0, look.sun)
    glow.addColorStop(0.12, look.sun)
    glow.addColorStop(0.16, `${look.sun}66`)
    glow.addColorStop(1, `${look.sun}00`)
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
    look.hills.forEach((colour, layer) => {
      const base = h * (0.5 + layer * 0.12)
      const tall = h * (0.17 - layer * 0.025)
      const shift = roll() * 6
      ctx.fillStyle = colour
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (let x = 0; x <= w; x += w / 160) {
        const t = (x / w) * (3 + layer) + shift
        const ridge = Math.sin(t * 1.7) * 0.6 + Math.sin(t * 4.1 + layer) * 0.28 + Math.sin(t * 11) * 0.07
        ctx.lineTo(x, base - ridge * tall)
      }
      ctx.lineTo(w, h)
      ctx.fill()
    })
    ctx.fillStyle = look.tree
    for (let i = 0; i < 26; i += 1) {
      const x = roll() * w
      const size = h * (0.05 + roll() * 0.09)
      const y = h * (0.9 + roll() * 0.12)
      ctx.beginPath()
      for (let tier = 0; tier < 3; tier += 1) {
        const top = y - size * (1.5 - tier * 0.4)
        const half = size * (0.2 + tier * 0.1)
        ctx.moveTo(x, top)
        ctx.lineTo(x + half, top + size * 0.62)
        ctx.lineTo(x - half, top + size * 0.62)
      }
      ctx.fill()
    }
    // A little grain, as in a real photo, so that compressing it means something.
    const grain = ctx.getImageData(0, 0, w, h)
    for (let i = 0; i < grain.data.length; i += 4) {
      const n = (roll() - 0.5) * 14
      grain.data[i] += n
      grain.data[i + 1] += n
      grain.data[i + 2] += n
    }
    ctx.putImageData(grain, 0, 0)
  }

const person =
  (wall: [string, string]): Draw =>
  (ctx, w, h) => {
    const back = ctx.createLinearGradient(0, 0, w, h)
    back.addColorStop(0, wall[0])
    back.addColorStop(1, wall[1])
    ctx.fillStyle = back
    ctx.fillRect(0, 0, w, h)
    const oval = (x: number, y: number, rx: number, ry: number, colour: string, turn = 0) => {
      ctx.fillStyle = colour
      ctx.beginPath()
      ctx.ellipse(x * w, y * h, rx * w, ry * h, turn, 0, Math.PI * 2)
      ctx.fill()
    }
    // Hair behind, neck, shirt, face, then the details.
    oval(0.5, 0.37, 0.2, 0.2, '#2a1b16')
    ctx.fillStyle = '#c98d66'
    ctx.fillRect(w * 0.435, h * 0.5, w * 0.13, h * 0.16)
    ctx.fillStyle = '#23527c'
    ctx.beginPath()
    ctx.moveTo(w * 0.1, h)
    ctx.bezierCurveTo(w * 0.12, h * 0.72, w * 0.3, h * 0.68, w * 0.425, h * 0.63)
    ctx.quadraticCurveTo(w * 0.5, h * 0.72, w * 0.575, h * 0.63)
    ctx.bezierCurveTo(w * 0.7, h * 0.68, w * 0.88, h * 0.72, w * 0.9, h)
    ctx.fill()
    oval(0.345, 0.42, 0.024, 0.032, '#c98d66')
    oval(0.655, 0.42, 0.024, 0.032, '#c98d66')
    oval(0.5, 0.405, 0.153, 0.158, '#dda47c')
    ctx.fillStyle = '#2a1b16'
    ctx.beginPath()
    ctx.moveTo(w * 0.34, h * 0.39)
    ctx.bezierCurveTo(w * 0.34, h * 0.19, w * 0.66, h * 0.19, w * 0.66, h * 0.39)
    ctx.bezierCurveTo(w * 0.63, h * 0.3, w * 0.54, h * 0.3, w * 0.46, h * 0.295)
    ctx.bezierCurveTo(w * 0.4, h * 0.3, w * 0.36, h * 0.33, w * 0.34, h * 0.39)
    ctx.fill()
    for (const x of [0.437, 0.563]) {
      oval(x, 0.408, 0.025, 0.012, '#ffffff')
      oval(x, 0.408, 0.011, 0.011, '#3a2418')
      oval(x, 0.382, 0.033, 0.005, '#2a1b16', x < 0.5 ? -0.08 : 0.08)
    }
    ctx.strokeStyle = '#b87a55'
    ctx.lineWidth = w * 0.007
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(w * 0.503, h * 0.415)
    ctx.quadraticCurveTo(w * 0.525, h * 0.457, w * 0.49, h * 0.459)
    ctx.stroke()
    ctx.strokeStyle = '#a34f45'
    ctx.lineWidth = w * 0.011
    ctx.beginPath()
    ctx.moveTo(w * 0.448, h * 0.498)
    ctx.quadraticCurveTo(w * 0.5, h * 0.519, w * 0.552, h * 0.498)
    ctx.stroke()
  }

const RECEIPT = [
  'CORNER GROCERY',
  'Sample bill, not a real shop',
  '',
  'Bill no. 1042          12 May 2026',
  '----------------------------------',
  'Rice, 5 kg                  410.00',
  'Milk, 1 litre x 2           136.00',
  'Tomatoes, 1 kg               38.50',
  'Tea, 250 g                  145.00',
  '----------------------------------',
  'Subtotal                    729.50',
  'Tax                          36.48',
  'TOTAL                       765.98',
  '',
  'Thank you. Please come again.',
]

const receipt: Draw = (ctx, w, h) => {
  ctx.fillStyle = '#fdfdfb'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#16161a'
  ctx.textBaseline = 'top'
  RECEIPT.forEach((line, index) => {
    ctx.font = `${index === 0 || line.startsWith('TOTAL') ? '700' : '500'} ${w * 0.038}px Menlo, Consolas, monospace`
    ctx.fillText(line, w * 0.08, h * 0.06 + index * h * 0.06)
  })
}

async function fromSvg(name: string, svg: string, width: number): Promise<File> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const edge = width * 0.08
    const wide = width - edge * 2
    const tall = (wide * (image.naturalHeight || 1)) / (image.naturalWidth || 1)
    return await picture(
      name,
      width,
      Math.round(tall + edge * 2),
      (ctx, w, h) => {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(image, edge, edge, wide, tall)
      },
      'image/png',
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
  <!-- A sample drawing -->
  <defs>
    <linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7ccf6b"/>
      <stop offset="1" stop-color="#1d6b4f"/>
    </linearGradient>
  </defs>
  <rect width="240" height="240" rx="52" fill="#f4f7ee"/>
  <path d="M120.000 36.000 C 176.000 60.000 196.000 120.000 120.000 204.000 C 44.000 120.000 64.000 60.000 120.000 36.000 Z" fill="url(#leaf)"/>
  <path d="M120 70 L120 204" stroke="#f4f7ee" stroke-width="8" stroke-linecap="round" fill="none"/>
  <path d="M120 120 L152 94 M120 150 L90 124" stroke="#f4f7ee" stroke-width="8" stroke-linecap="round" fill="none"/>
</svg>
`

async function movingGif(): Promise<File> {
  const { encodeGif } = await import('./gif')
  const size = 200
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('This browser would not draw the sample.')
  const frames = Array.from({ length: 12 }, (_, i) => {
    const lift = Math.abs(Math.sin((i / 12) * Math.PI))
    ctx.fillStyle = '#f4f7ee'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = '#d5dccb'
    ctx.beginPath()
    ctx.ellipse(100, 172, 34 - lift * 14, 7, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1d6b4f'
    ctx.beginPath()
    ctx.arc(100, 142 - lift * 90, 28, 0, Math.PI * 2)
    ctx.fill()
    return { width: size, height: size, rgba: ctx.getImageData(0, 0, size, size).data, delayCs: 7 }
  })
  return new File([encodeGif(frames).slice()], 'sample-ball.gif', { type: 'image/gif' })
}

/* ---------- Documents ---------- */

type Report = { title: string; amount: string; note: string }

const REPORT: Report = {
  title: 'Garden club report',
  amount: '4,250',
  note: 'The new beds by the east wall did best. We should water them in the evening.',
}

async function reportPdf(name: string, { title, amount, note }: Report): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('@cantoo/pdf-lib')
  const doc = await PDFDocument.create()
  doc.setTitle(title)
  const plain = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const ink = rgb(0.12, 0.13, 0.16)
  const green = rgb(0.11, 0.42, 0.31)
  const pages: { heading: string; lines: string[]; bars?: number[] }[] = [
    {
      heading: title,
      lines: [
        'A sample document with three pages, made to try out BitKit.',
        '',
        `Money raised this year: ${amount}`,
        'Members: 38',
        'Meetings held: 11',
        '',
        note,
      ],
    },
    {
      heading: 'What we grew',
      lines: ['Kilograms picked each month, March to August.'],
      bars: [12, 26, 41, 58, 47, 33],
    },
    {
      heading: 'Next year',
      lines: ['1. Repair the shed roof.', '2. Start a seed library.', '3. Invite the school in spring.'],
    },
  ]
  pages.forEach(({ heading, lines, bars }, index) => {
    const page = doc.addPage([595, 842])
    page.drawText(heading, { x: 56, y: 752, size: 26, font: bold, color: green })
    lines.forEach((line, row) => page.drawText(line, { x: 56, y: 706 - row * 24, size: 13, font: plain, color: ink }))
    bars?.forEach((value, i) => {
      page.drawRectangle({
        x: 70 + i * 76,
        y: 380,
        width: 48,
        height: value * 4,
        color: green,
        opacity: 0.45 + i * 0.09,
      })
      page.drawText(String(value), { x: 84 + i * 76, y: 388 + value * 4, size: 12, font: plain, color: ink })
    })
    page.drawText(`Page ${index + 1} of ${pages.length}`, { x: 56, y: 40, size: 10, font: plain, color: ink })
  })
  return new File([(await doc.save()).slice()], name, { type: 'application/pdf' })
}

async function formPdf(): Promise<File> {
  const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib')
  const doc = await PDFDocument.create()
  const plain = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const page = doc.addPage([595, 600])
  const form = doc.getForm()
  page.drawText('Library card (sample form)', { x: 56, y: 530, size: 20, font: bold })
  ;[
    ['Full name', 'full_name'],
    ['Phone', 'phone'],
    ['Address', 'address'],
  ].forEach(([label, field], row) => {
    const y = 460 - row * 64
    page.drawText(label, { x: 56, y: y + 30, size: 11, font: plain })
    form.createTextField(field).addToPage(page, { x: 56, y, width: 420, height: 24 })
  })
  page.drawText('Branch', { x: 56, y: 298, size: 11, font: plain })
  const branch = form.createDropdown('branch')
  branch.addOptions(['Central', 'East', 'Riverside'])
  branch.addToPage(page, { x: 56, y: 268, width: 200, height: 24 })
  form.createCheckBox('newsletter').addToPage(page, { x: 56, y: 222, width: 16, height: 16 })
  page.drawText('Tell me about reading groups', { x: 82, y: 226, size: 11, font: plain })
  return new File([(await doc.save()).slice()], 'sample-form.pdf', { type: 'application/pdf' })
}

async function wordFile(): Promise<File> {
  const [{ buildDocx }, { runsOf }] = await Promise.all([import('./docx'), import('./docBlocks')])
  const bytes = buildDocx([
    { kind: 'h', level: 1, runs: runsOf(REPORT.title) },
    { kind: 'p', runs: runsOf('A sample document, made to try out BitKit.') },
    { kind: 'h', level: 2, runs: runsOf('This year') },
    { kind: 'p', runs: runsOf(REPORT.note) },
    {
      kind: 'table',
      header: true,
      rows: [
        ['Crop', 'Picked (kg)', 'Best month'],
        ['Tomatoes', '58', 'June'],
        ['Beans', '47', 'July'],
        ['Spinach', '26', 'April'],
      ],
    },
    { kind: 'h', level: 2, runs: runsOf('Next year') },
    { kind: 'li', depth: 0, marker: '1.', runs: runsOf('Repair the shed roof.') },
    { kind: 'li', depth: 0, marker: '2.', runs: runsOf('Start a seed library.') },
  ])
  return new File([bytes.slice()], 'sample-report.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
}

const ROWS = [
  ['date', 'item', 'category', 'quantity', 'price'],
  ['2026-04-02', 'Notebook', 'Stationery', '12', '45.50'],
  ['2026-04-03', 'Desk lamp', 'Home', '3', '899.00'],
  ['2026-04-05', 'Green tea', 'Kitchen', '8', '210.00'],
  ['2026-04-09', 'Pen, blue', 'Stationery', '40', '12.00'],
  ['2026-04-11', 'Water bottle', 'Kitchen', '6', '349.00'],
  ['2026-04-15', 'Wall clock', 'Home', '2', '1250.00'],
  ['2026-04-18', 'Sticky notes', 'Stationery', '25', '60.00'],
  ['2026-04-22', 'Mug', 'Kitchen', '14', '180.00'],
]
const CSV = `${ROWS.map((row) => row.map((cell) => (cell.includes(',') ? `"${cell}"` : cell)).join(',')).join('\n')}\n`

const JSON_TEXT = `${JSON.stringify(
  {
    name: 'Garden club',
    open: true,
    members: 38,
    beds: [
      { crop: 'Tomatoes', kilograms: 58 },
      { crop: 'Beans', kilograms: 47 },
    ],
  },
  null,
  2,
)}\n`

const MARKDOWN = `# ${REPORT.title}

A **sample** document, made to try out BitKit.

## This year

${REPORT.note}

| Crop | Picked (kg) |
| --- | ---: |
| Tomatoes | 58 |
| Beans | 47 |

## Next year

1. Repair the shed roof.
2. Start a seed library.
`

const TEXT = `${REPORT.title}\n\nA sample text file, made to try out BitKit.\n${REPORT.note}\n`

const SUBTITLES = `1
00:00:01,000 --> 00:00:03,400
Welcome to the garden club.

2
00:00:03,900 --> 00:00:07,200
Today we are planting beans
along the east wall.

3
00:00:07,800 --> 00:00:10,500
Water them in the evening.
`

const DIAGRAM = `flowchart TD
  A[Seed] --> B{Warm enough?}
  B -- Yes --> C[Plant outside]
  B -- No --> D[Keep indoors]
  D --> B
  C --> E[Harvest]
`

const HAR = JSON.stringify(
  {
    log: {
      version: '1.2',
      creator: { name: 'BitKit sample', version: '1' },
      entries: [
        {
          startedDateTime: '2026-05-12T09:30:00.000Z',
          time: 84,
          request: {
            method: 'GET',
            url: 'https://shop.example/api/orders?token=sample-token-123&page=2',
            httpVersion: 'HTTP/1.1',
            headers: [
              { name: 'Authorization', value: 'Bearer sample-secret-value' },
              { name: 'Cookie', value: 'session=sample-session' },
              { name: 'Accept', value: 'application/json' },
            ],
            cookies: [{ name: 'session', value: 'sample-session' }],
            queryString: [
              { name: 'token', value: 'sample-token-123' },
              { name: 'page', value: '2' },
            ],
            headersSize: -1,
            bodySize: 0,
          },
          response: {
            status: 200,
            statusText: 'OK',
            httpVersion: 'HTTP/1.1',
            headers: [{ name: 'Content-Type', value: 'application/json' }],
            cookies: [],
            content: { size: 44, mimeType: 'application/json', text: '{"email":"reader@example.com","orders":[7]}' },
            redirectURL: '',
            headersSize: -1,
            bodySize: 44,
          },
          cache: {},
          timings: { send: 1, wait: 80, receive: 3 },
        },
      ],
    },
  },
  null,
  2,
)

const WEB_PAGE = [
  'From: <Saved by BitKit sample>',
  'Subject: Garden club',
  'MIME-Version: 1.0',
  'Content-Type: multipart/related; boundary="----sample"; type="text/html"',
  '',
  '------sample',
  'Content-Type: text/html; charset=utf-8',
  'Content-Transfer-Encoding: quoted-printable',
  'Content-Location: https://garden.example/',
  '',
  `<html><head><title>${REPORT.title}</title></head><body><h1>${REPORT.title}</h1>`,
  `<p>${REPORT.note}</p></body></html>`,
  '',
  '------sample--',
  '',
].join('\r\n')

const textFile = (text: string, name: string, type: string) => new File([text], name, { type })

async function zipOf(files: File[], name: string, type: string): Promise<File> {
  const { zipStore } = await import('./zip')
  const entries = await Promise.all(
    files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })),
  )
  return new File([zipStore(entries).slice()], name, { type })
}

/* ---------- Sound and video ---------- */

async function tune(name: string, notes: number[]): Promise<File> {
  const { wavBlob } = await import('./wav')
  const rate = 44100
  const beat = 0.42
  const total = Math.ceil((notes.length * beat + 0.8) * rate)
  const left = new Float32Array(total)
  const right = new Float32Array(total)
  notes.forEach((note, index) => {
    const from = Math.floor(index * beat * rate)
    const pan = index % 2 ? 0.75 : 0.45
    for (let i = 0; i < rate * 1.1 && from + i < total; i += 1) {
      const t = i / rate
      const fade = Math.min(1, t / 0.008) * Math.exp(-t * 4.2)
      const wave = Math.sin(2 * Math.PI * note * t) + 0.35 * Math.sin(4 * Math.PI * note * t)
      left[from + i] += wave * fade * 0.24 * (1.2 - pan)
      right[from + i] += wave * fade * 0.24 * pan
    }
  })
  return new File([wavBlob([left, right], rate)], name, { type: 'audio/wav' })
}

const TUNE = [261.6, 329.6, 392, 523.3, 440, 392, 329.6, 293.7, 329.6, 392, 349.2, 261.6]

function drawFrame(ctx: CanvasRenderingContext2D, t: number): void {
  const { width: w, height: h } = ctx.canvas
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#3f8fd2')
  sky.addColorStop(1, '#ffe3b8')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#fff6d8'
  ctx.beginPath()
  ctx.arc(w * (0.15 + t * 0.7), h * (0.55 - Math.sin(t * Math.PI) * 0.35), h * 0.09, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#2b5540'
  ctx.beginPath()
  ctx.moveTo(0, h)
  for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h * 0.78 + Math.sin(x / 70 + t * 3) * h * 0.04)
  ctx.lineTo(w, h)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = `600 ${h * 0.07}px system-ui, sans-serif`
  ctx.fillText(`Sample video  ${(t * 4).toFixed(1)} s`, w * 0.05, h * 0.93)
}

/** Four seconds of a moving sun, written straight to a file where the browser can, and recorded where it cannot. */
async function clip(): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 360
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser would not draw the sample.')
  const seconds = 4
  const rate = 24
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat, getFirstEncodableVideoCodec } =
    await import('mediabunny')
  for (const [format, ext, codecs] of [
    [new Mp4OutputFormat(), 'mp4', ['avc'] as const],
    [new WebMOutputFormat(), 'webm', ['vp9', 'vp8'] as const],
  ] as const) {
    const codec = await getFirstEncodableVideoCodec([...codecs], { width: 640, height: 360 }).catch(() => null)
    if (!codec) continue
    const target = new BufferTarget()
    const output = new Output({ format, target })
    const source = new CanvasSource(canvas, { codec, bitrate: 1_200_000 })
    output.addVideoTrack(source, { frameRate: rate })
    await output.start()
    for (let i = 0; i < seconds * rate; i += 1) {
      drawFrame(ctx, i / (seconds * rate))
      await source.add(i / rate, 1 / rate)
    }
    await output.finalize()
    if (target.buffer) return new File([target.buffer], `sample-clip.${ext}`, { type: `video/${ext}` })
  }

  const type = ['video/webm', 'video/mp4'].find((kind) => window.MediaRecorder?.isTypeSupported(kind))
  if (!type) throw new Error('This browser cannot make a sample video.')
  const recorder = new MediaRecorder(canvas.captureStream(rate), { mimeType: type })
  const parts: Blob[] = []
  recorder.ondataavailable = (event) => parts.push(event.data)
  const stopped = new Promise((resolve) => (recorder.onstop = resolve))
  recorder.start()
  const began = performance.now()
  await new Promise<void>((resolve) => {
    const step = () => {
      const t = (performance.now() - began) / 1000 / seconds
      drawFrame(ctx, Math.min(1, t))
      if (t >= 1) resolve()
      else window.setTimeout(step, 1000 / rate)
    }
    step()
  })
  recorder.stop()
  await stopped
  return new File(parts, `sample-clip.${type.split('/')[1]}`, { type })
}

async function fontFile(): Promise<File> {
  const { default: url } = await import('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url')
  const response = await fetch(url)
  if (!response.ok) throw new Error('The sample font could not be opened.')
  return new File([await response.blob()], 'sample-inter.woff2', { type: 'font/woff2' })
}

/** `several`: the box takes more than one file, so give enough to show that. */
export async function makeSample(kind: SampleKind, several: boolean): Promise<File[]> {
  const photo = (index: number) =>
    picture(['sample-lake.jpg', 'sample-sunset.jpg', 'sample-autumn.jpg'][index], 1600, 1067, scene(index))
  switch (kind) {
    case 'photo':
      return several ? [await photo(0), await photo(1), await photo(2)] : [await photo(0)]
    case 'photo-pair':
      return [
        await photo(0),
        await picture('sample-lake-changed.jpg', 1600, 1067, (ctx, w, h) => {
          scene(0)(ctx, w, h)
          ctx.fillStyle = '#e4572e'
          ctx.beginPath()
          ctx.ellipse(w * 0.32, h * 0.3, w * 0.035, h * 0.07, 0, 0, Math.PI * 2)
          ctx.fill()
        }),
      ]
    case 'portrait':
      return [await picture('sample-person.jpg', 1200, 1500, person(['#dfe6ea', '#b9c6cd']))]
    case 'green-screen':
      return [await picture('sample-green-screen.jpg', 1200, 1200, person(['#1fc14a', '#16a83e']))]
    case 'receipt':
      return [await picture('sample-receipt.png', 1000, 1300, receipt, 'image/png')]
    case 'qr': {
      const { default: QRCode } = await import('qrcode')
      const svg = await QRCode.toString('A sample QR code from BitKit', { type: 'svg', margin: 2 })
      return [await fromSvg('sample-qr.png', svg, 600)]
    }
    case 'barcode': {
      const { barcodeSvg, encodeBarcode } = await import('./barcode')
      const look = { moduleWidth: 3, height: 160, quietZone: 12, showText: true }
      const svg = barcodeSvg(encodeBarcode('code128', 'BITKIT-42'), {
        ...look,
        foreground: '#000000',
        background: '#ffffff',
      })
      return [await fromSvg('sample-barcode.png', svg, 700)]
    }
    case 'svg':
      return [textFile(LOGO, 'sample-leaf.svg', 'image/svg+xml')]
    case 'gif':
      return [await movingGif()]
    case 'pdf': {
      const first = await reportPdf('sample-report.pdf', REPORT)
      if (!several) return [first]
      const second = {
        title: 'Reading group report',
        amount: '1,180',
        note: 'The winter list was the most popular one.',
      }
      return [first, await reportPdf('sample-reading-group.pdf', second)]
    }
    case 'pdf-pair':
      return [
        await reportPdf('sample-report.pdf', REPORT),
        await reportPdf('sample-report-changed.pdf', { ...REPORT, amount: '4,520' }),
      ]
    case 'form':
      return [await formPdf()]
    case 'word':
      return [await wordFile()]
    case 'sheet': {
      const { buildXlsx } = await import('./xlsx')
      const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      return [new File([buildXlsx(ROWS, 'Sales').slice()], 'sample-sales.xlsx', { type })]
    }
    case 'csv':
      return [textFile(CSV, 'sample-sales.csv', 'text/csv')]
    case 'json':
      return [textFile(JSON_TEXT, 'sample.json', 'application/json')]
    case 'markdown':
      return [textFile(MARKDOWN, 'sample-report.md', 'text/markdown')]
    case 'subtitles':
      return [textFile(SUBTITLES, 'sample.srt', 'text/plain')]
    case 'diagram':
      return [textFile(DIAGRAM, 'sample.mmd', 'text/plain')]
    case 'har':
      return [textFile(HAR, 'sample.har', 'application/json')]
    case 'web-page':
      return [textFile(WEB_PAGE, 'sample-page.mht', 'message/rfc822')]
    case 'zip':
      return [
        await zipOf(
          [
            textFile(TEXT, 'notes/read-me.txt', 'text/plain'),
            textFile(CSV, 'data/sales.csv', 'text/csv'),
            textFile(JSON_TEXT, 'data/club.json', 'application/json'),
          ],
          'sample-files.zip',
          'application/zip',
        ),
      ]
    case 'comic': {
      const pages = await Promise.all(
        [0, 1, 2].map((index) => picture(`page-${index + 1}.jpg`, 800, 1200, scene(index))),
      )
      return [await zipOf(pages, 'sample-comic.cbz', 'application/x-cbz')]
    }
    case 'font':
      return [await fontFile()]
    case 'audio': {
      const first = await tune('sample-tune.wav', TUNE)
      return several ? [first, await tune('sample-tune-2.wav', [...TUNE].reverse())] : [first]
    }
    case 'video':
      return [await clip()]
    case 'text':
      return [textFile(TEXT, 'sample.txt', 'text/plain')]
  }
}
