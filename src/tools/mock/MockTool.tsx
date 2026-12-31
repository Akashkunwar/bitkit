import { useMemo, useState } from 'react'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { DIALECTS, type Dialect } from '../../lib/sqlgen'
import {
  FIELD_TYPES,
  formatRows,
  generateRows,
  MAX_ROWS,
  newField,
  presetFields,
  type FieldType,
  type MockField,
  type OutputFormat,
  type PhoneStyle,
  type PresetId,
} from '../../lib/mock'
import { useDraft } from '../../lib/drafts'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemoval } from '../../lib/useRemoval'
import { showNumber } from '../../lib/numberStyle'

const PREVIEW_ROWS = 50

const GROUPS = [...new Set(FIELD_TYPES.map((item) => item.group))]

const FORMAT_IDS: OutputFormat[] = ['json', 'csv', 'sql', 'ts']

const EXT: Record<OutputFormat, { ext: string; mime: string }> = {
  json: { ext: 'json', mime: 'application/json' },
  csv: { ext: 'csv', mime: 'text/csv' },
  sql: { ext: 'sql', mime: 'application/sql' },
  ts: { ext: 'ts', mime: 'text/plain' },
}

function freshSeed(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  return [...bytes]
    .map((b) => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 8)
}

function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === '' || value.trim() === '-') return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function FieldOptions({ field, onChange }: { field: MockField; onChange: (patch: Partial<MockField>) => void }) {
  const label = field.name || 'field'
  if (field.type === 'int' || field.type === 'decimal' || field.type === 'price') {
    const defaults = field.type === 'price' ? [99, 4999] : [0, 100]
    return (
      <>
        <label className="field">
          <span>Min</span>
          <input
            className="text-input"
            inputMode="decimal"
            aria-label={`${label} minimum`}
            defaultValue={field.min ?? defaults[0]}
            onChange={(event) => onChange({ min: numberOrUndefined(event.target.value) })}
          />
        </label>
        <label className="field">
          <span>Max</span>
          <input
            className="text-input"
            inputMode="decimal"
            aria-label={`${label} maximum`}
            defaultValue={field.max ?? defaults[1]}
            onChange={(event) => onChange({ max: numberOrUndefined(event.target.value) })}
          />
        </label>
        {field.type === 'decimal' ? (
          <label className="field">
            <span>Decimals</span>
            <input
              className="text-input"
              inputMode="numeric"
              aria-label={`${label} decimal places`}
              defaultValue={field.decimals ?? 2}
              onChange={(event) => onChange({ decimals: Math.min(10, Math.max(0, Number(event.target.value) || 0)) })}
            />
          </label>
        ) : null}
      </>
    )
  }
  if (field.type === 'date' || field.type === 'datetime') {
    return (
      <>
        <label className="field">
          <span>From</span>
          <DateField
            label={`${label} from`}
            value={field.from ?? '2023-01-01'}
            onChange={(from) => onChange({ from: from || undefined })}
          />
        </label>
        <label className="field">
          <span>To</span>
          <DateField
            label={`${label} to`}
            value={field.to ?? '2025-12-31'}
            onChange={(to) => onChange({ to: to || undefined })}
          />
        </label>
      </>
    )
  }
  if (field.type === 'status') {
    return (
      <label className="field mk-wide">
        <span>Values, comma separated</span>
        <input
          className="text-input"
          aria-label={`${label} values`}
          value={field.values ?? 'active, pending, inactive'}
          onChange={(event) => onChange({ values: event.target.value })}
        />
      </label>
    )
  }
  if (field.type === 'phone') {
    return (
      <label className="field">
        <span>Style</span>
        <select
          className="text-input"
          aria-label={`${label} phone style`}
          value={field.phone ?? 'in'}
          onChange={(event) => onChange({ phone: event.target.value as PhoneStyle })}
        >
          <option value="in">India +91</option>
          <option value="us">US +1</option>
          <option value="uk">UK +44</option>
          <option value="mixed">Mixed</option>
        </select>
      </label>
    )
  }
  if (field.type === 'sequence') {
    return (
      <label className="field">
        <span>Starts at</span>
        <input
          className="text-input"
          inputMode="numeric"
          aria-label={`${label} start`}
          defaultValue={field.start ?? 1}
          onChange={(event) => onChange({ start: Math.floor(Number(event.target.value) || 0) })}
        />
      </label>
    )
  }
  return null
}

export default function MockTool() {
  const takeOut = useRemoval()
  const [fields, setFields] = useState<MockField[]>(() => presetFields('users'))
  useDraft('mock', fields, setFields)
  const [count, setCount] = useState('100')
  const [seed, setSeed] = useState('bitkit')
  const [format, setFormat] = useQueryMode<OutputFormat>(FORMAT_IDS, 'json', 'format')
  const [table, setTable] = useState('users')
  const [dialect, setDialect] = useState<Dialect>('postgres')
  const { copied, copy } = useCopied()

  const rowCount = Math.min(MAX_ROWS, Math.max(0, Math.floor(Number(count) || 0)))

  const preview = useMemo(() => {
    if (!fields.length) return ''
    const rows = generateRows(fields, Math.min(rowCount, PREVIEW_ROWS), seed)
    return formatRows(rows, fields, format, { table, dialect })
  }, [fields, rowCount, seed, format, table, dialect])

  const full = () => formatRows(generateRows(fields, rowCount, seed), fields, format, { table, dialect })

  const loadPreset = (preset: PresetId) => {
    setFields(presetFields(preset))
    setTable(preset)
  }

  const update = (id: string, patch: Partial<MockField>) =>
    setFields((prev) => prev.map((field) => (field.id === id ? { ...field, ...patch } : field)))

  const move = (index: number, delta: number) =>
    setFields((prev) => {
      const next = [...prev]
      const target = index + delta
      if (target < 0 || target >= next.length) return prev
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })

  const names = fields.map((field) => field.name.trim() || field.type)
  const duplicate = names.find((name, i) => names.indexOf(name) !== i)

  return (
    <ToolLayout title="Mock data" lede="Made-up users, orders, and products as JSON, CSV, SQL, or TypeScript.">
      <div className="split dev-split">
        <section className="panel">
          <div className="panel-title mk-head">
            <h2>Fields</h2>
            <div className="row mk-presets">
              <span className="field-label" id="mk-presets">
                Start from
              </span>
              <div className="row" role="group" aria-labelledby="mk-presets">
                <button type="button" className="btn btn-sm" onClick={() => loadPreset('users')}>
                  Users
                </button>
                <button type="button" className="btn btn-sm" onClick={() => loadPreset('orders')}>
                  Orders
                </button>
                <button type="button" className="btn btn-sm" onClick={() => loadPreset('products')}>
                  Products
                </button>
              </div>
            </div>
          </div>
          <ol className="mk-fields">
            {fields.map((field, index) => (
              <li key={field.id} className="mk-field">
                <div className="mk-main">
                  <label className="field">
                    <span>Name</span>
                    <input
                      className="text-input"
                      value={field.name}
                      spellCheck={false}
                      onChange={(event) => update(field.id, { name: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Type</span>
                    <select
                      className="text-input"
                      value={field.type}
                      onChange={(event) => update(field.id, { type: event.target.value as FieldType })}
                    >
                      {GROUPS.map((group) => (
                        <optgroup key={group} label={group}>
                          {FIELD_TYPES.filter((item) => item.group === group).map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <FieldOptions key={field.type} field={field} onChange={(patch) => update(field.id, patch)} />
                </div>
                <div className="row mk-tools">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={index === 0}
                    aria-label={`Move ${field.name || 'field'} up`}
                    onClick={() => move(index, -1)}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={index === fields.length - 1}
                    aria-label={`Move ${field.name || 'field'} down`}
                    onClick={() => move(index, 1)}
                  >
                    Down
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Remove ${field.name || 'field'}`}
                    onClick={() =>
                      takeOut(
                        fields,
                        setFields,
                        fields.filter((item) => item.id !== field.id),
                        { name: field.name },
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="btn"
            onClick={() => setFields((prev) => [...prev, newField('sentence', `field_${prev.length + 1}`)])}
          >
            Add a field
          </button>
          {duplicate ? <ErrorText>Two fields are named {duplicate}. The later one wins.</ErrorText> : null}
        </section>

        <aside className="panel">
          <label className="field">
            <span>Rows (up to {showNumber(MAX_ROWS)})</span>
            <input
              className="text-input"
              inputMode="numeric"
              value={count}
              onChange={(event) => setCount(event.target.value.replace(/\D/g, '').slice(0, 5))}
            />
          </label>
          <div className="mk-seed">
            <label className="field">
              <span>Seed</span>
              <input
                className="text-input"
                value={seed}
                spellCheck={false}
                onChange={(event) => setSeed(event.target.value)}
              />
            </label>
            <button type="button" className="btn" onClick={() => setSeed(freshSeed())}>
              New seed
            </button>
          </div>
          <p className="hint">The same seed and fields always give the same rows.</p>
          <div className="dev-seg">
            <Segmented
              label="Format"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'json', label: 'JSON' },
                { value: 'csv', label: 'CSV' },
                { value: 'sql', label: 'SQL' },
                { value: 'ts', label: 'TypeScript' },
              ]}
            />
          </div>
          {format === 'sql' || format === 'ts' ? (
            <label className="field">
              <span>{format === 'sql' ? 'Table name' : 'Type name'}</span>
              <input
                className="text-input"
                value={table}
                spellCheck={false}
                onChange={(event) => setTable(event.target.value)}
              />
            </label>
          ) : null}
          {format === 'sql' ? (
            <label className="field">
              <span>Database</span>
              <select
                className="text-input"
                value={dialect}
                onChange={(event) => setDialect(event.target.value as Dialect)}
              >
                {DIALECTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="field">
            <span>
              Preview{rowCount > PREVIEW_ROWS ? ` · first ${PREVIEW_ROWS} of ${showNumber(rowCount)} rows` : ''}
            </span>
            <textarea className="code-area" rows={14} readOnly value={preview} spellCheck={false} />
          </label>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!fields.length || !rowCount}
              onClick={() => void copy(full())}
            >
              {copied ? 'Copied' : `Copy ${showNumber(rowCount)} rows`}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!fields.length || !rowCount}
              onClick={() =>
                void downloadNamed(
                  new Blob([full()], { type: EXT[format].mime }),
                  `${table.trim() || 'mock'}.${EXT[format].ext}`,
                )
              }
            >
              Download
            </button>
          </div>
          <p className="hint">
            Names, places, and companies are made up. Emails use example.com addresses, and US and UK phone numbers use
            ranges set aside for fiction.
          </p>
        </aside>
      </div>
    </ToolLayout>
  )
}
