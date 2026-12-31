import { describe, expect, it } from 'vitest'
import { Star } from 'lucide-react'
import { CONVERSIONS, KINDS } from '../catalog/conversions'
import { findPair } from '../lib/convertPair'
import { meanings } from '../lib/searchWords'
import { scoreTool } from '../lib/toolSearch'
import { CATEGORY_META, findTools, getTool, searchTools, tools } from '../registry'

const top = (query: string, count = 1) =>
  searchTools(query)
    .slice(0, count)
    .map((tool) => tool.id)

/**
 * What people type for a tool, without knowing its name. The tool has to be in
 * the first three, as a real match. Add the words your tool is known by.
 */
const EVERYDAY: Record<string, string> = {
  age: 'age calculator | how old am i | date of birth',
  archive: 'unzip | zip files | open zip',
  ascii: 'ascii art | image to ascii',
  audio: 'mp3 cutter | noise remover | cut mp3',
  audioconvert: 'video to mp3 | wav to mp3 | ringtone',
  barcode: 'barcode scanner',
  bizdocs: 'cash receipt | purchase order | rent receipt',
  collage: 'join photos | photo collage',
  compress: 'compress photo | reduce image size | resize image | photo size reduce',
  convert: 'unix timestamp | percentage calculator | gst calculator',
  counter: 'word counter | character counter | letter counter | keyword density | count words',
  figures: 'gpa calculator | cgpa calculator',
  ratio: 'aspect ratio calculator | 16:9',
  beat: 'tone generator | metronome',
  month: 'calendar',
  colorkey: 'remove white background | green screen',
  base: 'binary to decimal | hex converter',
  sort: 'sorting visualizer',
  request: 'curl to code',
  ink: 'cmyk to rgb',
  lists: 'compare two lists | deduplicate list',
  craft: 'cross stitch pattern | bead pattern',
  cutout:
    'remove background | remove bg | bg remover | background remover | remove background from photo | transparent background',
  diagnose: 'keyboard test | screen test',
  diagram: 'flowchart maker | flow chart | mind map',
  exchange: 'usd to inr | rupees to dollar',
  finance: 'loan calculator | emi calculator | home loan emi',
  finish: 'photo editor | image editor | crop image | crop photo | add text to image',
  gif: 'gif maker',
  health: 'bmi calculator',
  'image-convert': 'heic to jpg | jpg to png',
  'image-pdf': 'heic to pdf | photo to pdf | jpg to pdf',
  invoice: 'gst bill | bill maker',
  letters: 'salary slip | leave letter',
  markup: 'add text to image | blur face',
  media: 'trim video | mute video | compress video',
  network: 'ip address',
  notes: 'notepad | sticky note | diary',
  todo: 'to do list | todo | shopping list | kaam ki list',
  kanban: 'kanban | task board',
  habits: 'habit tracker | streak counter',
  live: 'world clock | time in different countries',
  ocr: 'image to text | photo to text | extract text from image | copy text from picture | text from photo',
  pages: 'merge pdf | split pdf | delete pages from pdf | rotate pdf',
  passport: 'passport size photo | visa photo',
  password: 'strong password | uuid generator',
  pdf: 'sign pdf | write on pdf | add text to pdf',
  pdfbookmarks: 'add bookmarks to pdf | pdf table of contents',
  pdfclean: 'remove metadata from pdf | sanitize pdf',
  pdfcolours: 'pdf black and white | grayscale pdf | invert pdf',
  pdfflatten: 'flatten pdf',
  pdflock: 'unlock pdf | lock pdf | remove pdf password',
  pdfa: 'pdf to pdfa | pdf to pdf/a',
  pdfrepair: 'repair pdf | corrupt pdf',
  pdfsign: 'digital signature | check pdf signature',
  playroom: 'bracket maker | tournament bracket',
  qr: 'qr scanner | wifi qr code',
  random: 'flip a coin | spin the wheel | name picker | random number',
  record: 'screen recorder | voice recorder',
  sensors: 'webcam test | mic test',
  shrink: 'compress pdf | reduce pdf size',
  speech: 'text to speech | voice over',
  stamp: 'add watermark | add page numbers',
  stationery: 'cv maker | resume maker | resume builder | biodata | visiting card',
  strip: 'remove location from photo',
  text: 'change case | uppercase | capital letters | title case',
  lorem: 'lorem ipsum | dummy text',
  extract: 'remove line breaks | remove accents | extract emails | sort lines | remove duplicate lines',
  styler: 'fancy text | bold text | krutidev | repeat text | fancy text generator',
  codes: 'morse code | rot13 | text to binary | caesar cipher',
  codeformat: 'sql formatter | css formatter | minify js | html beautifier',
  timers: 'stopwatch | pomodoro timer',
  transcribe: 'audio to text | video to text',
  units: 'kg to lbs | inches to cm | feet to meter | cm to inches | feet to meters | gb to mb | square feet',
  workshop: 'split bill',
}

describe('everyday words', () => {
  it.each(Object.entries(EVERYDAY))('find %s', (id, queries) => {
    expect(getTool(id), id).toBeDefined()
    for (const query of queries.split(' | ')) {
      expect(findTools(query), query).toMatchObject({ close: false })
      expect(top(query, 3), query).toContain(id)
    }
  })

  it('sends pictures of words to the tool that reads them, not to text art', () => {
    for (const query of ['image to text', 'extract text from image', 'photo to text converter online']) {
      expect(top(query), query).toEqual(['ocr'])
    }
    expect(getTool('ascii')!.keywords).not.toContain('image to text')
  })
})

describe('Hindi in its own letters', () => {
  it('keeps vowel signs, so a word is not cut into loose letters', () => {
    const unrelated = tools.find((tool) => tool.id === 'json')!
    for (const word of ['फोटो', 'लोन', 'सांप']) expect(scoreTool(unrelated, word), word).toBe(0)
    expect(top('लोन')).toEqual(['finance'])
    expect(searchTools('लोन').length).toBeLessThan(5)
  })

  it.each([
    ['पीडीएफ जोड़ें', 'pages'],
    ['सांप', 'snake'],
    ['साँप वाला गेम', 'snake'],
    ['उम्र कैसे निकालें', 'age'],
    ['फोटो का साइज कम करें', 'compress'],
    ['फोटो से पीडीएफ', 'image-pdf'],
    ['बिजली बिल', 'salary'],
    ['रिज्यूमे', 'stationery'],
    ['वीडियो काटें', 'media'],
    ['सुडोकू', 'sudoku'],
    ['ईएमआई', 'finance'],
  ])('%s opens %s', (query, id) => expect(top(query)).toEqual([id]))

  it('takes पीडीएफ and फोटो as PDF and photo', () => {
    expect(top('पीडीएफ', 5).every((id) => /pdf/i.test(getTool(id)!.title))).toBe(true)
    expect(new Set(searchTools('फोटो').map((tool) => tool.id)).size).toBeGreaterThan(20)
  })
})

describe('Hindi in English letters', () => {
  it.each([
    ['photo ka size kam karna', 'compress'],
    ['photo chota karna hai', 'compress'],
    ['umar kaise nikale', 'age'],
    ['janam tithi', 'age'],
    ['byaj', 'finance'],
    ['byaaj calculator', 'finance'],
    ['bijli bill', 'salary'],
    ['pdf jodna', 'pages'],
    ['pdf kaise jode', 'pages'],
    ['pdf ko word me badle', 'pdf-text'],
    ['photo se pdf banaye', 'image-pdf'],
    ['image se text', 'ocr'],
    ['background hatana', 'cutout'],
    ['photo ka background hataye', 'cutout'],
    ['naam badalna', 'rename'],
    ['video kaatna', 'media'],
    ['gaana kaatna', 'audio'],
    ['tankhwah', 'salary'],
    ['vetan parchi', 'letters'],
    ['raseed banaye', 'invoice'],
    ['ghadi', 'live'],
    ['shatranj', 'clock'],
    ['saap wala game', 'snake'],
    ['passport photo banana', 'passport'],
    ['number ko shabdon me', 'numwords'],
    ['hisab kitab', 'calculator'],
  ])('"%s" opens %s', (query, id) => expect(top(query), query).toEqual([id]))

  it('hears the same word in different spellings', () => {
    for (const word of ['byaj', 'byaaj', 'biyaj']) expect(meanings(word)[0], word).toBe('interest')
    for (const word of ['jodna', 'jode', 'jodo', 'jodne', 'joden']) expect(meanings(word)[0], word).toBe('merge')
    for (const word of ['hatana', 'hataye', 'hatao', 'हटाना', 'हटाएँ'.normalize()])
      expect(meanings(word.replace('ँ', 'ं'))[0], word).toBe('remove')
  })

  it('leaves English words alone', () => {
    for (const word of ['mile', 'image', 'note', 'date', 'code', 'table', 'todo', 'hat', 'json', ''])
      expect(meanings(word), word).toEqual([])
  })
})

describe('spelling mistakes', () => {
  it.each([
    ['pasword generator', 'password'],
    ['calcualtor', 'calculator'],
    ['pdf edior', 'pdf'],
    ['marge pdf', 'pages'],
    ['convertor', 'image-convert'],
    ['invocie', 'invoice'],
    ['currancy converter', 'exchange'],
    ['backgroud remover', 'cutout'],
    ['vedio cutter', 'media'],
    ['jason formatter', 'json'],
    ['imge to pdf', 'image-pdf'],
    ['stopwach', 'timers'],
    ['encript pdf', 'pdflock'],
  ])('"%s" shows %s at once', (query, id) => {
    expect(top(query)).toEqual([id])
    expect(findTools(query).close).toBe(false)
  })

  it('says what it read, and only when it changed something', () => {
    expect(findTools('pasword generator').meant).toBe('password generator')
    expect(findTools('password generator').meant).toBeUndefined()
  })

  it('does not turn a real word into another one', () => {
    for (const query of ['grammar check', 'plagiarism checker', 'horoscope', 'upi qr code'])
      expect(findTools(query).meant, query).toBeUndefined()
  })
})

describe('one thing to another', () => {
  it.each([
    ['jpeg to png', 'image-convert'],
    ['png to jpg', 'image-convert'],
    ['svg to png', 'svg'],
    ['pdf to word', 'pdf-text'],
    ['word to pdf', 'office'],
    ['excel to pdf', 'office'],
    ['convert wav file to mp3 online free', 'audioconvert'],
    ['pdf to jpg', 'pdf-images'],
    ['jpg to pdf', 'image-pdf'],
    ['pdf2word', 'pdf-text'],
    ['json to yaml', 'config'],
    ['csv to excel', 'table'],
    ['speech to text', 'transcribe'],
    ['text to speech', 'speech'],
    ['png to ico', 'appicons'],
    ['pdf को वर्ड में बदलें', 'pdf-text'],
  ])('"%s" opens %s', (query, id) => {
    expect(top(query)).toEqual([id])
    expect(findTools(query).pair?.able[0], query).toBe(id)
  })

  it('leaves out a tool that only goes the other way', () => {
    expect(searchTools('word to pdf').map((tool) => tool.id)).not.toContain('pdf-text')
    expect(searchTools('pdf to word').map((tool) => tool.id)).not.toContain('office')
    expect(searchTools('jpg to pdf').map((tool) => tool.id)).not.toContain('pdf-images')
  })

  it.each(['pdf to excel', 'pdf to ppt', 'gif to mp4', 'mobi to pdf', 'mp4 to avi', 'jpg to word'])(
    'admits that nothing does "%s"',
    (query) => {
      const { pair, close, tools: found } = findTools(query)
      expect(pair?.able).toEqual([])
      expect(close).toBe(true)
      expect(found.length).toBeGreaterThan(0)
      expect(found.length).toBeLessThanOrEqual(6)
    },
  )

  it('is not misled by other uses of "to"', () => {
    for (const query of [
      'add text to image',
      'how to merge pdf',
      'add audio to video',
      'to do list',
      'jpg to image',
      'to',
    ])
      expect(findPair(query), query).toBeNull()
  })

  it('does not deny inside a category what another category can do', () => {
    const images = tools.filter((tool) => tool.category === 'Image')
    expect(findTools('pdf to word', images).pair).toBeUndefined()
  })

  it('names real tools and known kinds only', () => {
    for (const [tool, from, to] of CONVERSIONS) {
      expect(getTool(tool), tool).toBeDefined()
      for (const kind of `${from} ${to}`.split(' ')) expect(KINDS[kind], `${tool}: ${kind}`).toBeDefined()
    }
    for (const kind of Object.values(KINDS)) {
      if (kind.of) expect(KINDS[kind.of]).toBeDefined()
      for (const near of kind.near?.split(' ') ?? []) expect(KINDS[near]).toBeDefined()
    }
  })
})

describe('icons', () => {
  it('gives every tool one of its own', () => {
    const used = new Map<unknown, string>()
    for (const tool of tools) {
      const other = used.get(tool.icon)
      expect(other, `${tool.id} has the same icon as ${other}. Pick another from lucide.dev/icons.`).toBeUndefined()
      used.set(tool.icon, tool.id)
    }
  })

  it('leaves the star to Pin', () => {
    expect(tools.filter((tool) => tool.icon === Star)).toEqual([])
  })

  it('keeps a category and a tool from another category apart', () => {
    for (const [category, meta] of Object.entries(CATEGORY_META)) {
      for (const tool of tools) if (tool.icon === meta.icon) expect(tool.category, tool.id).toBe(category)
    }
  })
})
