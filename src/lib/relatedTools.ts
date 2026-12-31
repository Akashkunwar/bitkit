import { GAME_GROUPS } from '../catalog/gameGroups'
import { MOVED_IDS } from '../catalog/moved'
import { CATEGORY_META, tools, type ToolMeta } from '../registry'

/**
 * "More tools" at the foot of a tool: what people do next with the result, best
 * first. A tool without a line here falls back to the ones it shares a file
 * type and words with. Names are registry ids; a test checks them.
 */
export const NEXT_TOOLS: Record<string, string> = {
  // Pictures: make it right, then make it small, then put it somewhere.
  clipboard: 'markup compress devicemock image-convert',
  compress: 'image-convert image-pdf strip rotate-flip',
  finish: 'compress filters markup cutout',
  'image-convert': 'compress image-pdf strip rotate-flip',
  'rotate-flip': 'compress image-convert image-pdf collage',
  collage: 'compress carousel socialfit image-pdf',
  markup: 'compress devicemock clipboard image-pdf',
  exif: 'strip compress rotate-flip image-convert',
  strip: 'compress exif image-convert markup',
  imagediff: 'markup compare compress devicemock',
  passport: 'compress cutout image-pdf strip',
  cutout: 'colorkey compress devicemock socialimg',
  svg: 'svgtools appicons image-convert compress',
  carousel: 'collage socialfit compress socialimg',
  meme: 'compress collage gif socialfit',
  ascii: 'boxdraw codeimage imagelab styler',
  imagelab: 'filters compress picture imagefx',
  imagefx: 'filters collage compress gif',
  picture: 'filters markup compress cutout',
  filters: 'compress finish collage socialfit',
  colorkey: 'cutout compress appicons finish',
  gif: 'gifedit videoframes compress meme',
  gifedit: 'gif videoframes meme compress',
  devicemock: 'markup compress socialimg socialfit',
  appicons: 'svg cutout sitecopy compress',
  sheets: 'gif compress collage css',

  // Documents: get it in order, make it small, sign or lock it, send it.
  markdown: 'textpdf mdtable office mdkit',
  pdf: 'pages shrink pdflock signrequest',
  compare: 'pdf-text pages diff pdf',
  pages: 'shrink stamp pdf-images pdf',
  'image-pdf': 'shrink ocr pages compress',
  'pdf-images': 'compress image-pdf ocr pages',
  ocr: 'pdf-text text image-pdf notes',
  forms: 'signrequest pdf shrink pdflock',
  office: 'pages shrink pdf-text doc-image',
  'doc-image': 'compress office pdf-images image-pdf',
  'pdf-text': 'office ocr pdf text',
  paper: 'textpdf markdown craft month',
  stamp: 'shrink pages pdflock pdf',
  shrink: 'pages pdflock stamp pdf-images',
  mdtable: 'markdown table csvkit mdkit',
  invoice: 'bizdocs letters salary finance',
  docgap: 'pdfpages image-pdf shrink pages',
  stationery: 'letters invoice bizdocs signrequest',
  letters: 'signrequest bizdocs stationery textpdf',
  pdflock: 'shrink pages encryptfile signrequest',
  signrequest: 'pdf pdflock shrink pages',
  pdfpages: 'pages shrink stamp pdf',
  textpdf: 'markdown pages pdflock office',
  pdfview: 'pdf pages pdf-text shrink',
  pdfflatten: 'shrink pdflock pages signrequest',
  pdfcolours: 'shrink pages stamp pdf-images',
  pdfclean: 'pdflock shrink pdfinspect pdfflatten',
  pdfbookmarks: 'pdfview pages stamp shrink',
  pdfrepair: 'pdfview shrink pages pdf-text',
  pdfa: 'pdfinspect shrink pdfview pdfsign',
  pdfsign: 'signrequest pdflock pdfa pdfinspect',
  pdfinspect: 'pdf-text shrink pdflock pages',
  bizdocs: 'invoice letters signrequest salary',

  // Everyday sums, dates and codes.
  convert: 'calculator units exchange salary',
  calculator: 'graph finance units convert',
  graph: 'calculator numbers chart sims',
  units: 'convert calculator figures workshop',
  finance: 'mortgage savings incometax salary retirement',
  incometax: 'salary savings finance invoice',
  mortgage: 'finance savings exchange calculator',
  savings: 'finance incometax mortgage salary',
  retirement: 'savings finance incometax salary',
  links: 'qr barcode seo counter',
  password: 'totp encryptfile qr pdflock',
  qr: 'links barcode stationery compress',
  barcode: 'qr links bizdocs image-pdf',
  meet: 'live deadline timers dates',
  age: 'dates weeks deadline health',
  deadline: 'dates month meet age',
  timers: 'live month beat noise',
  live: 'meet timers month convert',
  random: 'party playroom password lists',
  numwords: 'invoice letters finance convert',
  health: 'cycle age units dates',
  cycle: 'health dates month age',
  trip: 'finance units exchange calculator',
  exchange: 'finance trip units invoice',
  totp: 'password encryptfile settings qr',
  weeks: 'age dates month deadline',
  month: 'dates deadline weeks timers',
  aim: 'play bench diagnose units',
  figures: 'calculator units convert numbers',
  numbers: 'calculator figures base finance',
  workshop: 'units craft calculator layout',
  dates: 'deadline age month weeks',
  marketing: 'finance seo counter links',
  salary: 'incometax finance invoice convert',

  // Code and data formats.
  json: 'jsonquery config jsonkit diff',
  jsonquery: 'json tree table jsonkit',
  diff: 'json text compare playground',
  encode: 'codes cipher json checksum',
  regex: 'extract codeformat codes diff',
  checksum: 'filecheck encryptfile hex cipher',
  hex: 'base filecheck encode checksum',
  config: 'json diff jsonkit codeimage',
  cron: 'dates convert git config',
  base: 'hex codes network calculator',
  sort: 'playground sims memory codetype',
  tree: 'json jsonquery table jsonkit',
  sample: 'mock json sqlgen placeholder',
  har: 'request json checksum network',
  cipher: 'encode checksum codes encryptfile',
  seo: 'sitecopy links counter appicons',
  codes: 'encode base cipher checksum',
  codeformat: 'json playground diff sqlgen',
  lorem: 'mock counter placeholder markdown',
  request: 'json har playground codeimage',
  jsonkit: 'json jsonquery config mock',
  sqlgen: 'table mock csvkit json',
  mock: 'sqlgen json table sample',
  network: 'base request har codes',
  keys: 'encode checksum encryptfile password',
  encryptfile: 'password archive pdflock checksum',
  codeimage: 'devicemock playground compress json',
  git: 'diff cron markdown reference',
  reference: 'git encode regex base',
  playground: 'css codeimage json regex',

  // Words.
  text: 'counter extract styler readability',
  styler: 'counter emoji postfmt text',
  emoji: 'styler extract counter postfmt',
  speech: 'dictation transcribe readability audioconvert',
  dictation: 'notes transcribe text speech',
  readability: 'counter text speech textpdf',
  typing: 'codetype text bench readability',
  boxdraw: 'ascii mdtable codeimage diagram',
  sitecopy: 'seo appicons socialimg links',
  codetype: 'typing regex playground bench',
  cite: 'readability counter textpdf notes',
  extract: 'lists text regex table',
  mdkit: 'markdown mdtable codeformat diff',

  // Colour, type and layout.
  gradient: 'css mix placeholder tailwind',
  css: 'gradient tailwind shapes layout',
  tailwind: 'sitepreview mix contrast css',
  contrast: 'vision picker mix palette',
  picker: 'palette contrast mix gradient',
  diagram: 'markdown codeimage chart svgtools',
  vision: 'contrast palette picker mix',
  mix: 'gradient contrast tailwind ink',
  pairs: 'sitepreview fontview contrast css',
  shapes: 'svgtools gradient css svg',
  craft: 'paper workshop units placeholder',
  ink: 'mix picker palette contrast',
  palette: 'sitepreview contrast mix tailwind',
  sitepreview: 'contrast tailwind palette pairs',
  placeholder: 'gradient socialimg shapes compress',
  svgtools: 'svg shapes appicons diagram',
  fontview: 'pairs glyphs css socialimg',
  layout: 'css units figures pairs',

  // Tables and files.
  table: 'chart sheetsplit profile csvkit',
  chart: 'table socialimg image-convert markdown',
  archive: 'encryptfile rename checksum filecheck',
  rename: 'archive filecheck exif checksum',
  sheetsplit: 'table archive csvkit profile',
  lists: 'random table text extract',
  profile: 'table chart csvkit sheetsplit',
  csvkit: 'table chart sqlgen sheetsplit',
  filecheck: 'checksum hex archive rename',

  // Sound and video.
  media: 'videotransform audioconvert captions videoframes',
  captions: 'transcribe media text speech',
  transcribe: 'captions dictation text audio',
  record: 'media audio transcribe gif',
  noise: 'timers beat soundmeter audio',
  beat: 'audio noise spectrum timers',
  audio: 'audioconvert audiojoin transcribe spectrum',
  audioconvert: 'audio audiojoin transcribe media',
  audiojoin: 'audio audioconvert vocals transcribe',
  vocals: 'audio audiojoin audioconvert spectrum',
  spectrum: 'audio soundmeter beat audioconvert',
  videoframes: 'gif compress collage media',
  videotransform: 'media videoframes captions audioconvert',
  soundmeter: 'spectrum sensors record noise',
  diagnose: 'sensors soundmeter vision bench',
  sensors: 'diagnose soundmeter record aim',

  // Posts.
  counter: 'postfmt styler readability socialimg',
  mockup: 'devicemock socialimg meme',
  tier: 'random lists mockup socialimg',
  socialimg: 'compress socialfit counter carousel',
  socialfit: 'compress socialimg carousel filters',
  postfmt: 'counter styler emoji socialimg',

  sims: 'physics playground sort calculator',
  physics: 'calculator units sims figures',
  settings: 'pipelines notes password encryptfile',
  pipelines: 'settings compress pages table',
  notes: 'todo textpdf markdown counter speech',
  todo: 'notes kanban habits timers',
  kanban: 'todo notes table timers',
  habits: 'todo timers month dates',

  // Games whose best company is outside their own group.
  play: 'bench aim typing repeat',
  bench: 'play typing aim memory',
  party: 'playroom random show timers',
  playroom: 'party random show timers',
  clock: 'draughts reversi connect five',
  gamestats: 'sudoku mines slide klondike',
}

const byId = new Map(tools.map((tool) => [tool.id, tool]))
/** Words that many tools share say little about any one of them. */
const spread = new Map<string, number>()
for (const tool of tools) {
  for (const word of new Set(tool.keywords.map((w) => w.toLowerCase()))) spread.set(word, (spread.get(word) ?? 0) + 1)
}

/** Games of the same kind, starting after this one, so each game leads on to different ones. */
function gamesAfter(id: string): string[] {
  const group = Object.values(GAME_GROUPS).find((entry) => entry.ids.includes(id))
  if (!group) return []
  const at = group.ids.indexOf(id)
  return [...group.ids.slice(at + 1), ...group.ids.slice(0, at)]
}

/** What people are likely to want after this tool, best first. */
export function relatedTools(tool: ToolMeta, count = 4): ToolMeta[] {
  const picked = new Map<string, ToolMeta>()
  const add = (id: string) => {
    const other = byId.get(MOVED_IDS[id] ?? id)
    if (other && other.id !== tool.id) picked.set(other.id, other)
  }
  ;(NEXT_TOOLS[tool.id]?.split(' ') ?? gamesAfter(tool.id)).forEach(add)
  if (picked.size < count) {
    const accepts = new Set(tool.accepts ?? [])
    const words = new Set(tool.keywords.map((word) => word.toLowerCase()))
    const known = CATEGORY_META[tool.category].top as readonly string[]
    tools
      // After a game people want another game.
      .filter((other) => tool.category !== 'Games' || other.category === 'Games')
      .map((other) => {
        let score = other.category === tool.category ? 2 : 0
        for (const kind of other.accepts ?? []) if (accepts.has(kind)) score += 1
        for (const word of other.keywords) {
          if (words.has(word.toLowerCase())) score += 4 / Math.sqrt(spread.get(word.toLowerCase()) ?? 1)
        }
        // Between equals, the tools people know best.
        const place = known.indexOf(other.id)
        return { id: other.id, score, place: place < 0 ? known.length : place }
      })
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || a.place - b.place)
      .slice(0, count + picked.size + 1)
      .forEach((row) => add(row.id))
  }
  return [...picked.values()].slice(0, count)
}
