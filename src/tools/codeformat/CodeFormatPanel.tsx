import { useEffect, useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { cancelCode, runCodeJob, stopCode } from '../../lib/code/client'
import {
  CodeError,
  SQL_DIALECTS,
  type CodeAction,
  type CodeErrorInfo,
  type CodeLang,
  type SqlDialect,
} from '../../lib/code/types'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'

type Say = (en: string, hi: string) => string

type Props = {
  input: string
  lang: CodeLang
  onLang: (lang: CodeLang) => void
  /** The finished code with a fitting file name, or null when the old result no longer applies. */
  onResult: (result: { text: string; fileName: string } | null) => void
}

const size = (text: string) => new TextEncoder().encode(text).length

/** The parsers explain themselves in English. These are the messages BitKit words itself. */
const DETAIL_HI: Record<string, string> = {
  'A quote is never closed': 'एक कोट बंद नहीं हुआ',
  'A comment is never closed': 'एक कमेंट बंद नहीं हुआ',
  'A url() is never closed': 'एक url() बंद नहीं हुआ',
  'Unexpected character': 'यहाँ यह अक्षर नहीं चल सकता',
  'A quote or bracket may be missing': 'कोई कोट या ब्रैकेट छूटा हो सकता है',
  'Something is missing at the end': 'अंत में कुछ छूटा है',
  'The code ends too soon': 'कोड बीच में ही ख़त्म हो गया',
}

function explain(info: CodeErrorInfo, action: CodeAction, lang: CodeLang, source: string, L: Say): string {
  const line = info.line ?? 1
  if (info.reason === 'dialect')
    return L(
      'This SQL has quotes or comments that databases read in different ways. Choose your database, then press Format again.',
      'इस SQL के कोट या कमेंट को अलग-अलग डेटाबेस अलग ढंग से पढ़ते हैं। अपना डेटाबेस चुनें, फिर दोबारा «सँवारें» दबाएँ।',
    )
  if (info.reason === 'sass')
    return L(
      `Line ${line} is Sass or Less, not plain CSS, so it cannot be minified here. Format can still tidy it.`,
      `पंक्ति ${line} सादी CSS नहीं, Sass या Less है, इसलिए यहाँ छोटी नहीं हो सकती। «सँवारें» इसे फिर भी ठीक से जमा सकता है।`,
    )
  if (info.reason === 'template')
    return L(
      `Line ${line} has server code (<? or <%). Minify the finished page that your server sends instead.`,
      `पंक्ति ${line} में सर्वर कोड (<? या <%) है। इसकी जगह सर्वर से मिला तैयार पेज यहाँ डालें।`,
    )
  if (info.reason === 'unsafe')
    return L(
      'This code could not be changed without a risk to what it means, so it was left as it is.',
      'इस कोड को बदलने से इसका मतलब बदल सकता था, इसलिए इसे वैसा ही छोड़ दिया गया।',
    )
  if (info.reason === 'engine')
    return L(
      'The formatter could not start. Check your connection, then reload the page and try again.',
      'फ़ॉर्मैटर शुरू नहीं हो सका। इंटरनेट देखें, पेज दोबारा खोलें और फिर कोशिश करें।',
    )
  const column = info.column ?? 1
  const row = source.split(/\r\n?|\n/)[line - 1] ?? ''
  const near = row.slice(Math.max(0, column - 21), column + 19).trim()
  const detail = info.detail ?? 'Unexpected character'
  const where = near ? L(` near “${near}”`, `, “${near}” के पास`) : ''
  const plainOnly =
    action === 'minify' && lang === 'js'
      ? L(
          ' Minify reads plain JavaScript only, not TypeScript, JSX or JSON.',
          ' «छोटा करें» सिर्फ़ सादी JavaScript पढ़ता है, TypeScript, JSX या JSON नहीं।',
        )
      : ''
  return (
    L(
      `Line ${line}, column ${column}${where}: ${detail}.`,
      `पंक्ति ${line}, कॉलम ${column}${where}: ${DETAIL_HI[detail] ?? detail}।`,
    ) + plainOnly
  )
}

export function CodeFormatPanel({ input, lang, onLang, onResult }: Props) {
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  const [dialect, setDialect] = useState<SqlDialect | 'auto'>('auto')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)

  const report = useRef(onResult)
  report.current = onResult

  // Old results go as soon as the text or a choice changes, so nobody copies the answer to something else.
  useEffect(() => {
    latest.current += 1
    cancelCode()
    setBusy(false)
    setNote(null)
    setError(null)
    report.current(null)
  }, [input, lang, dialect])

  useEffect(() => stopCode, [])

  const run = async (action: CodeAction) => {
    latest.current += 1
    const turn = latest.current
    setError(null)
    onResult(null)
    setNote(null)
    setBusy(true)
    try {
      const result = await runCodeJob({ action, lang, source: input, dialect })
      if (!result || turn !== latest.current) return
      const { text, dialect: read, keepsSpaces } = result
      onResult({ text, fileName: `code${action === 'minify' ? '.min' : ''}.${lang}` })
      const before = size(input)
      const after = size(text)
      const saved = Math.round((1 - after / before) * 100)
      const database = SQL_DIALECTS.find((item) => item.value === read)?.label
      const spaces = keepsSpaces
        ? L(
            ' This page uses white-space: pre in its CSS. Check the text it applies to, because runs of spaces are now one.',
            ' इस पेज की CSS में white-space: pre है। जिस टेक्स्ट पर यह लगता है उसे जाँच लें, क्योंकि कई स्पेस अब एक हो गए हैं।',
          )
        : ''
      if (!text) setNote(L('There is no code here, only comments.', 'यहाँ कोड नहीं है, सिर्फ़ कमेंट हैं।'))
      else if (action === 'minify')
        setNote(
          (after < before
            ? L(
                `${formatBytes(before)} is now ${formatBytes(after)}, ${saved}% smaller.`,
                `${formatBytes(before)} अब ${formatBytes(after)} है, यानी ${saved}% छोटा।`,
              )
            : L('This is already as short as it can safely be.', 'इससे छोटा करने पर कोड बिगड़ सकता है।')) + spaces,
        )
      else if (database) setNote(L(`Done. Read as ${database}.`, `हो गया। ${database} मानकर पढ़ा गया।`))
      else setNote(L('Done.', 'हो गया।') + spaces)
    } catch (problem) {
      if (turn !== latest.current) return
      setError(explain(problem instanceof CodeError ? problem.info : { reason: 'engine' }, action, lang, input, L))
    } finally {
      if (turn === latest.current) setBusy(false)
    }
  }

  const stop = () => {
    latest.current += 1
    stopCode()
    setBusy(false)
    setNote(L('Stopped.', 'रोक दिया।'))
  }

  return (
    <>
      <Segmented
        label={L('Language', 'भाषा')}
        value={lang}
        options={[
          { value: 'sql', label: 'SQL' },
          { value: 'css', label: 'CSS' },
          { value: 'html', label: 'HTML' },
          { value: 'js', label: 'JavaScript' },
        ]}
        onChange={onLang}
      />
      {lang === 'sql' ? (
        <label className="field">
          <span>{L('Database', 'डेटाबेस')}</span>
          <select
            className="text-input"
            value={dialect}
            onChange={(event) => setDialect(event.target.value as SqlDialect | 'auto')}
          >
            <option value="auto">{L('Work it out for me', 'अपने आप पहचानें')}</option>
            {SQL_DIALECTS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!input.trim() || busy}
          onClick={() => void run('format')}
        >
          {L('Format', 'सँवारें')}
        </button>
        {lang === 'sql' ? null : (
          <button type="button" className="btn" disabled={!input.trim() || busy} onClick={() => void run('minify')}>
            {L('Minify', 'छोटा करें')}
          </button>
        )}
        {busy ? (
          <button type="button" className="btn-ghost" onClick={stop}>
            {L('Stop', 'रोकें')}
          </button>
        ) : null}
      </div>
      <p className="hint" role="status">
        {busy ? L('Reading the code…', 'कोड पढ़ा जा रहा है…') : note}
      </p>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <p className="hint">
        {lang === 'sql'
          ? L(
              'Format changes only spaces, line breaks and the capitals of SQL words. Text in quotes and comments stay as you wrote them.',
              '«सँवारें» सिर्फ़ स्पेस, नई पंक्तियाँ और SQL शब्दों के बड़े अक्षर बदलता है। कोट के अंदर का टेक्स्ट और कमेंट वैसे ही रहते हैं।',
            )
          : lang === 'js'
            ? L(
                'Format also reads TypeScript and JSX. Minify removes comments and spare spaces and shortens names used only inside functions.',
                '«सँवारें» TypeScript और JSX भी पढ़ता है। «छोटा करें» कमेंट और फ़ालतू स्पेस हटाता है और सिर्फ़ फ़ंक्शन के अंदर के नाम छोटे करता है।',
              )
            : lang === 'css'
              ? L(
                  'Format also reads Sass and Less. Minify removes comments and the spaces that have no meaning.',
                  '«सँवारें» Sass और Less भी पढ़ता है। «छोटा करें» कमेंट और वे स्पेस हटाता है जिनका कोई मतलब नहीं।',
                )
              : L(
                  'Minify keeps one space wherever a gap can show on the page, and leaves pre and textarea as they are.',
                  'जहाँ पेज पर जगह दिख सकती है वहाँ «छोटा करें» एक स्पेस रखता है, और pre व textarea को वैसे ही छोड़ता है।',
                )}
      </p>
    </>
  )
}
