import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import {
  cgpaToPercent,
  PERCENT_RULES,
  percentToCgpa,
  shortPoint,
  type Converted,
  type PercentRule,
  type RuleName,
} from '../../lib/figures'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'

export type Way = 'percent' | 'cgpa'

type Props = {
  value: string
  setValue: (next: string) => void
  way: Way
  setWay: (next: Way) => void
  rule: RuleName
  setRule: (next: RuleName) => void
  own: PercentRule
  setOwn: (next: PercentRule) => void
}

/** CGPA to percentage and back, by each of the rules in use. */
export function PercentPanel({ value, setValue, way, setWay, rule, setRule, own, setOwn }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const convert = (by: PercentRule) => (way === 'percent' ? cgpaToPercent(value, by) : percentToCgpa(value, by))
  const show = (answer: Converted) =>
    typeof answer === 'string' ? '–' : `${shortPoint(answer)}${way === 'percent' ? '%' : ''}`

  const rules: { id: RuleName; by: PercentRule; name: string; note: string }[] = [
    {
      id: 'cbse',
      by: PERCENT_RULES.cbse,
      name: 'CGPA × 9.5',
      note: L('CBSE Class 10 and some universities', 'CBSE की 10वीं और कुछ विश्वविद्यालय'),
    },
    {
      id: 'ten',
      by: PERCENT_RULES.ten,
      name: 'CGPA × 10',
      note: L('Used by many universities', 'कई विश्वविद्यालय यही मानते हैं'),
    },
    {
      id: 'aicte',
      by: PERCENT_RULES.aicte,
      name: '(CGPA − 0.75) × 10',
      note: L('Known as the AICTE rule, for technical courses', 'AICTE नियम के नाम से, तकनीकी कोर्स के लिए'),
    },
    {
      id: 'own',
      by: own,
      name: L('Your own rule', 'आपका अपना नियम'),
      note: L('As printed on your marksheet', 'जैसा आपकी मार्कशीट पर छपा है'),
    },
  ]
  const chosen = rules.find((item) => item.id === rule) ?? rules[0]
  const answer = convert(chosen.by)
  const trouble =
    answer === 'number'
      ? way === 'percent'
        ? L('Type a CGPA from 0 to 10, such as 8.2.', '0 से 10 के बीच CGPA लिखें, जैसे 8.2।')
        : L('Type a percentage from 0 to 100, such as 78.', '0 से 100 के बीच प्रतिशत लिखें, जैसे 78।')
      : answer === 'rule'
        ? L('Fill in your rule with numbers.', 'अपने नियम में अंक भरें।')
        : answer === 'low' || answer === 'high'
          ? way === 'percent'
            ? L(
                'This rule does not give a percentage from 0 to 100 for that CGPA.',
                'इस नियम से उस CGPA का प्रतिशत 0 से 100 के बीच नहीं आता।',
              )
            : L(
                'No CGPA from 0 to 10 gives that percentage by this rule.',
                'इस नियम से 0 से 10 के बीच का कोई CGPA उतना प्रतिशत नहीं देता।',
              )
          : null

  /** The sum with the visitor's numbers in it. A step that does nothing is left out. */
  const working = (() => {
    if (typeof answer === 'string') return ''
    const { minus, times, plus } = chosen.by
    const some = (text: string) => Number(text) !== 0
    const typed = value.trim().replace(/%$/, '')
    if (way === 'percent') {
      const inside = some(minus) ? `(${typed} − ${minus})` : typed
      return `${inside} × ${times}${some(plus) ? ` + ${plus}` : ''}`
    }
    const inside = some(plus) ? `(${typed} − ${plus})` : typed
    return `${inside} ÷ ${times}${some(minus) ? ` + ${minus}` : ''}`
  })()

  return (
    <div className="split">
      <section className="panel stack">
        <Segmented
          label={L('Convert', 'क्या बदलना है')}
          value={way}
          onChange={(next) => {
            // The answer becomes the question, so turning round shows the same pair.
            if (typeof answer !== 'string') setValue(shortPoint(answer))
            setWay(next)
          }}
          options={[
            { value: 'percent', label: L('CGPA to %', 'CGPA से %') },
            { value: 'cgpa', label: L('% to CGPA', '% से CGPA') },
          ]}
        />
        <label className="field">
          <span>
            {way === 'percent' ? L('Your CGPA or SGPA', 'आपका CGPA या SGPA') : L('Your percentage', 'आपका प्रतिशत')}
          </span>
          <input
            className="text-input"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            aria-invalid={answer === 'number' || undefined}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
        <div>
          <p className="field-label" id="gpa-rule">
            {L('Which rule does your university use?', 'आपका विश्वविद्यालय कौन सा नियम मानता है?')}
          </p>
          <div className="gpa-rules" role="group" aria-labelledby="gpa-rule">
            {rules.map((item) => (
              <button
                key={item.id}
                type="button"
                className="gpa-rule"
                aria-pressed={item.id === chosen.id}
                onClick={() => setRule(item.id)}
              >
                <span>
                  <strong>{item.name}</strong>
                  <span>{item.note}</span>
                </span>
                <span className="gpa-rule-value">{show(convert(item.by))}</span>
              </button>
            ))}
          </div>
        </div>
        {chosen.id === 'own' ? (
          <div className="gpa-own" role="group" aria-label={L('Your own rule', 'आपका अपना नियम')}>
            {(
              [
                ['minus', L('Take away', 'घटाएँ')],
                ['times', L('Then multiply by', 'फिर गुणा करें')],
                ['plus', L('Then add', 'फिर जोड़ें')],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="field">
                <span>{label}</span>
                <input
                  className="text-input"
                  inputMode="decimal"
                  value={own[key]}
                  onChange={(event) => setOwn({ ...own, [key]: event.target.value })}
                />
              </label>
            ))}
          </div>
        ) : null}
      </section>
      <aside className="panel">
        {trouble ? (
          <ErrorText report={false}>{trouble}</ErrorText>
        ) : (
          <>
            <div className="stat" data-tone="accent" role="status">
              <span className="stat-label">{way === 'percent' ? L('Percentage', 'प्रतिशत') : 'CGPA'}</span>
              <span className="stat-value gpa-answer">{show(answer)}</span>
              <span className="hint">
                {working} = {show(answer)}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-block gpa-next"
              onClick={() => void copy(`${working} = ${show(answer)}`)}
            >
              {copied ? L('Copied', 'कॉपी हुआ') : L('Copy with the working', 'हिसाब के साथ कॉपी करें')}
            </button>
          </>
        )}
        <p className="hint gpa-note">
          {L(
            'There is no single rule for India, and universities change theirs. Before you write a percentage on a form, check the back of your marksheet or ask the exam office. Some employers and exams name their own rule.',
            'पूरे भारत का कोई एक नियम नहीं है, और विश्वविद्यालय अपना नियम बदलते भी हैं। फ़ॉर्म में प्रतिशत लिखने से पहले मार्कशीट के पीछे देखें या परीक्षा विभाग से पूछें। कुछ कंपनियाँ और परीक्षाएँ अपना नियम खुद बताती हैं।',
          )}
        </p>
      </aside>
    </div>
  )
}
