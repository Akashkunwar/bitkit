type Segmenter = { segment: (text: string) => Iterable<{ segment: string }> }

function makeSegmenter(): Segmenter | null {
  const Ctor = (Intl as unknown as { Segmenter?: new (locale?: string, options?: object) => Segmenter }).Segmenter
  return Ctor ? new Ctor(undefined, { granularity: 'grapheme' }) : null
}

const segmenter = makeSegmenter()

/** Splits text into what a reader sees as single letters. Kept apart from pdfTextLayer.ts, which brings in pdf-lib. */
export function clusters(text: string): string[] {
  // Without a segmenter, marks and joined letters still stay with the letter before them.
  return segmenter
    ? [...segmenter.segment(text)].map((part) => part.segment)
    : (text.match(/\P{M}(?:[\p{M}\u200c\u200d]|(?<=[\u094d\u200d])\p{L})*|\p{M}+/gu) ?? [])
}
