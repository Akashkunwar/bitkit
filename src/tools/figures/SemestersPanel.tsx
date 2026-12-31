import { X } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { weightedAverage } from '../../lib/figures'
import { useI18n } from '../../lib/i18n'
import { useRemoval } from '../../lib/useRemoval'
import { problemWords } from './problemWords'

export type Semester = { sgpa: string; credits: string }

type Props = {
  rows: Semester[]
  setRows: (change: Semester[] | ((rows: Semester[]) => Semester[])) => void
  onPercent: (average: string) => void
}

/** The CGPA over all semesters so far. */
export function SemestersPanel({ rows, setRows, onPercent }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const answer = weightedAverage(
    rows.map((row) => ({ points: row.sgpa, credits: row.credits })),
    10,
    'optional',
  )
  const change = (index: number, patch: Partial<Semester>) =>
    setRows((before) => before.map((row, at) => (at === index ? { ...row, ...patch } : row)))

  return (
    <div className="split">
      <section className="panel">
        <div className="gpa-rows">
          <div className="gpa-row gpa-head" aria-hidden="true">
            <span className="gpa-index">#</span>
            <span>SGPA</span>
            <span>{L('Credits (optional)', 'क्रेडिट (वैकल्पिक)')}</span>
            <span />
          </div>
          {rows.map((row, index) => (
            <div className="gpa-row" key={index}>
              <span className="gpa-num">{index + 1}</span>
              <input
                className="text-input"
                inputMode="decimal"
                aria-label={L(`SGPA of semester ${index + 1}`, `सेमेस्टर ${index + 1} का SGPA`)}
                value={row.sgpa}
                onChange={(event) => change(index, { sgpa: event.target.value })}
              />
              <input
                className="text-input"
                inputMode="decimal"
                aria-label={L(`Credits of semester ${index + 1}`, `सेमेस्टर ${index + 1} के क्रेडिट`)}
                value={row.credits}
                onChange={(event) => change(index, { credits: event.target.value })}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={L(`Remove semester ${index + 1}`, `सेमेस्टर ${index + 1} हटाएँ`)}
                title={L('Remove', 'हटाएँ')}
                disabled={rows.length === 1}
                onClick={() =>
                  takeOut(
                    rows,
                    setRows,
                    rows.filter((_, at) => at !== index),
                  )
                }
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn gpa-add"
          onClick={() => setRows((before) => [...before, { sgpa: '', credits: '' }])}
        >
          {L('Add a semester', 'सेमेस्टर जोड़ें')}
        </button>
      </section>
      <aside className="panel">
        {typeof answer === 'string' ? (
          <ErrorText report={false}>{problemWords(answer, 'semesters', 10, language)}</ErrorText>
        ) : (
          <>
            <div className="stat" data-tone="accent" role="status">
              <span className="stat-label">{L('CGPA on a 10-point scale', '10 के पैमाने पर CGPA')}</span>
              <span className="stat-value gpa-answer">{answer.average}</span>
              <span className="hint">
                {L(`${answer.counted} semester${answer.counted === 1 ? '' : 's'}`, `${answer.counted} सेमेस्टर`)}
                {answer.weighted
                  ? L(`, ${answer.credits} credits`, `, ${answer.credits} क्रेडिट`)
                  : L(', each counted the same', ', सब बराबर गिने गए')}
              </span>
            </div>
            <button type="button" className="btn btn-block gpa-next" onClick={() => onPercent(answer.average)}>
              {L('CGPA as a percentage', 'CGPA को प्रतिशत में बदलें')}
            </button>
          </>
        )}
        <p className="hint gpa-note">
          {L(
            'With credits, a semester with more of them counts for more, as the UGC asks. Without credits this is the plain average, which is right only when every semester had the same credits.',
            'क्रेडिट भरने पर ज़्यादा क्रेडिट वाला सेमेस्टर ज़्यादा गिना जाता है, जैसा UGC कहता है। बिना क्रेडिट के यह सीधा औसत है, जो तभी सही है जब हर सेमेस्टर के क्रेडिट बराबर हों।',
          )}
        </p>
      </aside>
    </div>
  )
}
