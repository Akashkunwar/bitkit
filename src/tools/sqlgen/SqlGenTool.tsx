import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import {
  DIALECTS,
  inClause,
  inferColumns,
  insertSql,
  readSqlData,
  sqlType,
  SQLSERVER_MAX_ROWS,
  type Dialect,
} from '../../lib/sqlgen'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'
import { showNumber } from '../../lib/numberStyle'

const TABS = ['insert', 'in'] as const
type Tab = (typeof TABS)[number]

const SAMPLE = `id,name,email,joined,score,active
1,Asha Rao,asha@example.com,2025-04-01,92.5,true
2,Rohan O'Neil,rohan@example.com,2025-06-12,,false
3,Mei Chen,mei@example.com,2025-07-30,78,true`

const LIST_SAMPLE = `1001
1002
1003
1002
1004`

/** Very large pastes are refused so typing stays responsive. */
const MAX_INPUT_ROWS = 50_000

const DIALECT_IDS: readonly Dialect[] = ['postgres', 'mysql', 'sqlite', 'sqlserver']

function InsertTab({ input, setInput }: { input: string; setInput: (value: string) => void }) {
  const [dialect, setDialect] = useState<Dialect>('postgres')
  const [table, setTable] = useState('people')
  const [emptyAsNull, setEmptyAsNull] = useState(true)
  const [batch, setBatch] = useState<'single' | 'multi'>('multi')
  const [perStatement, setPerStatement] = useState('100')
  const [createTable, setCreateTable] = useState(true)
  useShareLink({
    dialect: [dialect, setDialect, DIALECT_IDS],
    table: [table, setTable],
    emptyAsNull: [emptyAsNull, setEmptyAsNull],
    batch: [batch, setBatch, ['single', 'multi']],
    perStatement: [perStatement, setPerStatement],
    createTable: [createTable, setCreateTable],
  })
  const { copied, copy } = useCopied()

  const result = useMemo(() => {
    try {
      const data = readSqlData(input)
      if (data.rows.length > MAX_INPUT_ROWS) {
        return {
          sql: '',
          columns: [],
          rows: 0,
          error: `That is ${showNumber(data.rows.length)} rows. The limit here is ${showNumber(MAX_INPUT_ROWS)}.`,
        }
      }
      const options = {
        table: table.trim() || 'my_table',
        dialect,
        emptyAsNull,
        rowsPerStatement: batch === 'single' ? 1 : Number(perStatement) || 100,
        createTable,
      }
      return { sql: insertSql(data, options), columns: inferColumns(data), rows: data.rows.length, error: null }
    } catch (err) {
      return { sql: '', columns: [], rows: 0, error: err instanceof Error ? err.message : 'Could not read that data.' }
    }
  }, [input, dialect, table, emptyAsNull, batch, perStatement, createTable])

  const tooMany = dialect === 'sqlserver' && batch === 'multi' && Number(perStatement) > SQLSERVER_MAX_ROWS

  return (
    <div className="split dev-split">
      <section className="panel">
        <label className="field">
          <span>CSV or JSON array</span>
          <textarea
            className="code-area"
            rows={10}
            value={input}
            spellCheck={false}
            onChange={(event) => setInput(event.target.value)}
          />
        </label>
        <p className="hint">CSV needs a header row. Commas, tabs, semicolons, and pipes are detected.</p>
        {result.error ? <ErrorText>{result.error}</ErrorText> : null}
        {result.columns.length ? (
          <div className="table-wrap sq-types">
            <table className="simple-table">
              <caption className="visually-hidden">Inferred column types</caption>
              <thead>
                <tr>
                  <th scope="col">Column</th>
                  <th scope="col">Type</th>
                  <th scope="col">Empty values</th>
                </tr>
              </thead>
              <tbody>
                {result.columns.map((column) => (
                  <tr key={column.name}>
                    <td>{column.name}</td>
                    <td>
                      <code>{sqlType(column, dialect)}</code>
                    </td>
                    <td>{column.nullable ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <label className="field sq-output">
          <span>SQL{result.rows ? ` · ${showNumber(result.rows)} rows` : ''}</span>
          <textarea className="code-area" rows={14} readOnly value={result.sql} spellCheck={false} />
        </label>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!result.sql}
            onClick={() => void copy(result.sql)}
          >
            {copied ? 'Copied' : 'Copy SQL'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!result.sql}
            onClick={() =>
              void downloadNamed(new Blob([result.sql], { type: 'application/sql' }), `${table.trim() || 'data'}.sql`)
            }
          >
            Download .sql
          </button>
        </div>
      </section>
      <aside className="panel">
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
        <label className="field">
          <span>Table name</span>
          <input
            className="text-input"
            value={table}
            spellCheck={false}
            onChange={(event) => setTable(event.target.value)}
          />
        </label>
        <Segmented
          label="Rows per statement"
          value={batch}
          onChange={setBatch}
          options={[
            { value: 'single', label: 'One' },
            { value: 'multi', label: 'Batched' },
          ]}
        />
        {batch === 'multi' ? (
          <label className="field">
            <span>Rows in each INSERT</span>
            <input
              className="text-input"
              inputMode="numeric"
              value={perStatement}
              onChange={(event) => setPerStatement(event.target.value.replace(/\D/g, ''))}
            />
          </label>
        ) : null}
        {tooMany ? (
          <p className="hint">SQL Server allows 1,000 rows in one VALUES list, so batches stop there.</p>
        ) : null}
        <label className="row dev-check sq-check">
          <input type="checkbox" checked={emptyAsNull} onChange={(event) => setEmptyAsNull(event.target.checked)} />
          Empty text cells become NULL
        </label>
        <label className="row dev-check sq-check">
          <input type="checkbox" checked={createTable} onChange={(event) => setCreateTable(event.target.checked)} />
          Add CREATE TABLE
        </label>
        <p className="hint">
          Empty cells in number, date, and true-or-false columns are always NULL. Codes with leading zeros, such as 007,
          stay text. Types are a guess from the values; check them before you run the script.
        </p>
      </aside>
    </div>
  )
}

function InTab() {
  const [list, setList] = useState(LIST_SAMPLE)
  const [column, setColumn] = useState('id')
  const [quote, setQuote] = useState<'auto' | 'always' | 'never'>('auto')
  const [dedupe, setDedupe] = useState(true)
  const [chunk, setChunk] = useState('1000')
  const [dialect, setDialect] = useState<Dialect>('postgres')
  useShareLink({
    list: [list, setList],
    column: [column, setColumn],
    quote: [quote, setQuote, ['auto', 'always', 'never']],
    dedupe: [dedupe, setDedupe],
    chunk: [chunk, setChunk],
    dialect: [dialect, setDialect, DIALECT_IDS],
  })
  const { copied, copy } = useCopied()
  const result = useMemo(
    () => inClause(list, { column, quote, dedupe, chunk: Number(chunk) || 1000, dialect }),
    [list, column, quote, dedupe, chunk, dialect],
  )
  return (
    <div className="split dev-split">
      <section className="panel">
        <label className="field">
          <span>Values</span>
          <textarea
            className="code-area"
            rows={10}
            value={list}
            spellCheck={false}
            onChange={(event) => setList(event.target.value)}
          />
        </label>
        <p className="hint">One per line, or separated by commas, tabs, or semicolons.</p>
        <p className="status-ok" aria-live="polite">
          {showNumber(result.count)} value{result.count === 1 ? '' : 's'}
          {result.duplicates ? ` · ${result.duplicates} duplicate${result.duplicates === 1 ? '' : 's'} removed` : ''}
          {result.chunks > 1 ? ` · ${result.chunks} lists` : ''}
          {result.count ? (result.quoted ? ' · quoted' : ' · not quoted') : ''}
        </p>
        <label className="field">
          <span>SQL</span>
          <textarea className="code-area" rows={10} readOnly value={result.sql} spellCheck={false} />
        </label>
        <button type="button" className="btn btn-primary" disabled={!result.sql} onClick={() => void copy(result.sql)}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </section>
      <aside className="panel">
        <label className="field">
          <span>Column (leave empty for bare lists)</span>
          <input
            className="text-input"
            value={column}
            spellCheck={false}
            onChange={(event) => setColumn(event.target.value)}
          />
        </label>
        <Segmented
          label="Quote values"
          value={quote}
          onChange={setQuote}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'always', label: 'Always' },
            { value: 'never', label: 'Never' },
          ]}
        />
        <label className="row dev-check sq-check">
          <input type="checkbox" checked={dedupe} onChange={(event) => setDedupe(event.target.checked)} />
          Remove duplicates
        </label>
        <label className="field">
          <span>Values per list</span>
          <input
            className="text-input"
            inputMode="numeric"
            value={chunk}
            onChange={(event) => setChunk(event.target.value.replace(/\D/g, ''))}
          />
        </label>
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
        <p className="hint">
          Auto quotes the list unless every value is a number. Long lists are split into groups joined with OR, since
          some databases cap an IN list at 1,000 items.
        </p>
      </aside>
    </div>
  )
}

export default function SqlGenTool() {
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'insert')
  const [input, setInput] = useState(SAMPLE)
  useDraft('sqlgen', input, setInput)
  useShareLink({ input: [input, setInput] })
  useHandoff((payload) => {
    if (payload.text) {
      setInput(payload.text)
      setTab('insert')
    } else if (payload.files?.[0]) {
      void payload.files[0].text().then((text) => {
        setInput(text)
        setTab('insert')
      })
    }
  })
  return (
    <ToolLayout title="SQL from data" lede="CSV or JSON to INSERT statements, CREATE TABLE, and an IN list.">
      <Segmented
        label="Make"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'insert', label: 'INSERT statements' },
          { value: 'in', label: 'IN list' },
        ]}
      />
      {tab === 'insert' ? <InsertTab input={input} setInput={setInput} /> : <InTab />}
    </ToolLayout>
  )
}
