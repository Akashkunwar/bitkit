import { useState } from 'react'
import { downloadNamed } from '../lib/download'
import { useI18n } from '../lib/i18n'
import { loadPdfLib } from '../lib/pdfLib'
import { LABEL_PAGE, labelGrid, type PageSize } from '../lib/labelSheet'
import { ErrorText } from './ErrorText'

type Props = {
  /** Used once per cell when the list below is empty. */
  sample: string
  /** One for each cell. The box to type a list in is then left out. */
  values?: string[]
  renderPng: (value: string) => Promise<Blob>
}

/**
 * A printable page of codes. One value per line, or leave the list empty
 * to repeat the code that is already on screen.
 */
export function LabelSheet({ sample, values: given, renderPng }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [lines, setLines] = useState('')
  const [cols, setCols] = useState(3)
  const [rows, setRows] = useState(8)
  const [page, setPage] = useState<PageSize>('a4')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const download = async () => {
    const typed = lines
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const repeated = sample.trim() ? Array.from({ length: cols * rows }, () => sample.trim()) : []
    const values = given?.length ? given : typed.length ? typed : repeated
    if (!values.length) {
      setError(
        L(
          'Enter a value, or fill the list with one code per line.',
          'एक कोड लिखें, या सूची में हर लाइन पर एक कोड भरें।',
        ),
      )
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { PDFDocument } = await loadPdfLib()
      const pdf = await PDFDocument.create()
      const cells = labelGrid({ page, cols, rows })
      const size = LABEL_PAGE[page]
      for (let start = 0; start < values.length; start += cells.length) {
        const slice = values.slice(start, start + cells.length)
        const sheet = pdf.addPage([size.width, size.height])
        for (let index = 0; index < slice.length; index += 1) {
          const blob = await renderPng(slice[index])
          if (blob.type && blob.type !== 'image/png') {
            throw new Error('Label images have to be PNG so the sheet can embed them.')
          }
          const bytes = new Uint8Array(await blob.arrayBuffer())
          const image = await pdf.embedPng(bytes)
          const cell = cells[index]
          const scale = Math.min((cell.width - 8) / image.width, (cell.height - 8) / image.height)
          const w = image.width * scale
          const h = image.height * scale
          sheet.drawImage(image, {
            x: cell.x + (cell.width - w) / 2,
            y: cell.y + (cell.height - h) / 2,
            width: w,
            height: h,
          })
        }
      }
      const bytes = await pdf.save()
      await downloadNamed(new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' }), 'labels.pdf')
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Could not make the label sheet.', 'लेबल का पेज नहीं बन सका।'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="label-sheet">
      <summary>{L('Print a label sheet', 'लेबल का पेज छापें')}</summary>
      {given ? null : (
        <>
          <p className="hint">
            {L(
              'One code per line. Leave it empty to fill the page with the code above.',
              'हर लाइन पर एक कोड। ऊपर वाले कोड से पूरा पेज भरने के लिए इसे ख़ाली छोड़ें।',
            )}
          </p>
          <label className="field">
            <span>{L('Codes', 'कोड')}</span>
            <textarea
              className="code-area"
              rows={5}
              value={lines}
              placeholder={sample || L('One code per line', 'हर लाइन पर एक कोड')}
              onChange={(event) => setLines(event.target.value)}
            />
          </label>
        </>
      )}
      <div className="row">
        <label className="field" style={{ flex: 1 }}>
          <span>{L('Columns', 'कॉलम')}</span>
          <input
            className="text-input"
            type="number"
            min={1}
            max={8}
            value={cols}
            onChange={(event) => setCols(Number(event.target.value) || 1)}
          />
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span>{L('Rows', 'पंक्तियाँ')}</span>
          <input
            className="text-input"
            type="number"
            min={1}
            max={12}
            value={rows}
            onChange={(event) => setRows(Number(event.target.value) || 1)}
          />
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span>{L('Page', 'पेज')}</span>
          <select className="text-input" value={page} onChange={(event) => setPage(event.target.value as PageSize)}>
            <option value="a4">A4</option>
            <option value="letter">{L('Letter', 'लेटर')}</option>
          </select>
        </label>
      </div>
      <button type="button" className="btn" disabled={busy} onClick={() => void download()}>
        {busy ? L('Making the PDF…', 'PDF बन रही है…') : L('Download label PDF', 'लेबल की PDF डाउनलोड करें')}
      </button>
      <ErrorText>{error}</ErrorText>
    </details>
  )
}
