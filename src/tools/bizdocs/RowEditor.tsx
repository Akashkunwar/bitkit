import { useRef } from 'react'
import { DateField } from '../../components/DateField'
import { useRemoval } from '../../lib/useRemoval'

type Col<T> = {
  key: keyof T & string
  label: string
  type?: 'text' | 'number' | 'date'
  /** Suggestions shown as a datalist. */
  options?: string[]
  width?: string
}

type Props<T extends { id: string }> = {
  caption: string
  rows: T[]
  cols: Col<T>[]
  onChange: (rows: T[]) => void
  make: () => T
  addLabel?: string
}

/** An editable grid of rows, used for line items, challan lines, expenses and hours. */
export function RowEditor<T extends { id: string }>({ caption, rows, cols, onChange, make, addLabel }: Props<T>) {
  const takeOut = useRemoval()
  const latest = useRef(rows)
  latest.current = rows
  const set = (id: string, key: keyof T, value: string | number) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, [key]: value } : row)))
  const listId = (key: string) => `bzd-list-${caption.replace(/\W+/g, '-').toLowerCase()}-${key}`

  return (
    <>
      <p className="field-label">{caption}</p>
      <div className="table-wrap bzd-grid">
        <table className="data-table">
          <thead>
            <tr>
              {cols.map((col) => (
                <th key={col.key} style={col.width ? { width: col.width } : undefined}>
                  {col.label}
                </th>
              ))}
              <th aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id}>
                {cols.map((col) => {
                  const value = row[col.key]
                  const label = `${col.label}, row ${index + 1}`
                  return (
                    <td key={col.key}>
                      {col.type === 'number' ? (
                        <input
                          className="grid-input"
                          type="number"
                          step="any"
                          aria-label={label}
                          value={typeof value === 'number' ? value : 0}
                          onChange={(e) => set(row.id, col.key, Number(e.target.value) || 0)}
                        />
                      ) : col.type === 'date' ? (
                        <DateField
                          label={label}
                          value={typeof value === 'string' ? value : ''}
                          onChange={(next) => set(row.id, col.key, next)}
                        />
                      ) : (
                        <input
                          className="grid-input"
                          type="text"
                          aria-label={label}
                          list={col.options ? listId(col.key) : undefined}
                          value={typeof value === 'string' ? value : ''}
                          onChange={(e) => set(row.id, col.key, e.target.value)}
                        />
                      )}
                    </td>
                  )
                })}
                <td>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-label={`Remove row ${index + 1}`}
                    onClick={() =>
                      takeOut(
                        rows,
                        (change) => onChange(change(latest.current)),
                        rows.filter((r) => r.id !== row.id),
                      )
                    }
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cols
        .filter((col) => col.options)
        .map((col) => (
          <datalist key={col.key} id={listId(col.key)}>
            {col.options?.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        ))}
      <div className="row bzd-add">
        <button type="button" className="btn" onClick={() => onChange([...rows, make()])}>
          {addLabel ?? 'Add row'}
        </button>
      </div>
    </>
  )
}
