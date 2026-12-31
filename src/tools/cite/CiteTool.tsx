import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { DateField } from '../../components/DateField'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import {
  STYLE_IDS,
  citationStyles,
  emptySource,
  looksTitleCased,
  readDate,
  toSentenceCase,
  writeCitation,
  type Problem,
  type Source,
  type SourceKind,
  type StyleId,
} from '../../lib/cite'
import { copyRich } from '../../lib/copyRich'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { useUndo } from '../../lib/undo'
import { useDraft } from '../../lib/drafts'
import { AuthorsField } from './AuthorsField'
import './cite.css'

const KINDS = ['book', 'article', 'website'] as const

const STYLE_NAMES: Record<StyleId, string> = { apa: 'APA', mla: 'MLA', chicago: 'Chicago' }

const MONTHS: [string, string][] = [
  ['January', 'जनवरी'],
  ['February', 'फ़रवरी'],
  ['March', 'मार्च'],
  ['April', 'अप्रैल'],
  ['May', 'मई'],
  ['June', 'जून'],
  ['July', 'जुलाई'],
  ['August', 'अगस्त'],
  ['September', 'सितंबर'],
  ['October', 'अक्टूबर'],
  ['November', 'नवंबर'],
  ['December', 'दिसंबर'],
]
const SEASONS: [string, string][] = [
  ['Spring', 'वसंत'],
  ['Summer', 'गर्मी'],
  ['Autumn', 'पतझड़'],
  ['Winter', 'सर्दी'],
]

const EXAMPLES: Record<SourceKind, Partial<Source>> = {
  book: {
    authors: [
      { kind: 'person', given: 'William', family: 'Strunk Jr.' },
      { kind: 'person', given: 'E. B.', family: 'White' },
    ],
    title: 'The elements of style',
    publisher: 'Longman',
    edition: '4th',
    year: '2000',
  },
  article: {
    authors: [{ kind: 'person', given: 'Mary Fairfax', family: 'Somerville' }],
    title: 'On the magnetizing power of the more refrangible solar rays',
    container: 'Philosophical Transactions of the Royal Society',
    volume: '116',
    issue: '2',
    pages: '132-139',
    year: '1826',
  },
  website: {
    authors: [{ kind: 'organisation', given: '', family: 'World Health Organization' }],
    title: 'Handwashing: why it matters',
    container: 'World Health Organization',
    link: 'https://www.example.org/handwashing',
    year: '2024',
    month: '10',
    day: '15',
  },
}

const today = () => {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

const isEmpty = (source: Source) => JSON.stringify({ ...source, kind: 'book' }) === JSON.stringify(emptySource('book'))

export default function CiteTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [kind, setKind] = useQueryMode<SourceKind>(KINDS, 'book')
  const [form, setForm] = useState<Source>(() => emptySource())
  useDraft('cite', form, setForm)
  const [styles] = useState(citationStyles)
  const [copied, setCopied] = useState<{ id: StyleId; ok: boolean } | null>(null)
  const [lowered, setLowered] = useState<{ from: string; to: string } | null>(null)
  const undo = useUndo()
  const source = useMemo<Source>(() => ({ ...form, kind }), [form, kind])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  const set = (key: keyof Source) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }))

  const replaceAll = (next: Source, label: string) => {
    const before = form
    setForm(next)
    setLowered(null)
    if (!isEmpty(before)) undo.push({ label, undo: () => setForm(before) })
  }

  const hasSomething = Boolean(source.title.trim() || source.authors.some((author) => author.family.trim()))
  const references = useMemo(
    () => (hasSomething ? STYLE_IDS.map((id) => ({ id, ...writeCitation(styles, id, source) })) : null),
    [styles, source, hasSomething],
  )

  const problem = readDate(kind === 'book' ? { ...source, month: '', day: '' } : source).problem
  const PROBLEMS: Record<Problem, string> = {
    year: L(
      'That year could not be read, so it is left out. Type a year like 2024, 2019-2021, c. 1843 or 380 BCE.',
      'यह वर्ष पढ़ा नहीं जा सका, इसलिए छोड़ दिया गया है। 2024, 2019-2021, c. 1843 या 380 BCE जैसा लिखें।',
    ),
    day: L(
      'That month does not have this day, so the day is left out.',
      'इस महीने में यह तारीख़ नहीं है, इसलिए दिन छोड़ दिया गया है।',
    ),
    'day-needs-month': L('Choose a month too, or the day is left out.', 'महीना भी चुनें, नहीं तो दिन छोड़ दिया जाएगा।'),
  }

  const copy = async (id: StyleId, html: string, text: string) => {
    setCopied({ id, ok: await copyRich(html, text) })
  }

  const titleNeedsCare = !source.foreign && looksTitleCased(source.title)
  const canRestore = lowered !== null && lowered.to === source.title

  const dateFields = (
    <>
      <div className="cite-date">
        <Field
          label={L('Year', 'वर्ष')}
          value={source.year}
          onChange={set('year')}
          placeholder="2024"
          problem={problem === 'year' ? PROBLEMS.year : undefined}
          hint={kind === 'book' ? L('Leave it empty if there is no date.', 'तारीख़ न हो तो ख़ाली छोड़ें।') : undefined}
        />
        {kind === 'book' ? (
          <Field
            label={L('Edition, if not the first', 'संस्करण, अगर पहला नहीं है')}
            value={source.edition}
            onChange={set('edition')}
            placeholder="2nd"
          />
        ) : (
          <>
            <label className="field">
              <span>{kind === 'article' ? L('Month or season', 'महीना या मौसम') : L('Month', 'महीना')}</span>
              <select value={source.month} onChange={(event) => set('month')(event.target.value)}>
                <option value="">{L('Not given', 'नहीं दिया')}</option>
                {MONTHS.map(([en, hi], index) => (
                  <option key={en} value={String(index + 1)}>
                    {L(en, hi)}
                  </option>
                ))}
                {kind === 'article' || source.month.startsWith('s')
                  ? SEASONS.map(([en, hi], index) => (
                      <option key={en} value={`s${index + 1}`}>
                        {L(en, hi)}
                      </option>
                    ))
                  : null}
              </select>
            </label>
            <Field
              label={L('Day', 'दिन')}
              value={source.day}
              onChange={set('day')}
              placeholder="12"
              inputMode="numeric"
              problem={problem === 'day' || problem === 'day-needs-month' ? PROBLEMS[problem] : undefined}
            />
          </>
        )}
      </div>
    </>
  )

  return (
    <ToolLayout
      title="Citations"
      lede="A reference in APA, MLA and Chicago from the same source, ready to paste into your work."
    >
      <Segmented
        label={L('What are you citing?', 'आप किसका हवाला दे रहे हैं?')}
        value={kind}
        options={[
          { value: 'book', label: L('Book', 'किताब') },
          { value: 'article', label: L('Journal article', 'जर्नल लेख') },
          { value: 'website', label: L('Web page', 'वेब पेज') },
        ]}
        onChange={setKind}
      />
      <div className="split cite-split">
        <section className="panel" aria-label={L('Source details', 'स्रोत की जानकारी')}>
          <AuthorsField authors={source.authors} onChange={(authors) => setForm((prev) => ({ ...prev, authors }))} />
          <Field
            label={L('Title', 'शीर्षक')}
            value={source.title}
            onChange={set('title')}
            placeholder={L('A room of one’s own', 'गोदान')}
          />
          {canRestore ? (
            <div className="cite-suggest cite-title-note" role="status">
              <span>
                {L(
                  'Put capitals back on names of people, places and works.',
                  'लोगों, जगहों और रचनाओं के नामों में बड़े अक्षर वापस लगाएँ।',
                )}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  set('title')(lowered.from)
                  setLowered(null)
                }}
              >
                {L('Undo', 'वापस करें')}
              </button>
            </div>
          ) : titleNeedsCare ? (
            <div className="cite-suggest cite-title-note" role="status">
              <span>
                {L(
                  'APA wants small letters here, except for the first word and names. MLA and Chicago add their capitals by themselves.',
                  'APA में पहले शब्द और नामों को छोड़कर छोटे अक्षर चाहिए। MLA और Chicago अपने बड़े अक्षर ख़ुद लगा लेते हैं।',
                )}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const next = toSentenceCase(source.title)
                  setLowered({ from: source.title, to: next })
                  set('title')(next)
                }}
              >
                {L('Use small letters', 'छोटे अक्षर करें')}
              </button>
            </div>
          ) : null}
          <label className="switch cite-foreign">
            <input
              type="checkbox"
              checked={source.foreign}
              onChange={(event) => setForm((prev) => ({ ...prev, foreign: event.target.checked }))}
            />
            <span>
              {L(
                'The title is not in English. Keep its capitals as typed.',
                'शीर्षक अंग्रेज़ी में नहीं है। अक्षर जैसे हैं वैसे रखें।',
              )}
            </span>
          </label>

          {kind === 'book' ? (
            <Field
              label={L('Publisher', 'प्रकाशक')}
              value={source.publisher}
              onChange={set('publisher')}
              placeholder="Penguin Books"
            />
          ) : (
            <Field
              label={kind === 'article' ? L('Journal', 'जर्नल') : L('Name of the website', 'वेबसाइट का नाम')}
              value={source.container}
              onChange={set('container')}
              placeholder={kind === 'article' ? 'Nature' : 'BBC News'}
            />
          )}
          {kind === 'article' ? (
            <div className="cite-date cite-numbers">
              <Field label={L('Volume', 'खंड')} value={source.volume} onChange={set('volume')} placeholder="34" />
              <Field label={L('Issue', 'अंक')} value={source.issue} onChange={set('issue')} placeholder="2" />
              <Field label={L('Pages', 'पृष्ठ')} value={source.pages} onChange={set('pages')} placeholder="123-145" />
            </div>
          ) : null}
          {dateFields}
          <Field
            label={
              kind === 'website'
                ? L('Web address', 'वेब पता')
                : L('DOI or web address, if online', 'DOI या वेब पता, अगर ऑनलाइन है')
            }
            value={source.link}
            onChange={set('link')}
            placeholder={kind === 'website' ? 'https://' : '10.1000/xyz123'}
            inputMode="url"
          />
          {kind === 'website' ? (
            <div className="field">
              <span className="field-label" id="cite-accessed">
                {L('Day you read it', 'जिस दिन आपने पढ़ा')}
              </span>
              <div className="cite-accessed">
                <DateField labelId="cite-accessed" value={source.accessed} onChange={set('accessed')} />
                <button type="button" className="btn" onClick={() => set('accessed')(today())}>
                  {L('Today', 'आज')}
                </button>
              </div>
              <span className="hint">
                {L('Used only when the page has no date of its own.', 'यह तभी काम आता है जब पेज पर अपनी तारीख़ न हो।')}
              </span>
            </div>
          ) : null}
          <div className="row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                replaceAll({ ...emptySource(kind), ...EXAMPLES[kind] }, L('Example filled in', 'उदाहरण भर दिया गया'))
              }
            >
              {L('Fill in an example', 'उदाहरण भरें')}
            </button>
            {isEmpty(form) ? null : (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => replaceAll(emptySource(kind), L('Form cleared', 'फ़ॉर्म ख़ाली किया गया'))}
              >
                {L('Clear', 'ख़ाली करें')}
              </button>
            )}
          </div>
        </section>

        <aside className="panel cite-results" aria-label={L('References', 'संदर्भ')}>
          {!references ? (
            <p className="cite-empty">
              {L('Type a title or an author to see your references.', 'संदर्भ देखने के लिए शीर्षक या लेखक लिखें।')}
            </p>
          ) : (
            references.map(({ id, html, text, runs }) => (
              <div className="cite-result" key={id}>
                <div className="cite-result-head">
                  <h2>{STYLE_NAMES[id]}</h2>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={L(`Copy the ${STYLE_NAMES[id]} reference`, `${STYLE_NAMES[id]} संदर्भ कॉपी करें`)}
                    onClick={() => void copy(id, html, text)}
                  >
                    {copied?.id === id && copied.ok ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
                  </button>
                </div>
                <p className="cite-reference" data-style={id}>
                  {runs.map((run, index) => {
                    let node: ReactNode = run.text
                    if (run.position === 'sup') node = <sup>{node}</sup>
                    if (run.position === 'sub') node = <sub>{node}</sub>
                    if (run.bold) node = <b>{node}</b>
                    if (run.italic) node = <i>{node}</i>
                    return <span key={index}>{node}</span>
                  })}
                </p>
                {copied?.id === id && !copied.ok ? (
                  <ErrorText>
                    {L(
                      'The browser did not allow copying. Select the text and copy it yourself.',
                      'ब्राउज़र ने कॉपी नहीं करने दिया। टेक्स्ट चुनकर ख़ुद कॉपी करें।',
                    )}
                  </ErrorText>
                ) : null}
              </div>
            ))
          )}
          <p className="visually-hidden" role="status">
            {copied?.ok
              ? L(`${STYLE_NAMES[copied.id]} reference copied`, `${STYLE_NAMES[copied.id]} संदर्भ कॉपी हो गया`)
              : ''}
          </p>
          <p className="hint cite-credit">
            {L(
              'APA 7, MLA 9 and Chicago 18 (notes and bibliography). The rules are the open ',
              'APA 7, MLA 9 और Chicago 18 (notes and bibliography)। नियम खुले ',
            )}
            <a href="https://citationstyles.org/" target="_blank" rel="noreferrer">
              Citation Style Language
            </a>
            {L(' styles by ', ' स्टाइल से हैं, जिन्हें बनाया ')}
            {[...new Set(STYLE_IDS.flatMap((id) => styles[id].authors))].join(', ')}
            {L(', used under ', ' ने। लाइसेंस: ')}
            <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">
              CC BY-SA 3.0
            </a>
            .
          </p>
        </aside>
      </div>
    </ToolLayout>
  )
}

function Field({
  label,
  value,
  onChange,
  hint,
  problem,
  placeholder,
  inputMode,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
  problem?: string
  placeholder?: string
  inputMode?: 'numeric' | 'url'
}) {
  const noteId = useId()
  return (
    <div className="field">
      <label className="field">
        <span>{label}</span>
        <input
          className="text-input"
          value={value}
          placeholder={placeholder}
          inputMode={inputMode}
          autoComplete="off"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem || hint ? noteId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      {problem ? (
        <ErrorText as="span" id={noteId} className="cite-problem">
          {problem}
        </ErrorText>
      ) : hint ? (
        <span className="hint" id={noteId}>
          {hint}
        </span>
      ) : null}
    </div>
  )
}
