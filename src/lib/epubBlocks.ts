/** A whole EPUB book as document blocks, with its headings, tables and pictures, and each part on a new page. */
import type { DocBlock } from './docBlocks'
import { pictureAddress } from './docPicture'
import type { ReadDocument } from './docxRead'
import { EpubError, parse, readPackage, resolvePath } from './epubText'
import { lose, OfficeError, type Lost } from './officeXml'
import { blocksFromHtml } from './pdf'
import { sanitizeHtml } from './markdown'
import { unzip } from './zipRead'

const TEXT = /(?:\.opf|\.ncx|\.x?html?|\.xml)$/i
const PICTURE = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i

/** The page as plain HTML with its pictures written into it. */
function pageHtml(source: string, path: string, picture: (path: string) => string | null, lost: Lost): string {
  const page = parse(source)
  for (const svg of page.querySelectorAll('svg')) {
    // Covers are often a picture inside a drawing, to make it fill the page.
    const held = svg.querySelector('image')
    const href = held?.getAttribute('xlink:href') ?? held?.getAttribute('href')
    if (!href) continue
    const image = page.createElement('img')
    image.setAttribute('src', href)
    svg.replaceWith(image)
  }
  for (const image of page.querySelectorAll('img')) {
    const from = image.getAttribute('src') ?? ''
    if (from.startsWith('data:')) continue
    const web = /^(?:https?:)?\/\//i.test(from)
    const found = web ? null : picture(resolvePath(path, from))
    if (found) image.setAttribute('src', found)
    else {
      lose(lost, web ? 'webPictures' : 'pictures')
      image.removeAttribute('src')
    }
  }
  for (const link of page.querySelectorAll('a[href]')) {
    // A raised note number would otherwise run into the word before it.
    if (!/noteref/.test(`${link.getAttribute('epub:type')} ${link.getAttribute('role')}`)) continue
    const mark = (link.textContent ?? '').trim()
    if (!/^[\p{L}\p{N}*]{1,4}$/u.test(mark)) continue
    link.textContent = `[${mark}]`
    const [file, id] = (link.getAttribute('href') ?? '').split('#')
    const note = id && !file ? page.getElementById(id) : null
    const words = note?.querySelector('p, div') ?? note
    if (words && !(words.textContent ?? '').trim().replace(/^[[(]/, '').startsWith(mark)) words.prepend(`[${mark}] `)
  }
  for (const gone of page.querySelectorAll('audio, video')) {
    lose(lost, 'media')
    gone.remove()
  }
  return (page.body ?? page.documentElement).innerHTML
}

export async function readEpub(bytes: Uint8Array): Promise<ReadDocument> {
  const texts = new Map<string, string>()
  const pictures = new Map<string, Uint8Array>()
  for (const { name, data } of await unzip(bytes, (path) => TEXT.test(path) || PICTURE.test(path))) {
    if (PICTURE.test(name)) pictures.set(name, data)
    else texts.set(name, new TextDecoder().decode(data))
  }
  let book: ReturnType<typeof readPackage>
  try {
    book = readPackage(texts)
  } catch (error) {
    if (!(error instanceof EpubError)) throw error
    if (error.code === 'locked') {
      throw new OfficeError(
        'This book has copy protection, so only the app it was bought for can open it.',
        'इस किताब पर कॉपी सुरक्षा है, इसलिए इसे सिर्फ़ वही ऐप खोल सकता है जिसके लिए यह ख़रीदी गई थी।',
      )
    }
    throw new OfficeError(
      'This book is damaged or is not an EPUB, so it could not be read. Try to download it again.',
      'यह किताब ख़राब है या EPUB नहीं है, इसलिए पढ़ी नहीं जा सकी। इसे फिर से डाउनलोड करके देखें।',
    )
  }
  const lost: Lost = {}
  const blocks: DocBlock[] = []
  for (const path of book.order) {
    const source = texts.get(path)
    if (!source) continue
    const address = (at: string) => {
      const data = pictures.get(at)
      return data ? pictureAddress(data) : null
    }
    const part = blocksFromHtml(sanitizeHtml(pageHtml(source, path, address, lost)))
    // A line between two scenes is not the end of a page.
    const own = part.filter((block) => block.kind !== 'break')
    if (!own.length) continue
    if (blocks.length) blocks.push({ kind: 'break' })
    blocks.push(...own)
  }
  return { blocks, lost }
}
