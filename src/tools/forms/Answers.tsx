import { useEffect, useRef, useState } from 'react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { uniqueName } from '../../lib/folder'
import {
  columnNames,
  copyName,
  FormValuesError,
  readValues,
  valuesToCsv,
  valuesToJson,
  type FormValues,
} from '../../lib/formValues'
import { useI18n } from '../../lib/i18n'
import { zipBlob } from '../../lib/imagePixels'
import { refusedValues, type FormFieldView } from '../../lib/pdfFormField'
import type { OpenForm } from './FillForm'
import { reasonText } from './words'

type Props = {
  form: OpenForm
  fields: FormFieldView[]
  values: FormValues
  flatten: boolean
  onValues: (change: (values: FormValues) => FormValues) => void
}

/** More than this is a wall of text. */
const SHOWN = 20

/** Answers in and out as a file, and one filled copy for each line of a sheet. */
export function Answers({ form, fields, values, flatten, onValues }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [sheet, setSheet] = useState<{ name: string; rows: FormValues[] } | null>(null)
  const [by, setBy] = useState('')
  const [unknown, setUnknown] = useState<string[]>([])
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const run = useRef<AbortController | null>(null)
  useEffect(() => () => run.current?.abort(), [])
  useEffect(() => {
    run.current?.abort()
    setSheet(null)
    setUnknown([])
    setDone(null)
    setError(null)
  }, [form])

  const base = form.name.replace(/\.pdf$/i, '')
  const names = columnNames(fields)
  const textFields = fields.filter(({ type, secret }) => type === 'text' && !secret)
  const save = (text: string, type: string, ending: string) =>
    void downloadNamed(new Blob([text], { type }), `${base}-answers.${ending}`)

  const read = async (file: File) => {
    setError(null)
    setDone(null)
    setSheet(null)
    setUnknown([])
    try {
      const found = readValues(await file.text(), fields)
      setUnknown(found.unknown)
      if (found.rows.length > 1) {
        setSheet({ name: file.name, rows: found.rows })
        const first = textFields.find(({ name }) => found.rows.every((row) => row[name]))
        setBy(first?.name ?? '')
        return
      }
      const [row] = found.rows
      onValues((all) => ({ ...all, ...row }))
      const count = Object.keys(row).length
      setDone(
        count === 1 ? L('Put in 1 answer.', '1 जवाब भरा गया।') : L(`Put in ${count} answers.`, `${count} जवाब भरे गए।`),
      )
    } catch (err) {
      const code = err instanceof FormValuesError ? err.code : null
      setError(
        code === 'unknown'
          ? L(
              'No column in this file has the name of a field of this form. Save the answers as CSV first to see the names.',
              'इस फ़ाइल के किसी कॉलम का नाम इस फ़ॉर्म के खाने से नहीं मिलता। नाम देखने के लिए पहले जवाब CSV में सेव करें।',
            )
          : code === 'json'
            ? L('This JSON file is damaged.', 'यह JSON फ़ाइल ख़राब है।')
            : code === 'empty'
              ? L('There are no answers in this file.', 'इस फ़ाइल में कोई जवाब नहीं है।')
              : L('This file could not be read.', 'यह फ़ाइल पढ़ी नहीं जा सकी।'),
      )
    }
  }

  const rows = sheet?.rows ?? []
  const problems = rows.flatMap((row, i) =>
    refusedValues(fields, { ...values, ...row }).map((item) => ({ ...item, row: i + 1 })),
  )

  const makeCopies = async () => {
    const control = new AbortController()
    run.current = control
    setError(null)
    setDone(null)
    setAt(0)
    try {
      const { fillForm } = await import('../../lib/pdfForm')
      const used = new Set<string>()
      const entries: { name: string; data: Uint8Array }[] = []
      for (const [i, row] of rows.entries()) {
        const data = await fillForm(form.bytes, { ...values, ...row }, { flatten })
        // Filling is one long step for the browser, so Stop gets its turn here.
        await new Promise((next) => setTimeout(next, 0))
        if (control.signal.aborted) return
        entries.push({ name: uniqueName(copyName(row[by] ?? '', `${base} ${i + 1}`), used), data })
        setAt(i + 1)
      }
      const zip = zipBlob(entries)
      setAt(null)
      setDone(L(`${entries.length} filled copies are ready.`, `${entries.length} भरी हुई कॉपियाँ तैयार हैं।`))
      await downloadNamed(zip, `${base}-copies.zip`)
    } catch (err) {
      if (!control.signal.aborted) setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (run.current === control) {
        run.current = null
        setAt(null)
      }
    }
  }

  return (
    <details className="frm-answers">
      <summary>{L('Answers as a file, and many copies', 'जवाबों की फ़ाइल, और कई कॉपियाँ')}</summary>
      <p className="hint">
        {L(
          'Save the answers as CSV and open the file in a spreadsheet. Each line you add there makes one filled PDF. Empty cells take the answer from the form here.',
          'जवाब CSV में सेव करें और स्प्रेडशीट में खोलें। वहाँ जोड़ी गई हर लाइन से एक भरी हुई PDF बनेगी। ख़ाली सेल में यहाँ के फ़ॉर्म का जवाब आएगा।',
        )}
      </p>
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={() => save(valuesToCsv(fields, values), 'text/csv;charset=utf-8', 'csv')}
        >
          {L('Save answers as CSV', 'जवाब CSV में सेव करें')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => save(valuesToJson(fields, values), 'application/json', 'json')}
        >
          {L('Save as JSON', 'JSON में सेव करें')}
        </button>
      </div>
      <DropZone
        compact
        sample={false}
        accept=".csv,.tsv,.json,text/csv,application/json"
        label={L('Open answers (CSV or JSON)', 'जवाब खोलें (CSV या JSON)')}
        onFiles={(files) => files[0] && void read(files[0])}
      />
      <ErrorText>{error}</ErrorText>
      <StatusText>{done}</StatusText>
      {unknown.length ? (
        <p className="hint">
          {L('Columns that fit no field were left out:', 'जो कॉलम किसी खाने से नहीं मिले, वे छोड़े गए:')}{' '}
          {unknown.join(', ')}
        </p>
      ) : null}
      {sheet ? (
        <div className="frm-copies">
          <p>
            <strong>{sheet.name}</strong>: {L(`${rows.length} copies`, `${rows.length} कॉपियाँ`)}
          </p>
          <label className="field">
            <span>{L('Name each file after', 'हर फ़ाइल का नाम')}</span>
            <select value={by} onChange={(event) => setBy(event.target.value)}>
              <option value="">{L('A number', 'क्रम संख्या')}</option>
              {textFields.map(({ name }) => (
                <option key={name} value={name}>
                  {names.get(name)}
                </option>
              ))}
            </select>
          </label>
          {problems.length ? (
            <div className="banner warn" role="alert">
              <p>
                {L(
                  'These answers cannot go into the PDF and will be left out:',
                  'ये जवाब PDF में नहीं जा सकते और छोड़ दिए जाएँगे:',
                )}
              </p>
              <ul className="frm-problems">
                {problems.slice(0, SHOWN).map((item) => (
                  <li key={`${item.row}:${item.name}`}>
                    <span>
                      {L(`Copy ${item.row}`, `कॉपी ${item.row}`)}, {item.label}: {reasonText(item, L)}
                    </span>
                  </li>
                ))}
              </ul>
              {problems.length > SHOWN ? (
                <p>{L(`And ${problems.length - SHOWN} more.`, `और ${problems.length - SHOWN}।`)}</p>
              ) : null}
            </div>
          ) : null}
          {at === null ? (
            <button type="button" className="btn btn-primary" onClick={() => void makeCopies()}>
              {L(`Make ${rows.length} filled PDFs`, `${rows.length} भरी हुई PDF बनाएँ`)}
            </button>
          ) : (
            <JobProgress
              label={L(
                `Filling copy ${Math.min(at + 1, rows.length)} of ${rows.length}`,
                `${rows.length} में से कॉपी ${Math.min(at + 1, rows.length)} भरी जा रही है`,
              )}
              value={at / rows.length}
              onStop={() => run.current?.abort()}
            />
          )}
        </div>
      ) : null}
    </details>
  )
}
