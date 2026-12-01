import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import {
  addLineNumbers,
  curlQuotes,
  doubledWords,
  EXTRACT_TARGETS,
  extractTarget,
  fancyToPlain,
  listToCsv,
  listToText,
  overusedWords,
  REDACT_TARGETS,
  redact,
  removeLineNumbers,
  repeatedPhrases,
  shuffleLines,
  straightenQuotes,
  summarize,
  type ExtractTarget,
  type MaskStyle,
  type RedactTarget,
} from '../../lib/extract'

type Mode = 'extract' | 'redact' | 'clean' | 'repeats'
type CleanOp = 'straight' | 'curly' | 'number' | 'unnumber' | 'shuffle' | 'plain'

const SAMPLE = `Launch day! Thanks @asha_r and @ravi.k for the the help. #Launch #भारत #smallbusiness
Orders up 18.5% this week: ₹1,25,000 from 342 customers, refunds -₹2,400.
Call +91 98765 43210 or 022 2345 6789, US support (415) 555-0123.
Write to hello@example.com or visit https://example.com/launch.
Card on file 4111 1111 1111 1111, PAN ABCDE1234F, IFSC HDFC0001234.
The new plan is simple. The new plan is fair. We think the new plan works.`

const MASKS: { value: MaskStyle; label: string }[] = [
  { value: 'label', label: '[EMAIL] labels' },
  { value: 'redacted', label: '[REDACTED]' },
  { value: 'block', label: 'Blocks ████' },
  { value: 'partial', label: 'Keep last 4' },
]

const CLEAN_OPS: { value: CleanOp; label: string; hint: string }[] = [
  {
    value: 'straight',
    label: 'Smart quotes to straight',
    hint: 'Curly quotes become " and \', dashes become - and --, … becomes ...',
  },
  {
    value: 'curly',
    label: 'Straight quotes to smart',
    hint: 'Quotes curl by position, -- becomes an em dash, a spaced - becomes an en dash.',
  },
  { value: 'number', label: 'Add line numbers', hint: 'Numbers each line with your start, separator and padding.' },
  {
    value: 'unnumber',
    label: 'Remove line numbers',
    hint: 'Strips a leading number and its separator (1. 1) 1: 1|) from every line.',
  },
  {
    value: 'shuffle',
    label: 'Shuffle lines',
    hint: 'A fair shuffle using the browser’s cryptographic random numbers.',
  },
  {
    value: 'plain',
    label: 'Fancy text to plain',
    hint: 'Turns 𝐛𝐨𝐥𝐝, 𝓈𝒸𝓇𝒾𝓅𝓉, ｆｕｌｌｗｉｄｔｈ, Ⓒⓘⓡⓒⓛⓔⓓ, sᴍᴀʟʟ ᴄᴀᴘs and uʍop ǝpısdn text back into plain letters.',
  },
]

export default function ExtractTool() {
  const [mode, setMode] = useState<Mode>('extract')
  const [text, setText] = useState(SAMPLE)
  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
  })
  return (
    <ToolLayout
      title="Extract & clean"
      lede="Pull hashtags, mentions, phones, and numbers; redact, straighten quotes, and find repeats."
    >
      <label className="field">
        <span>Text</span>
        <textarea className="code-area ext-input" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <Segmented
        label="Task"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'extract', label: 'Extract' },
          { value: 'redact', label: 'Redact' },
          { value: 'clean', label: 'Clean' },
          { value: 'repeats', label: 'Repeats' },
        ]}
      />
      {mode === 'extract' ? <Extract text={text} /> : null}
      {mode === 'redact' ? <Redact text={text} /> : null}
      {mode === 'clean' ? <Clean text={text} onUse={setText} /> : null}
      {mode === 'repeats' ? <Repeats text={text} /> : null}
    </ToolLayout>
  )
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function Extract({ text }: { text: string }) {
  const [target, setTarget] = useState<ExtractTarget>('hashtags')
  const [unique, setUnique] = useState(true)
  const [sort, setSort] = useState(false)
  const [counts, setCounts] = useState(true)
  const { copied, copy } = useCopied()

  const found = useMemo(() => extractTarget(text, target), [text, target])
  const rows = useMemo(() => summarize(found, { unique, sort }), [found, unique, sort])
  const hasParsed = rows.some((row) => row.parsed != null)
  const hasKind = rows.some((row) => row.kind != null)
  const showCounts = counts && unique

  return (
    <section className="ext-section" aria-labelledby="ext-extract">
      <h2 id="ext-extract" className="visually-hidden">
        Extract
      </h2>
      <label className="field">
        <span>Find</span>
        <select className="text-input" value={target} onChange={(e) => setTarget(e.target.value as ExtractTarget)}>
          {EXTRACT_TARGETS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {target === 'phones' ? (
        <p className="hint">
          Matches international numbers with a + or 00, Indian mobiles (10 digits, with or without +91 or 0) and US
          formats such as (415) 555-0123. The parsed column is E.164.
        </p>
      ) : null}
      {target === 'numbers' ? (
        <p className="hint">
          Reads 1,234.5 and 1,00,000 groupings, signs, currency symbols and %. European 1.234,5 is not read.
        </p>
      ) : null}
      <div className="row ext-switches">
        <Switch label="Unique" checked={unique} onChange={setUnique} />
        <Switch label="Sort" checked={sort} onChange={setSort} />
        <Switch label="Counts" checked={counts} onChange={setCounts} />
      </div>
      <p className="hint" aria-live="polite">
        {found.length.toLocaleString('en-US')} found
        {unique ? `, ${rows.length.toLocaleString('en-US')} unique` : ''}.
      </p>
      {rows.length ? (
        <>
          <div className="table-wrap ext-table">
            <table className="simple-table">
              <caption className="visually-hidden">Extracted items</caption>
              <thead>
                <tr>
                  <th scope="col">Value</th>
                  {hasParsed ? <th scope="col">{target === 'phones' ? 'E.164' : 'Parsed'}</th> : null}
                  {hasKind ? <th scope="col">{target === 'phones' ? 'Region' : 'Unit'}</th> : null}
                  {showCounts ? (
                    <th scope="col" className="num">
                      Count
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 1000).map((row, i) => (
                  <tr key={`${row.value}-${i}`}>
                    <td>{row.value}</td>
                    {hasParsed ? <td>{row.parsed ?? ''}</td> : null}
                    {hasKind ? <td>{row.kind ?? ''}</td> : null}
                    {showCounts ? <td className="num">{row.count}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 1000 ? <p className="hint">Showing the first 1,000. Copy and downloads include all.</p> : null}
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(listToText(rows, showCounts))}>
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void downloadNamed(new Blob([listToText(rows, showCounts)], { type: 'text/plain' }), `${target}.txt`)
              }
            >
              Download .txt
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void downloadNamed(new Blob([listToCsv(rows, showCounts)], { type: 'text/csv' }), `${target}.csv`)
              }
            >
              Download .csv
            </button>
          </div>
        </>
      ) : (
        <p className="hint">Nothing of that kind in the text.</p>
      )}
    </section>
  )
}

function Redact({ text }: { text: string }) {
  const [targets, setTargets] = useState<RedactTarget[]>(['email', 'phone', 'card', 'ip', 'aadhaar', 'pan', 'ifsc'])
  const [style, setStyle] = useState<MaskStyle>('label')
  const [checksum, setChecksum] = useState(true)
  const [words, setWords] = useState('')
  const [patterns, setPatterns] = useState('')
  const { copied, copy } = useCopied()

  const custom = Boolean(words.trim() || patterns.trim())
  const result = useMemo(
    () =>
      redact(text, {
        targets: custom ? [...targets, 'custom'] : targets,
        style,
        aadhaarChecksum: checksum,
        words,
        patterns,
      }),
    [text, targets, style, checksum, words, patterns, custom],
  )
  const total = Object.values(result.counts).reduce((sum, n) => sum + (n ?? 0), 0)

  return (
    <section className="ext-section" aria-labelledby="ext-redact">
      <h2 id="ext-redact" className="visually-hidden">
        Redact
      </h2>
      <fieldset className="ext-fieldset">
        <legend>Redact</legend>
        {REDACT_TARGETS.filter((t) => t.id !== 'custom').map((t) => (
          <Switch
            key={t.id}
            label={t.label}
            checked={targets.includes(t.id)}
            onChange={(on) => setTargets((prev) => (on ? [...prev, t.id] : prev.filter((x) => x !== t.id)))}
          />
        ))}
      </fieldset>
      <div className="row ext-switches">
        <Switch label="Aadhaar must pass its Verhoeff check" checked={checksum} onChange={setChecksum} />
      </div>
      <div className="split">
        <label className="field">
          <span>Custom words or phrases</span>
          <textarea
            className="text-input"
            rows={3}
            placeholder="One per line or comma-separated"
            value={words}
            onChange={(e) => setWords(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Custom regular expressions</span>
          <textarea
            className="text-input"
            rows={3}
            placeholder="One per line, e.g. INV-\d{6}"
            value={patterns}
            onChange={(e) => setPatterns(e.target.value)}
          />
        </label>
      </div>
      <Segmented label="Mask" value={style} onChange={setStyle} options={MASKS} />
      <p className="hint">
        Card numbers must pass the Luhn check. Patterns catch common formats, so read the result before you share it.
      </p>
      {result.error ? (
        <p className="status-bad" role="alert">
          {result.error}
        </p>
      ) : null}
      <div className="pill-row" aria-live="polite">
        <span className="pill">
          <strong>{total}</strong> redacted
        </span>
        {REDACT_TARGETS.filter((t) => result.counts[t.id]).map((t) => (
          <span className="pill" key={t.id}>
            {t.label} <strong>{result.counts[t.id]}</strong>
          </span>
        ))}
      </div>
      <label className="field">
        <span>Redacted text</span>
        <textarea className="code-area ext-output" rows={8} readOnly value={result.text} />
      </label>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => void copy(result.text)}>
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => void downloadNamed(new Blob([result.text], { type: 'text/plain' }), 'redacted.txt')}
        >
          Download .txt
        </button>
      </div>
    </section>
  )
}

function Clean({ text, onUse }: { text: string; onUse: (value: string) => void }) {
  const [op, setOp] = useState<CleanOp>('straight')
  const [start, setStart] = useState('1')
  const [sep, setSep] = useState('. ')
  const [pad, setPad] = useState(true)
  const [skipBlank, setSkipBlank] = useState(false)
  const [round, setRound] = useState(0)
  const { copied, copy } = useCopied()

  const output = useMemo(() => {
    switch (op) {
      case 'straight':
        return straightenQuotes(text)
      case 'curly':
        return curlQuotes(text)
      case 'number':
        return addLineNumbers(text, { start: Number(start) || 0, separator: sep, pad, skipBlank })
      case 'unnumber':
        return removeLineNumbers(text)
      case 'shuffle':
        // `round` re-runs the shuffle when the button is pressed.
        return round >= 0 ? shuffleLines(text) : text
      case 'plain':
        return fancyToPlain(text)
    }
  }, [op, text, start, sep, pad, skipBlank, round])

  const changed = output !== text
  const info = CLEAN_OPS.find((o) => o.value === op)

  return (
    <section className="ext-section" aria-labelledby="ext-clean">
      <h2 id="ext-clean" className="visually-hidden">
        Clean
      </h2>
      <label className="field">
        <span>Clean-up</span>
        <select className="text-input" value={op} onChange={(e) => setOp(e.target.value as CleanOp)}>
          {CLEAN_OPS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">{info?.hint}</p>
      {op === 'number' ? (
        <>
          <div className="split">
            <label className="field">
              <span>Start at</span>
              <input
                className="text-input"
                inputMode="numeric"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Separator</span>
              <select className="text-input" value={sep} onChange={(e) => setSep(e.target.value)}>
                <option value=". ">1. text</option>
                <option value=") ">1) text</option>
                <option value=": ">1: text</option>
                <option value={'\t'}>1 (tab) text</option>
                <option value=" | ">1 | text</option>
                <option value=" ">1 text</option>
              </select>
            </label>
          </div>
          <div className="row ext-switches">
            <Switch label="Pad numbers to the same width" checked={pad} onChange={setPad} />
            <Switch label="Skip blank lines" checked={skipBlank} onChange={setSkipBlank} />
          </div>
        </>
      ) : null}
      {op === 'shuffle' ? (
        <div className="row">
          <button type="button" className="btn" onClick={() => setRound((n) => n + 1)}>
            Shuffle again
          </button>
        </div>
      ) : null}
      <label className="field">
        <span>Result</span>
        <textarea className="code-area ext-output" rows={8} readOnly value={output} />
      </label>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => void copy(output)}>
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" className="btn" disabled={!changed} onClick={() => onUse(output)}>
          Use as input
        </button>
        <span className="hint">{changed ? 'Text changed.' : 'Nothing to change.'}</span>
      </div>
    </section>
  )
}

function Repeats({ text }: { text: string }) {
  const [minLength, setMinLength] = useState(4)
  const doubled = useMemo(() => doubledWords(text), [text])
  const words = useMemo(() => overusedWords(text, { minLength, limit: 30 }), [text, minLength])
  const phrases = useMemo(() => repeatedPhrases(text, { limit: 100 }), [text])

  return (
    <section className="ext-section" aria-labelledby="ext-repeats">
      <h2 id="ext-repeats" className="visually-hidden">
        Repeats
      </h2>
      <div className="ext-repeats">
        <div>
          <h3 className="ext-sub">Doubled words</h3>
          {doubled.length ? (
            <ul className="ext-list">
              {doubled.slice(0, 200).map((d) => (
                <li key={d.index}>
                  <strong>
                    {d.word} {d.word}
                  </strong>{' '}
                  <span className="hint">
                    line {d.line}, column {d.col}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">None found.</p>
          )}
        </div>
        <div>
          <h3 className="ext-sub">Overused words</h3>
          <label className="field ext-inline">
            <span>Minimum letters</span>
            <input
              className="text-input"
              type="number"
              min={1}
              max={20}
              value={minLength}
              onChange={(e) => setMinLength(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
            />
          </label>
          {words.length ? (
            <ol className="ext-list">
              {words.map((w) => (
                <li key={w.word}>
                  {w.word} <span className="hint">× {w.count}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">No word appears twice.</p>
          )}
          <p className="hint">Common words such as “the” and “with” are left out.</p>
        </div>
        <div>
          <h3 className="ext-sub">Repeated phrases</h3>
          {phrases.length ? (
            <ol className="ext-list">
              {phrases.map((p) => (
                <li key={p.phrase}>
                  “{p.phrase}” <span className="hint">× {p.count}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">No phrase of two to six words repeats.</p>
          )}
          <p className="hint">
            Longest first. A shorter phrase is hidden when it only ever appears inside a longer one.
          </p>
        </div>
      </div>
    </section>
  )
}
