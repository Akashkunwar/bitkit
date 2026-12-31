import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useDraft } from '../../lib/drafts'
import type { PercentRule, RuleName } from '../../lib/figures'
import { useI18n } from '../../lib/i18n'
import { useShareLink } from '../../lib/shareLink'
import { useQueryMode } from '../../lib/useQueryMode'
import { CoursesPanel, type Entry, type Row } from './CoursesPanel'
import { PercentPanel, type Way } from './PercentPanel'
import { SemestersPanel, type Semester } from './SemestersPanel'
import './figures.css'

const MODES = ['gpa', 'sgpa', 'cgpa', 'percent'] as const
const RULES: RuleName[] = ['cbse', 'ten', 'aicte', 'own']

export default function FiguresTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode(MODES, 'gpa')

  const [rows, setRows] = useState<Row[]>([
    { credits: '3', grade: 'A' },
    { credits: '4', grade: 'B' },
  ])
  const [ten, setTen] = useState<Row[]>([
    { credits: '4', grade: 'A+' },
    { credits: '3', grade: 'A' },
    { credits: '2', grade: 'O' },
  ])
  const [entry, setEntry] = useState<Entry>('letters')
  const [semesters, setSemesters] = useState<Semester[]>([
    { sgpa: '7.8', credits: '' },
    { sgpa: '8.2', credits: '' },
  ])
  const [value, setValue] = useState('8.2')
  const [way, setWay] = useState<Way>('percent')
  const [rule, setRule] = useState<RuleName>('cbse')
  const [own, setOwn] = useState<PercentRule>({ minus: '0', times: '9.5', plus: '0' })

  useDraft('figures', rows, setRows)
  useDraft('figures:ten', { ten, entry }, (kept) => {
    setTen(kept.ten)
    setEntry(kept.entry)
  })
  useDraft('figures:semesters', semesters, setSemesters)

  const pairs = (list: Row[]) => list.map((row) => [row.credits, row.grade])
  const two = (list: string[][]) => list.length > 0 && list.length <= 200 && list.every((row) => row.length === 2)
  const courses = (list: string[][]) => list.map(([credits, grade]) => ({ credits, grade }))
  useShareLink({
    courses: [pairs(rows), (list: string[][]) => setRows(courses(list)), two],
    ten: [pairs(ten), (list: string[][]) => setTen(courses(list)), two],
    entry: [entry, setEntry, ['letters', 'points']],
    semesters: [
      semesters.map((row) => [row.sgpa, row.credits]),
      (list: string[][]) => setSemesters(list.map(([sgpa, credits]) => ({ sgpa, credits }))),
      two,
    ],
    value: [value, setValue],
    way: [way, setWay, ['percent', 'cgpa']],
    rule: [rule, setRule, RULES],
    own: [own, setOwn],
  })

  const toPercent = (average: string) => {
    setValue(average)
    setWay('percent')
    setMode('percent')
  }

  // The aspect ratio used to be a second tab here.
  const [params] = useSearchParams()
  if (params.get('mode') === 'ratio') return <Navigate to="/aspect-ratio" replace />

  return (
    <ToolLayout
      title="GPA and CGPA calculator"
      lede={L(
        'Your grade average on the 4.0 or the 10-point scale, and CGPA as a percentage.',
        '4.0 या 10 के पैमाने पर आपके ग्रेड का औसत, और CGPA का प्रतिशत।',
      )}
    >
      <Segmented
        label={L('Calculator', 'कैलकुलेटर')}
        value={mode}
        onChange={setMode}
        className="gpa-modes"
        options={[
          { value: 'gpa', label: L('GPA, 4.0 scale', 'GPA, 4.0 का पैमाना') },
          { value: 'sgpa', label: L('SGPA, 10-point', 'SGPA, 10 का पैमाना') },
          { value: 'cgpa', label: L('CGPA', 'CGPA') },
          { value: 'percent', label: L('CGPA to %', 'CGPA से %') },
        ]}
      />
      {mode === 'gpa' ? (
        <CoursesPanel scale={4} rows={rows} setRows={setRows} entry="letters" setEntry={() => undefined} />
      ) : mode === 'sgpa' ? (
        <CoursesPanel
          key="ten"
          scale={10}
          rows={ten}
          setRows={setTen}
          entry={entry}
          setEntry={setEntry}
          onPercent={toPercent}
        />
      ) : mode === 'cgpa' ? (
        <SemestersPanel rows={semesters} setRows={setSemesters} onPercent={toPercent} />
      ) : (
        <PercentPanel
          value={value}
          setValue={setValue}
          way={way}
          setWay={setWay}
          rule={rule}
          setRule={setRule}
          own={own}
          setOwn={setOwn}
        />
      )}
    </ToolLayout>
  )
}
