/** Says in plain words what a file has that did not come along. */
import type { Lost, LostKind } from './officeXml'

type Words = { en: (n: number) => string; hi: (n: number) => string }

const some = (one: string, many: string) => (n: number) => (n === 1 ? one : `${n} ${many}`)

const WORDS: Record<LostKind, Words> = {
  pictures: {
    en: some('One picture is of a kind browsers cannot show.', 'pictures are of a kind browsers cannot show.'),
    hi: (n) => `${n} तस्वीर ऐसे रूप में है जिसे ब्राउज़र नहीं दिखा सकता।`,
  },
  webPictures: {
    en: some(
      'One picture is not in the file, only its address, so it is left out.',
      'pictures are not in the file, only their addresses, so they are left out.',
    ),
    hi: (n) => `${n} तस्वीर फ़ाइल में नहीं है, सिर्फ़ उसका पता है, इसलिए वह छूट गई।`,
  },
  charts: {
    en: some('One chart could not be drawn.', 'charts could not be drawn.'),
    hi: (n) => `${n} चार्ट नहीं बन सका।`,
  },
  chartsRedrawn: {
    en: some(
      'One chart is drawn again from its numbers, in a simpler style.',
      'charts are drawn again from their numbers, in a simpler style.',
    ),
    hi: (n) => `${n} चार्ट अपने आँकड़ों से फिर से, सादे रूप में बनाया गया है।`,
  },
  diagrams: {
    en: some('One diagram could not be drawn.', 'diagrams could not be drawn.'),
    hi: (n) => `${n} डायग्राम नहीं बन सका।`,
  },
  drawings: {
    en: some('One drawing is left out.', 'drawings are left out.'),
    hi: (n) => `${n} रेखाचित्र छूट गया।`,
  },
  shapes: {
    en: some('One rare shape is drawn as a plain box.', 'rare shapes are drawn as plain boxes.'),
    hi: (n) => `${n} अनोखी आकृति सादे डिब्बे के रूप में बनी है।`,
  },
  media: {
    en: some('One film or sound shows only as a still picture.', 'films or sounds show only as still pictures.'),
    hi: (n) => `${n} वीडियो या आवाज़ की जगह सिर्फ़ ठहरी तस्वीर है।`,
  },
  headers: {
    en: () => 'The text at the top and foot of each page is left out. You can type your own.',
    hi: () => 'हर पन्ने के ऊपर और नीचे का टेक्स्ट छूट गया है। आप अपना लिख सकते हैं।',
  },
  comments: {
    en: some('A comment is left out.', 'comments are left out.'),
    hi: (n) => `${n} टिप्पणी छूट गई।`,
  },
  notes: {
    en: some('Speaker notes on one slide are left out.', 'slides have speaker notes, which are left out.'),
    hi: (n) => `${n} स्लाइड के वक्ता नोट्स छूट गए।`,
  },
  attachments: {
    en: some('One attached file is only named, not included.', 'attached files are only named, not included.'),
    hi: (n) => `${n} जुड़ी फ़ाइल का सिर्फ़ नाम है, फ़ाइल नहीं।`,
  },
  hiddenSheets: {
    en: some('One hidden sheet is left out.', 'hidden sheets are left out.'),
    hi: (n) => `${n} छिपी शीट छोड़ दी गई।`,
  },
  hiddenCells: {
    en: some(
      'One sheet has hidden rows or columns, which are left out.',
      'sheets have hidden rows or columns, which are left out.',
    ),
    hi: (n) => `${n} शीट में छिपी पंक्तियाँ या कॉलम हैं, जो छोड़ दिए गए।`,
  },
  formulas: {
    en: some(
      'One sum has no answer saved in the file, so its cell is empty. Open the file in a spreadsheet program, save it there, and use that file.',
      'sums have no answer saved in the file, so their cells are empty. Open the file in a spreadsheet program, save it there, and use that file.',
    ),
    hi: (n) =>
      `${n} फ़ॉर्मूले का जवाब फ़ाइल में सेव नहीं है, इसलिए वह सेल ख़ाली है। फ़ाइल को Excel जैसे किसी प्रोग्राम में खोलकर सेव करें और वही फ़ाइल डालें।`,
  },
  hiddenSlides: {
    en: some('One hidden slide is left out.', 'hidden slides are left out.'),
    hi: (n) => `${n} छिपी स्लाइड छोड़ दी गई।`,
  },
}

/** `leaveOut` holds the kinds that are there after all, as on pages that look like the file. */
export function lostNotes(lost: Lost, language: 'en' | 'hi', leaveOut: LostKind[] = []): string[] {
  return (Object.keys(WORDS) as LostKind[])
    .filter((kind) => lost[kind] && !leaveOut.includes(kind))
    .map((kind) => WORDS[kind][language](lost[kind]!))
}
