import { useState } from 'react'
import { Copy, Download } from 'lucide-react'
import { serializeDelimited } from '../../lib/csvKit'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import type { Money } from './money'

export type Column = { label: string; /** Amounts are written in the currency, words as they are. */ money?: boolean }
export type Cell = string | number

/** A table this long is drawn in pieces, so a hundred years of months cannot slow the page. */
const AT_ONCE = 120

type Props = {
  title: string
  columns: Column[]
  rows: Cell[][]
  money: Money
  /** Name of the CSV file, without its ending. */
  fileName: string
  open?: boolean
}

/** A schedule that folds away, with every row in the copy and in the CSV file. */
export function ScheduleTable({ title, columns, rows, money, fileName, open }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const [shown, setShown] = useState(AT_ONCE)

  /** Plain numbers, so a spreadsheet can add them up. */
  const grid = (): string[][] => [
    columns.map(({ label }) => label),
    ...rows.map((row) =>
      row.map((cell, i) => (columns[i].money && typeof cell === 'number' ? cell.toFixed(2) : String(cell))),
    ),
  ]

  return (
    <>
      <details className="finance-schedule" open={open}>
        <summary>{title}</summary>
        <div className="table-wrap" tabIndex={0} role="group" aria-label={title}>
          <table className="simple-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.label} scope="col" className={column.money ? 'num' : undefined}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, shown).map((row, at) => (
                <tr key={at}>
                  {row.map((cell, i) =>
                    columns[i].money ? (
                      <td key={i} className="num">
                        {typeof cell === 'number' ? money.show(cell) : cell}
                      </td>
                    ) : (
                      <td key={i}>{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > shown ? (
          <button type="button" className="btn" onClick={() => setShown(shown + AT_ONCE)}>
            {L(`Show more (${rows.length - shown} left)`, `और दिखाएँ (${rows.length - shown} बाकी)`)}
          </button>
        ) : null}
      </details>
      <div className="row finance-out">
        <button
          type="button"
          className="btn"
          onClick={() => void copy(serializeDelimited(grid(), { delimiter: '\t' }), 'table')}
        >
          <Copy size={16} aria-hidden="true" />
          {copied === 'table' ? L('Copied', 'कॉपी हो गया') : L('Copy table', 'सूची कॉपी करें')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            void downloadNamed(
              // Without the mark at the start Excel does not read the Hindi.
              new Blob([serializeDelimited(grid(), { bom: true })], { type: 'text/csv;charset=utf-8' }),
              `${fileName}.csv`,
            )
          }
        >
          <Download size={16} aria-hidden="true" />
          {L('Download CSV', 'CSV डाउनलोड करें')}
        </button>
      </div>
    </>
  )
}
