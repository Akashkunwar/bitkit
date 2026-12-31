import { useId, useMemo, useState, type SetStateAction } from 'react'
import { useLocation } from 'react-router-dom'
import { Check, Copy } from 'lucide-react'
import type { Formula, FormulaResult } from '../lib/formula'
import { copyableValue, samplesOf } from '../lib/formula'
import { useI18n } from '../lib/i18n'
import { useDraft } from '../lib/drafts'
import { useNumberStyle } from '../lib/numberStyle'
import { useShareLink } from '../lib/shareLink'
import { useCopied } from '../lib/useCopied'
import { useQueryMode } from '../lib/useQueryMode'
import { announce } from '../lib/announce'
import { DateField } from './DateField'
import { ErrorText } from './ErrorText'
import { Signed } from './SignButton'
import './formulaDesk.css'

type Props = { formulas: Formula[] }

/**
 * Shared calculator chrome: pick a formula, fill its fields, read the results.
 * Draws its own panel; inside another panel it stays flat.
 */
export function FormulaDesk({ formulas }: Props) {
  const uid = useId()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [id, setId] = useQueryMode<string>(
    formulas.map((item) => item.id),
    formulas[0].id,
  )
  const formula = formulas.find((item) => item.id === id) ?? formulas[0]
  const samples = useMemo(() => samplesOf(formula), [formula])
  // What was typed belongs to one calculator; another one starts from its own example.
  const [typed, setTyped] = useState<{ id: string; raw: Record<string, string> } | null>(null)
  const raw = typed?.id === formula.id ? typed.raw : samples
  const setRaw = (next: SetStateAction<Record<string, string>>) =>
    setTyped((current) => {
      const before = current?.id === formula.id ? current.raw : samples
      return { id: formula.id, raw: typeof next === 'function' ? next(before) : next }
    })

  const { pathname } = useLocation()
  useShareLink({ values: [raw, (values: Record<string, string>) => setTyped({ id: formula.id, raw: values })] })
  useDraft(`desk:${pathname}`, typed, (kept) => {
    if (kept && formulas.some((item) => item.id === kept.id)) setId(kept.id)
    setTyped(kept)
  })

  const style = useNumberStyle()
  const result = useMemo(() => {
    try {
      return { rows: formula.run(raw) as FormulaResult[], error: null as string | null }
    } catch (err) {
      return { rows: [], error: err instanceof Error ? err.message : '' }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the results are written in the chosen number style
  }, [formula, raw, style])

  const { copied, copy } = useCopied(1600)
  const [refused, setRefused] = useState(false)
  const copyResult = async (text: string, key: string) => {
    const done = await copy(text, key)
    setRefused(!done)
    if (done) announce(L('Copied', 'कॉपी हो गया'))
  }
  const everything = () => result.rows.map((row) => `${row.label}: ${row.value.includes('\n') ? '\n' : ''}${row.value}`)

  return (
    <div className="formula-desk panel">
      <label className="field">
        <span>{L('Calculator', 'कैलकुलेटर')}</span>
        <select className="text-input" value={formula.id} onChange={(event) => setId(event.target.value)}>
          {formulas.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">{formula.hint}</p>
      <div className="formula-fields">
        {formula.fields.map((field) =>
          field.date && !field.options && !field.area ? (
            <div className="field" key={field.id}>
              <span id={`${uid}-${field.id}`}>{field.label}</span>
              <DateField
                labelId={`${uid}-${field.id}`}
                value={raw[field.id] ?? ''}
                onChange={(value) => setRaw((prev) => ({ ...prev, [field.id]: value }))}
              />
            </div>
          ) : field.signed ? (
            <div className="field" key={field.id}>
              <label className="field-label" htmlFor={`${uid}-${field.id}`}>
                {field.label}
              </label>
              <Signed
                label={field.label}
                value={raw[field.id] ?? ''}
                onChange={(value) => setRaw((prev) => ({ ...prev, [field.id]: value }))}
              >
                <input
                  id={`${uid}-${field.id}`}
                  className="text-input"
                  type="text"
                  inputMode="decimal"
                  value={raw[field.id] ?? ''}
                  onChange={(event) => setRaw((prev) => ({ ...prev, [field.id]: event.target.value }))}
                />
              </Signed>
            </div>
          ) : (
            <label className={field.area ? 'field is-area' : 'field'} key={field.id}>
              <span>{field.label}</span>
              {field.options ? (
                <select
                  className="text-input"
                  value={raw[field.id] ?? field.options[0]?.value ?? ''}
                  onChange={(event) => setRaw((prev) => ({ ...prev, [field.id]: event.target.value }))}
                >
                  {field.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : field.area ? (
                <textarea
                  className="text-input"
                  rows={6}
                  value={raw[field.id] ?? ''}
                  onChange={(event) => setRaw((prev) => ({ ...prev, [field.id]: event.target.value }))}
                />
              ) : (
                <input
                  className="text-input"
                  type="text"
                  inputMode={field.text ? 'text' : 'decimal'}
                  {...(field.text && { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false })}
                  list={field.suggest ? `${uid}-${field.id}-list` : undefined}
                  value={raw[field.id] ?? ''}
                  onChange={(event) => setRaw((prev) => ({ ...prev, [field.id]: event.target.value }))}
                />
              )}
              {field.suggest ? (
                <datalist id={`${uid}-${field.id}-list`}>
                  {field.suggest.map((word) => (
                    <option key={word} value={word} />
                  ))}
                </datalist>
              ) : null}
            </label>
          ),
        )}
      </div>
      {result.error !== null ? (
        <ErrorText>{result.error || L('Could not work that out.', 'इसका हिसाब नहीं लग सका।')}</ErrorText>
      ) : (
        <>
          <div className="stat-grid formula-results">
            {result.rows.map((row, index) => {
              const key = `${formula.id}-${index}`
              const done = copied === key
              const long = row.value.includes('\n')
              return (
                <div
                  className="stat"
                  key={`${row.label}-${index}`}
                  data-long={row.value.length > 9 || undefined}
                  data-lines={long || undefined}
                >
                  <span className="stat-label">{row.label}</span>
                  <span className="stat-value" dir={long ? 'auto' : undefined}>
                    {row.value}
                  </span>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm btn-ghost formula-copy"
                    aria-label={done ? L('Copied', 'कॉपी हो गया') : L(`Copy ${row.label}`, `${row.label} कॉपी करें`)}
                    title={done ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
                    onClick={() => void copyResult(copyableValue(row), key)}
                  >
                    {done ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  </button>
                </div>
              )
            })}
          </div>
          {result.rows.length > 1 ? (
            <div className="row">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copyResult(everything().join('\n'), 'everything')}
              >
                {copied === 'everything' ? (
                  <Check size={15} aria-hidden="true" />
                ) : (
                  <Copy size={15} aria-hidden="true" />
                )}
                {copied === 'everything' ? L('Copied', 'कॉपी हो गया') : L('Copy all results', 'सब जवाब कॉपी करें')}
              </button>
            </div>
          ) : null}
          {refused ? (
            <ErrorText>
              {L(
                'This browser did not let us copy. Select the result and copy it yourself.',
                'इस ब्राउज़र ने कॉपी नहीं करने दिया। जवाब चुनकर ख़ुद कॉपी करें।',
              )}
            </ErrorText>
          ) : null}
        </>
      )}
    </div>
  )
}
