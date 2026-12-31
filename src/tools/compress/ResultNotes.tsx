import { Link } from 'react-router-dom'
import { formatBytes } from '../../lib/format'
import type { CompressResult, EncodeMime } from '../../lib/image/compress'
import { useI18n } from '../../lib/i18n'
import { FORMAT_LABELS, type Extra } from './shared'

type Props = {
  file: File
  /** The picture moves, and only its first frame can be kept. */
  moves: boolean
  result?: CompressResult & { asked: EncodeMime }
  disabled: boolean
  redo: (extra: Extra) => void
}

const size = ({ width, height }: { width: number; height: number }) => `${width} × ${height}`

/** What happened to one picture that its owner should know, and what else can be done about it. */
export function ResultNotes({ file, moves, result, disabled, redo }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const notes: { text: string; bad?: boolean }[] = []
  const offers: { label: string; extra: Extra }[] = []

  if (result) {
    const made = FORMAT_LABELS[result.blob.type]
    const asked = FORMAT_LABELS[result.asked]
    const isPng = result.blob.type === 'image/png'
    if (result.instead) {
      notes.push({
        text: L(
          `This browser cannot make ${FORMAT_LABELS[result.instead]}, so it was saved as ${made}.`,
          `यह ब्राउज़र ${FORMAT_LABELS[result.instead]} नहीं बना सकता, इसलिए ${made} में सेव की गई।`,
        ),
        bad: true,
      })
    }
    if (!result.withinLimit) {
      notes.push({
        text: result.cutFrom
          ? L('Still over the limit, even with fewer pixels.', 'पिक्सेल घटाने पर भी सीमा से ऊपर है।')
          : L(`Still over the limit at ${size(result)} pixels.`, `${size(result)} पिक्सेल पर अब भी सीमा से ऊपर है।`),
        bad: true,
      })
      if (isPng) {
        offers.push({ label: L('Save as JPEG', 'JPEG में सेव करें'), extra: { mime: 'image/jpeg' } })
        offers.push({ label: L('Save as WebP', 'WebP में सेव करें'), extra: { mime: 'image/webp' } })
      }
      if (!result.cutFrom) {
        offers.push({ label: L('Use fewer pixels', 'पिक्सेल घटाएँ'), extra: { mime: result.asked, cutPixels: true } })
      }
    } else if (result.cutFrom) {
      const left = (result.width * result.height) / (result.cutFrom.width * result.cutFrom.height)
      const share = left < 0.01 ? L('Under 1%', '1% से कम') : `${Math.round(left * 100)}%`
      notes.push({
        text: L(
          `To fit the limit, it went from ${size(result.cutFrom)} to ${size(result)} pixels. ${share} of the pixels are left.`,
          `सीमा में लाने के लिए ${size(result.cutFrom)} से ${size(result)} पिक्सेल की गई। ${share} पिक्सेल बचे हैं।`,
        ),
        bad: left < 0.5,
      })
      if (isPng) offers.push({ label: L('Save as JPEG instead', 'JPEG में सेव करें'), extra: { mime: 'image/jpeg' } })
    }
    if (result.keptOver !== undefined) {
      const other = result.blob.type !== result.asked
      notes.push({
        text: other
          ? L(
              `Kept as ${made}, because a ${asked} would be bigger (${formatBytes(result.keptOver)}).`,
              `${made} ही रखी गई, क्योंकि ${asked} ज़्यादा बड़ी बनती (${formatBytes(result.keptOver)})।`,
            )
          : L(
              'Already well compressed, so the original picture was kept, without any hidden tags.',
              'पहले से अच्छी तरह कंप्रेस है, इसलिए मूल तस्वीर ही रखी गई, बिना छिपे टैग के।',
            ),
      })
      if (other) {
        offers.push({
          label: L(`Make a ${asked} anyway`, `फिर भी ${asked} बनाएँ`),
          extra: { mime: result.asked, neverGrow: false },
        })
      }
    } else if (result.blob.size > file.size && result.withinLimit && !result.filler) {
      notes.push({
        text: L(
          'Bigger than the original, because of the size or format you chose.',
          'चुने गए आकार या फ़ॉर्मैट की वजह से यह मूल फ़ाइल से बड़ी है।',
        ),
      })
    }
    if (result.filler) {
      notes.push({
        text: L(
          'Filled up with empty data to reach the smallest size. The picture does not change.',
          'सबसे छोटी सीमा तक पहुँचाने के लिए खाली डेटा जोड़ा गया। तस्वीर नहीं बदलती।',
        ),
      })
    }
    if (result.tooSmall) {
      notes.push({
        text: L(
          'Smaller than the smallest size the form takes. Save it as JPEG instead.',
          'फ़ॉर्म की सबसे छोटी सीमा से भी छोटी है। JPEG में सेव करें।',
        ),
        bad: true,
      })
      offers.push({ label: L('Save as JPEG', 'JPEG में सेव करें'), extra: { mime: 'image/jpeg' } })
    }
  }
  const stopped = result ? result.stopped : moves
  if (!notes.length && !offers.length && !stopped) return null

  return (
    <>
      {notes.map(({ text, bad }) => (
        <span key={text} className={bad ? 'file-row-meta cmp-note cmp-warn' : 'file-row-meta cmp-note'}>
          {text}
        </span>
      ))}
      {stopped ? (
        <span className="file-row-meta cmp-note cmp-warn">
          {result
            ? L('It no longer moves: only the first picture was kept. ', 'यह अब नहीं चलती: सिर्फ़ पहली तस्वीर रखी गई। ')
            : L(
                'This one moves. Only its first picture will be kept. ',
                'यह चलती तस्वीर है। सिर्फ़ इसकी पहली तस्वीर रहेगी। ',
              )}
          <Link to={/gif$/.test(file.type) ? '/gif-editor' : '/gif-maker'}>
            {/gif$/.test(file.type)
              ? L('Make a GIF smaller and keep it moving', 'GIF को चलता रखकर छोटा करें')
              : L('Keep it moving in the GIF maker', 'GIF मेकर में इसे चलता रखें')}
          </Link>
        </span>
      ) : null}
      {offers.length ? (
        <span className="cmp-offers">
          {offers.map(({ label, extra }) => (
            <button key={label} type="button" className="btn btn-sm" disabled={disabled} onClick={() => redo(extra)}>
              {label}
            </button>
          ))}
        </span>
      ) : null}
    </>
  )
}
