import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { FileArchive } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { LabelSheet } from '../../components/LabelSheet'
import { Segmented } from '../../components/Segmented'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { uniqueName } from '../../lib/folder'
import { useI18n } from '../../lib/i18n'
import { svgToPng, svgUrl } from '../../lib/qrImage'
import {
  codeFileName,
  codeRows,
  fitsInCode,
  guessColumn,
  guessHeading,
  guessKind,
  isBareSite,
  MOST_CODES,
  readTable,
  type CodeRow,
  type ListKind,
} from '../../lib/qrList'
import { tableFromFile } from '../../lib/table'
import { readText } from '../../lib/textEncoding'
import { useRemoval } from '../../lib/useRemoval'
import { zipStore, type ZipEntry } from '../../lib/zip'
import { DesignPanel } from './DesignPanel'
import type { QrStyle } from './useQrDesign'

/** Drawing hundreds of codes at every key press would stall a phone. */
const SHOWN = 24

type Choices = {
  kind?: ListKind
  column?: number
  nameColumn?: number
  heading?: boolean
  caption?: boolean
  links: boolean
  format: 'png' | 'svg'
}
const START: Choices = { links: true, format: 'png' }

/** A field of a CSV line, in quotes when it needs them. */
const csvCell = (cell: string) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)

type Props = { text: string; onText: (change: (current: string) => string) => void; style: QrStyle }

/** One code for each line of a list or each row of a table, saved together. */
export function ManyCodes({ text, onText, style }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const { design, level } = style
  const [choices, setChoices] = useState<Choices>(START)
  const choose = (change: Partial<Choices>) => setChoices((current) => ({ ...current, ...change }))
  const [fileProblem, setFileProblem] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [saved, setSaved] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const run = useRef<AbortController | null>(null)
  useEffect(() => () => run.current?.abort(), [])

  // What the tool guessed counts until the visitor chooses.
  const list = useDeferredValue(text)
  const kind = choices.kind ?? guessKind(list)
  const table = useMemo(() => (kind === 'table' ? readTable(list) : []), [kind, list])
  const width = table[0]?.length ?? 0
  const column = Math.min(choices.column ?? guessColumn(table), Math.max(0, width - 1))
  const heading = choices.heading ?? guessHeading(table, column)
  const firstOther = width > 1 ? (column === 0 ? 1 : 0) : -1
  const nameColumn = choices.nameColumn !== undefined && choices.nameColumn < width ? choices.nameColumn : firstOther
  const caption = choices.caption ?? (kind === 'table' && nameColumn >= 0)

  const all = useMemo(
    () => codeRows(list, { kind, column, nameColumn, heading, links: choices.links }),
    [list, kind, column, nameColumn, heading, choices.links],
  )
  const bareSites = useMemo(
    () => codeRows(list, { kind, column, nameColumn, heading, links: false }).some((row) => isBareSite(row.payload)),
    [list, kind, column, nameColumn, heading],
  )
  const { good, tooLong } = useMemo(() => {
    const good: CodeRow[] = []
    const tooLong: CodeRow[] = []
    for (const row of all.slice(0, MOST_CODES)) (fitsInCode(row.payload, level) ? good : tooLong).push(row)
    return { good, tooLong }
  }, [all, level])

  const previews = useDeferredValue(
    useMemo(
      () =>
        good
          .slice(0, SHOWN)
          .map((row) => ({ name: row.name, src: svgUrl(style.draw(row.payload, caption ? row.name : '')) })),
      [good, caption, style],
    ),
  )

  useEffect(() => setSaved(null), [good, caption, design, choices.format])

  const columnName = (index: number) => {
    const first = table[0]?.[index] ?? ''
    const short = first.length > 28 ? `${first.slice(0, 27)}…` : first
    return heading && short ? short : L(`Column ${index + 1}`, `कॉलम ${index + 1}`) + (short ? ` (${short})` : '')
  }

  const openFile = async (file: File | undefined) => {
    if (!file) return
    setFileProblem(false)
    try {
      let content: string
      if (/\.xlsx$/i.test(file.name)) {
        const { headers, rows } = await tableFromFile(file)
        content = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')
      } else {
        content = (await readText(file)).text
      }
      if (!content.trim()) return setFileProblem(true)
      onText(() => content.trim())
      setChoices(({ links, format }) => ({
        links,
        format,
        kind: /\.(csv|tsv|xlsx)$/i.test(file.name) ? 'table' : undefined,
      }))
    } catch {
      setFileProblem(true)
    }
  }

  const save = async () => {
    if (!good.length || run.current) return
    const job = new AbortController()
    run.current = job
    setFailed(false)
    setSaved(null)
    setProgress({ done: 0, total: good.length })
    try {
      const used = new Set<string>()
      const entries: ZipEntry[] = []
      for (const [index, row] of good.entries()) {
        const svg = style.draw(row.payload, caption ? row.name : '')
        const data =
          choices.format === 'svg'
            ? new TextEncoder().encode(svg)
            : new Uint8Array(await (await svgToPng(svg, design.size)).arrayBuffer())
        entries.push({ name: uniqueName(`${codeFileName(row.name)}.${choices.format}`, used), data })
        // SVG needs no waiting, so the page would not get a turn to draw or to hear Stop.
        if (choices.format === 'svg' && index % 20 === 19) await new Promise((next) => setTimeout(next))
        if (job.signal.aborted) return
        setProgress({ done: index + 1, total: good.length })
      }
      const zip = zipStore(entries)
      setProgress(null)
      setSaved(entries.length)
      await downloadNamed(new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }), 'qr-codes.zip')
    } catch {
      if (!job.signal.aborted) setFailed(true)
    } finally {
      if (run.current === job) {
        run.current = null
        setProgress(null)
      }
    }
  }

  const stop = () => {
    run.current?.abort()
    run.current = null
    setProgress(null)
  }

  const count = (n: number) => L(`${n} ${n === 1 ? 'code' : 'codes'}`, `${n} कोड`)

  return (
    <div className="split">
      <section className="panel">
        <label className="field">
          <span>{L('Your list', 'आपकी सूची')}</span>
          <textarea
            className="code-area"
            rows={8}
            value={text}
            placeholder={L(
              'example.com/table-1\nexample.com/table-2\n\nor with names:\nTable 1,example.com/table-1',
              'example.com/table-1\nexample.com/table-2\n\nया नाम के साथ:\nटेबल 1,example.com/table-1',
            )}
            spellCheck={false}
            onChange={(e) => {
              const next = e.target.value
              onText(() => next)
            }}
          />
        </label>
        <DropZone
          compact
          sample={false}
          camera={false}
          accept=".csv,.tsv,.txt,.xlsx"
          label={L('Or open a CSV, Excel or text file', 'या CSV, Excel या टेक्स्ट फ़ाइल खोलें')}
          onFiles={(files) => void openFile(files[0])}
        />
        {fileProblem ? (
          <ErrorText>
            {L(
              'That file could not be read as a list. Save it as CSV and try again.',
              'यह फ़ाइल सूची की तरह नहीं पढ़ी जा सकी। इसे CSV में सहेजकर फिर कोशिश करें।',
            )}
          </ErrorText>
        ) : null}

        {list.trim() ? (
          <div className="qr-many-options">
            <Segmented
              block
              label={L('How to read it', 'इसे कैसे पढ़ें')}
              value={kind}
              options={[
                { value: 'lines', label: L('One code per line', 'हर लाइन एक कोड') },
                { value: 'table', label: L('Table with columns', 'कॉलम वाली तालिका') },
              ]}
              onChange={(next) => choose({ kind: next })}
            />
            {kind === 'table' ? (
              <>
                <div className="form-grid">
                  <label className="field">
                    <span>{L('Code holds', 'कोड में क्या हो')}</span>
                    <select
                      className="text-input"
                      value={column}
                      onChange={(e) => choose({ column: Number(e.target.value) })}
                    >
                      {Array.from({ length: width }, (_, index) => (
                        <option key={index} value={index}>
                          {columnName(index)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{L('Name of each file', 'हर फ़ाइल का नाम')}</span>
                    <select
                      className="text-input"
                      value={nameColumn}
                      onChange={(e) => choose({ nameColumn: Number(e.target.value) })}
                    >
                      <option value={-1}>{L('Same as the code', 'कोड वाला ही')}</option>
                      {Array.from({ length: width }, (_, index) => (
                        <option key={index} value={index}>
                          {columnName(index)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="switch qr-switch">
                  <input type="checkbox" checked={heading} onChange={(e) => choose({ heading: e.target.checked })} />
                  {L('The first line is a heading', 'पहली लाइन शीर्षक है')}
                </label>
              </>
            ) : null}
            <label className="switch qr-switch">
              <input type="checkbox" checked={caption} onChange={(e) => choose({ caption: e.target.checked })} />
              {L('Write the name under each code', 'हर कोड के नीचे नाम लिखें')}
            </label>
            {bareSites ? (
              <label className="switch qr-switch">
                <input type="checkbox" checked={choices.links} onChange={(e) => choose({ links: e.target.checked })} />
                {L('Add https:// to web addresses', 'वेब पतों में https:// जोड़ें')}
              </label>
            ) : null}
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                const before = choices
                takeOut(text, onText, '', {
                  label: L('Cleared the list', 'सूची साफ़ की गई'),
                  restore: () => setChoices(before),
                })
                setChoices(({ links, format }) => ({ links, format }))
              }}
            >
              {L('Clear the list', 'सूची साफ़ करें')}
            </button>
          </div>
        ) : null}

        {tooLong.length ? (
          <ErrorText>
            {L(
              `${tooLong.length === 1 ? '1 line is' : `${tooLong.length} lines are`} too long for a QR code and left out: `,
              `${tooLong.length} लाइन QR कोड के लिए बहुत लंबी है, इसलिए छोड़ी गई: `,
            )}
            {tooLong
              .slice(0, 3)
              .map((row) => `${row.name.slice(0, 40)}${row.name.length > 40 ? '…' : ''}`)
              .join(', ')}
          </ErrorText>
        ) : null}
        {all.length > MOST_CODES ? (
          <ErrorText>
            {L(
              `Only the first ${MOST_CODES} of ${all.length} are used. Make the rest in a second go.`,
              `${all.length} में से सिर्फ़ पहले ${MOST_CODES} लिए गए हैं। बाकी दूसरी बार में बनाएँ।`,
            )}
          </ErrorText>
        ) : null}

        <p className="hint" role="status">
          {good.length
            ? good.length > SHOWN
              ? L(
                  `${count(good.length)}. The first ${SHOWN} are shown.`,
                  `${count(good.length)}। पहले ${SHOWN} यहाँ दिख रहे हैं।`,
                )
              : count(good.length)
            : L('Paste a list to see the codes here.', 'सूची पेस्ट करें, कोड यहाँ दिखेंगे।')}
        </p>
        {previews.length ? (
          <ul className="qr-many">
            {previews.map((item, index) => (
              <li key={index}>
                <img
                  src={item.src}
                  data-clear={design.transparent || undefined}
                  alt={L(`QR code for ${item.name}`, `${item.name} का QR कोड`)}
                />
                {caption ? null : <span>{item.name}</span>}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <aside className="panel">
        <Segmented
          block
          label={L('Save each code as', 'हर कोड किस रूप में')}
          value={choices.format}
          options={[
            { value: 'png', label: `PNG (${design.size} px)` },
            { value: 'svg', label: 'SVG' },
          ]}
          onChange={(format) => choose({ format })}
        />
        {progress ? (
          <JobProgress
            label={L(
              `Making code ${progress.done} of ${progress.total}`,
              `${progress.total} में से ${progress.done} कोड`,
            )}
            value={progress.done / progress.total}
            onStop={stop}
          />
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-lg btn-block qr-save"
            disabled={!good.length}
            onClick={() => void save()}
          >
            <FileArchive size={18} aria-hidden="true" />
            {good.length
              ? L(`Save ${count(good.length)} as a ZIP`, `${count(good.length)} ZIP में सहेजें`)
              : L('Save as a ZIP', 'ZIP में सहेजें')}
          </button>
        )}
        <StatusText>
          {saved
            ? L(`${count(saved)} in one ZIP file, ready to save.`, `${count(saved)} एक ZIP फ़ाइल में तैयार।`)
            : null}
        </StatusText>
        {failed ? (
          <ErrorText>
            {L(
              'The pictures could not be made. Try a smaller PNG size, or SVG.',
              'तस्वीरें नहीं बन सकीं। PNG का आकार छोटा करें, या SVG चुनें।',
            )}
          </ErrorText>
        ) : null}
        {good.length ? (
          <div className="qr-print">
            <LabelSheet
              sample=""
              values={good.map((_, index) => String(index))}
              renderPng={(at) => {
                const row = good[Number(at)]
                return svgToPng(style.draw(row.payload, caption ? row.name : ''), 512)
              }}
            />
          </div>
        ) : null}
        <DesignPanel style={style} />
      </aside>
    </div>
  )
}
