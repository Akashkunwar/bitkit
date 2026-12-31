import { describe, expect, it } from 'vitest'
import { tapWords, touchWords } from '../lib/touchWords'

describe('words for a finger', () => {
  it.each([
    ['Drop an image, or paste.', 'Choose an image.'],
    ['Drop a screenshot, or paste it', 'Choose a screenshot'],
    ['Drop files here, or choose a folder.', 'Choose files, or choose a folder.'],
    ['Drop your PDFs here', 'Choose your PDFs'],
    ['Drop .enc files to open, or paste.', 'Choose .enc files to open.'],
    ['Drop 2–4 photos.', 'Choose 2–4 photos.'],
    ['Paste works too.', ''],
    ['Choose images, or paste from the clipboard', 'Choose images'],
    ['Choose or paste a photo.', 'Choose a photo.'],
    ['Or drop a file to hash.', 'Or choose a file to hash.'],
    ['Paste or drop another', 'Choose another'],
    ['Drop a screenshot, then click a pixel.', 'Choose a screenshot, then tap a pixel.'],
    ['Choose or drop a PDF, then press Merge.', 'Choose a PDF, then press Merge.'],
  ])('%s', (from, to) => expect(touchWords(from, 'en')).toBe(to))

  it.each([
    'Funnel drop-off, click-through rate and click to lead %',
    'Write or paste the words, one on each row.',
    'Paste some text or add a file to convert.',
    'Prices drop in May.',
    'Drag tables, drop shadows and bombs.',
    'Reapply the latest stash and drop it.',
  ])('leaves "%s" alone', (text) => expect(touchWords(text, 'en')).toBe(text))

  it.each([
    ['फ़ाइलें यहाँ छोड़ें या पेस्ट करें।', 'फ़ाइलें चुनें।'],
    ['ऑडियो या वीडियो फ़ाइल यहाँ डालें।', 'ऑडियो या वीडियो फ़ाइल चुनें।'],
    ['तस्वीर पर क्लिक करें।', 'तस्वीर पर टैप करें।'],
  ])('%s', (from, to) => expect(touchWords(from, 'hi')).toBe(to))
})

describe('sentences that need their own rules', () => {
  it('uses the English rules for English left on a Hindi page', () => {
    expect(touchWords('Drop a PDF here', 'hi')).toBe('Choose a PDF')
  })

  it('says choose for a drop later in the sentence', () => {
    expect(touchWords('Choose Encrypt and drop your files.', 'en')).toBe('Choose Encrypt and choose your files.')
  })

  it.each([
    ['Click a crossing to place a stone.', 'Tap a crossing to place a stone.'],
    ['Press Space, click or tap to drop the slab.', 'Tap to drop the slab.'],
    ['Drag a card, or click it and then click where it goes.', 'Drag a card, or tap it and then tap where it goes.'],
    [
      'Double-click a card to send it home, and press H for a hint.',
      'Double-tap a card to send it home, and press H for a hint.',
    ],
  ])('how to play: %s', (from, to) => expect(tapWords(from, 'en')).toBe(to))
})
