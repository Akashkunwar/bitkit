import { X } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { GRADE_POINTS, TEN_POINTS, weightedAverage } from '../../lib/figures'
import { useI18n } from '../../lib/i18n'
import { useRemoval } from '../../lib/useRemoval'
import { problemWords } from './problemWords'

export type Row = { credits: string; grade: string }
export type Entry = 'letters' | 'points'

type Props = {
  /** The US 4.0 scale, or the ten-point scale of Indian universities. */
  scale: 4 | 10
  rows: Row[]
  setRows: (change: Row[] | ((rows: Row[]) => Row[])) => void
  /** Letters, or the points themselves for a university with other letters. */
  entry: Entry
  setEntry: (next: Entry) => void
  onPercent?: (average: string) => void
}

/** One average from the courses of a term. */
export function CoursesPanel({ scale, rows, setRows, entry, setEntry, onPercent }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const points = scale === 4 ? GRADE_POINTS : TEN_POINTS
  const letters = Object.keys(points)
  const best = scale === 4 ? 'A' : 'O'

  const answer = weightedAverage(
    rows.map((row) => ({ credits: row.credits, points: String(points[row.grade] ?? row.grade) })),
    scale,
  )
  const change = (index: number, patch: Partial<Row>) =>
    setRows((before) => before.map((row, at) => (at === index ? { ...row, ...patch } : row)))

  const switchTo = (next: Entry) => {
    setEntry(next)
    setRows((before) =>
      before.map((row) => {
        if (next === 'points') return { ...row, grade: String(points[row.grade] ?? row.grade) }
        const typed = Number(row.grade)
        // The letter this many points earn, when they fall between two letters.
        const letter = letters
          .filter((name) => points[name] <= typed)
          .reduce<string | null>((top, name) => (top === null || points[name] > points[top] ? name : top), null)
        return { ...row, grade: row.grade in points ? row.grade : (letter ?? best) }
      }),
    )
  }

  const name = scale === 4 ? 'GPA' : 'SGPA'
  return (
    <div className="split">
      <section className="panel">
        {scale === 10 ? (
          <Segmented
            label={L('Grades as', 'ग्रेड कैसे भरें')}
            value={entry}
            onChange={switchTo}
            options={[
              { value: 'letters', label: L('Letters (O, A+, A)', 'अक्षर (O, A+, A)') },
              { value: 'points', label: L('Grade points', 'ग्रेड पॉइंट') },
            ]}
          />
        ) : null}
        <div className="gpa-rows">
          <div className="gpa-row gpa-head" aria-hidden="true">
            <span className="gpa-index">#</span>
            <span>{L('Credits', 'क्रेडिट')}</span>
            <span>{entry === 'points' ? L('Grade points', 'ग्रेड पॉइंट') : L('Grade', 'ग्रेड')}</span>
            <span />
          </div>
          {rows.map((row, index) => (
            <div className="gpa-row" key={index}>
              <span className="gpa-num">{index + 1}</span>
              <input
                className="text-input"
                inputMode="decimal"
                aria-label={L(`Credits for course ${index + 1}`, `कोर्स ${index + 1} के क्रेडिट`)}
                value={row.credits}
                onChange={(event) => change(index, { credits: event.target.value })}
              />
              {entry === 'points' ? (
                <input
                  className="text-input"
                  inputMode="decimal"
                  aria-label={L(`Grade points for course ${index + 1}`, `कोर्स ${index + 1} के ग्रेड पॉइंट`)}
                  value={row.grade}
                  onChange={(event) => change(index, { grade: event.target.value })}
                />
              ) : (
                <select
                  className="text-input"
                  aria-label={L(`Grade for course ${index + 1}`, `कोर्स ${index + 1} का ग्रेड`)}
                  value={row.grade}
                  onChange={(event) => change(index, { grade: event.target.value })}
                >
                  {letters.map((letter) => (
                    <option key={letter} value={letter}>
                      {letter} · {points[letter]}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label={L(`Remove course ${index + 1}`, `कोर्स ${index + 1} हटाएँ`)}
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
          onClick={() =>
            setRows((before) => [...before, { credits: '3', grade: entry === 'points' ? String(points[best]) : best }])
          }
        >
          {L('Add a course', 'कोर्स जोड़ें')}
        </button>
      </section>
      <aside className="panel">
        {typeof answer === 'string' ? (
          <ErrorText report={false}>{problemWords(answer, 'courses', scale, language)}</ErrorText>
        ) : (
          <div className="stat" data-tone="accent" role="status">
            <span className="stat-label">
              {scale === 4
                ? L('GPA on a 4.0 scale', '4.0 के पैमाने पर GPA')
                : L('SGPA on a 10-point scale', '10 के पैमाने पर SGPA')}
            </span>
            <span className="stat-value gpa-answer">{answer.average}</span>
            <span className="hint">
              {L(
                `${answer.counted} course${answer.counted === 1 ? '' : 's'}, ${answer.credits} credit${answer.credits === 1 ? '' : 's'}`,
                `${answer.counted} कोर्स, ${answer.credits} क्रेडिट`,
              )}
            </span>
          </div>
        )}
        {onPercent && typeof answer !== 'string' ? (
          <button type="button" className="btn btn-block gpa-next" onClick={() => onPercent(answer.average)}>
            {L(`${name} as a percentage`, `${name} को प्रतिशत में बदलें`)}
          </button>
        ) : null}
        <p className="hint gpa-note">
          {scale === 4
            ? L(
                'An A is 4.0 and an A minus is 3.7. A course with more credits counts for more. Some colleges count an A+ as 4.3.',
                'A का मतलब 4.0 और A- का 3.7 है। ज़्यादा क्रेडिट वाला कोर्स ज़्यादा गिना जाता है। कुछ कॉलेज A+ को 4.3 गिनते हैं।',
              )
            : L(
                'SGPA is for one semester. The letters follow the UGC scale: O is 10, A+ is 9, P is 4. If your marksheet uses other letters, choose Grade points and type the numbers. A failed course counts as 0.',
                'SGPA एक सेमेस्टर का होता है। अक्षर UGC के पैमाने पर हैं: O यानी 10, A+ यानी 9, P यानी 4। आपकी मार्कशीट में दूसरे अक्षर हों, तो “ग्रेड पॉइंट” चुनकर अंक लिखें। फ़ेल वाला कोर्स 0 गिना जाता है।',
              )}
        </p>
      </aside>
    </div>
  )
}
