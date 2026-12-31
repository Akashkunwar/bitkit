import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import type { Book } from '../../lib/readAloudFile'

type Props = { book: Book; part: number; onPart: (index: number) => void; onClose: () => void }

/** Which page or chapter is open. Reading goes on to the next one by itself. */
export function BookPanel({ book, part, onPart, onClose }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const pages = book.kind === 'pages'
  const name = (index: number) => {
    const { title, page } = book.parts[index]
    if (page) return L(`Page ${page}`, `पेज ${page}`)
    return title || L(`Part ${index + 1}`, `हिस्सा ${index + 1}`)
  }
  return (
    <div className="speech-book">
      <p className="speech-book-name">
        <BookOpen size={17} aria-hidden="true" />
        <strong>{book.name}</strong>
        <button
          type="button"
          className="icon-btn"
          aria-label={L('Close this file', 'यह फ़ाइल बंद करें')}
          title={L('Close this file', 'यह फ़ाइल बंद करें')}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </p>
      {book.parts.length > 1 ? (
        <div className="speech-parts">
          <button
            type="button"
            className="btn"
            disabled={part === 0}
            aria-label={pages ? L('Previous page', 'पिछला पेज') : L('Previous chapter', 'पिछला अध्याय')}
            onClick={() => onPart(part - 1)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <select
            className="text-input"
            aria-label={pages ? L('Page', 'पेज') : L('Chapter', 'अध्याय')}
            value={part}
            onChange={(event) => onPart(Number(event.target.value))}
          >
            {book.parts.map((_, index) => (
              <option key={index} value={index}>
                {name(index)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            disabled={part === book.parts.length - 1}
            aria-label={pages ? L('Next page', 'अगला पेज') : L('Next chapter', 'अगला अध्याय')}
            onClick={() => onPart(part + 1)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <p className="hint">
        {L(
          'BitKit remembers where you stop in this file, on this device only.',
          'आप इस फ़ाइल में जहाँ रुकते हैं, वह जगह BitKit इसी डिवाइस पर याद रखता है।',
        )}
      </p>
    </div>
  )
}
