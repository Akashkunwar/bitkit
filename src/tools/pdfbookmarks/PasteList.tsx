import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { useI18n } from '../../lib/i18n'
import { rowsFromText, type Row } from '../../lib/bookmarkRows'
import { plainDigits } from '../../lib/digits'

type Props = { onClose: () => void; onAdd: (rows: Row[]) => void }

const SAMPLE = '1 Start\t1\n1.1 Before you begin\t2\n2 Results\t7'

export function PasteList({ onClose, onAdd }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [text, setText] = useState('')
  const [start, setStart] = useState('1')
  const rows = rowsFromText(text)
  const shift = Number(plainDigits(start).trim())
  const badStart = !Number.isInteger(shift) || shift < 1

  return (
    <Dialog title={L('Paste a list of contents', 'विषय-सूची पेस्ट करें')} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          if (badStart || !rows.length) return
          onAdd(rows.map((row) => (row.page ? { ...row, page: String(Number(row.page) + shift - 1) } : row)))
          onClose()
        }}
      >
        <label className="field">
          <span>
            {L('One entry on each line, with its page at the end', 'हर पंक्ति में एक नाम, आख़िर में पेज नंबर')}
          </span>
          <textarea
            className="code-area"
            rows={8}
            data-autofocus
            value={text}
            placeholder={SAMPLE}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <p className="hint">
          {L(
            'Spaces in front of a line, or numbers such as 1.1, put it under the line above.',
            'पंक्ति से पहले ख़ाली जगह, या 1.1 जैसे नंबर, उसे ऊपर वाली पंक्ति के नीचे रखते हैं।',
          )}
        </p>
        <label className="field">
          <span>{L('Page 1 of the list is page … of the PDF', 'सूची का पेज 1, PDF का कौन-सा पेज है')}</span>
          <input
            className="text-input"
            inputMode="numeric"
            value={start}
            aria-invalid={badStart || undefined}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        {badStart ? (
          <p className="status-bad" role="alert">
            {L('Type a page number, such as 1.', 'पेज नंबर लिखें, जैसे 1।')}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={badStart || !rows.length}>
          {rows.length
            ? L(rows.length === 1 ? 'Add 1 bookmark' : `Add ${rows.length} bookmarks`, `${rows.length} बुकमार्क जोड़ें`)
            : L('Add bookmarks', 'बुकमार्क जोड़ें')}
        </button>
      </form>
    </Dialog>
  )
}
