import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DateField } from '../../components/DateField'
import { ErrorText } from '../../components/ErrorText'
import { ToolLayout } from '../../components/ToolLayout'
import { parseDate } from '../../lib/dates'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { LIFE_SQUARES, LIFE_YEARS, WEEKS_PER_YEAR, lifePlace, weeksLived } from '../../lib/weeks'
import { LifeGrid } from './LifeGrid'
import { lifePicture } from './picture'
import { dateLocale, showNumber } from '../../lib/numberStyle'
import './weeks.css'

export default function WeeksTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const locale = dateLocale(language)
  const [birth, setBirth] = useState('1995-06-15')
  const [failed, setFailed] = useState(false)
  const born = useMemo(() => parseDate(birth), [birth])
  const today = new Date()
  const place = born && lifePlace(born, today)
  const lived = born ? weeksLived(born, today) : 0
  const now = place ? place.year * WEEKS_PER_YEAR + place.week : -1
  const left = place ? Math.max(0, LIFE_SQUARES - now - 1) : LIFE_SQUARES
  const share = Math.min(100, (Math.max(0, now) / LIFE_SQUARES) * 100)
  const count = (value: number) => showNumber(value)

  const title = L('Life in weeks', 'हफ़्तों में जीवन')
  const summary = !place
    ? ''
    : now >= LIFE_SQUARES
      ? L(
          `${count(lived)} weeks lived, more than the ${LIFE_YEARS} years this grid holds.`,
          `${count(lived)} हफ़्ते बीत चुके हैं, इस ग्रिड के ${LIFE_YEARS} सालों से भी ज़्यादा।`,
        )
      : L(
          `${count(lived)} ${lived === 1 ? 'week' : 'weeks'} lived. ${count(left)} ${left === 1 ? 'square is' : 'squares are'} left until the age of ${LIFE_YEARS}.`,
          `${count(lived)} ${lived === 1 ? 'हफ़्ता बीत चुका है' : 'हफ़्ते बीत चुके हैं'}। ${LIFE_YEARS} साल की उम्र तक ${count(left)} ${left === 1 ? 'खाना बाकी है' : 'खाने बाकी हैं'}।`,
        )
  const draw = () => lifePicture(now, title, summary)
  const save = async () => {
    const picture = await draw()
    setFailed(!picture)
    if (picture) await downloadNamed(picture, 'life-in-weeks.png')
  }

  return (
    <ToolLayout
      title={title}
      lede={L(
        `${LIFE_YEARS} years as a grid. Each row starts at a birthday, and each square is a week.`,
        `${LIFE_YEARS} साल एक ग्रिड में। हर पंक्ति जन्मदिन से शुरू होती है, और हर खाना एक हफ़्ता है।`,
      )}
    >
      <div className="weeks-head">
        <div className="field">
          <span id="weeks-birth">{L('Birth date', 'जन्म की तारीख')}</span>
          <DateField labelId="weeks-birth" value={birth} onChange={setBirth} />
        </div>
        <div className="stat-grid weeks-stats">
          <div className="stat" data-tone="accent">
            <span className="stat-label">{L('Weeks lived', 'बीते हफ़्ते')}</span>
            <span className="stat-value">{count(lived)}</span>
          </div>
          <div className="stat">
            <span className="stat-label">{L('Age', 'उम्र')}</span>
            <span className="stat-value">
              {place
                ? L(
                    `${place.year}y ${place.week}w`,
                    `${place.year} साल ${place.week} ${place.week === 1 ? 'हफ़्ता' : 'हफ़्ते'}`,
                  )
                : born
                  ? L('Not born yet', 'अभी जन्म नहीं')
                  : '–'}
            </span>
          </div>
          <div className="stat">
            <span className="stat-label">{L(`Of ${LIFE_YEARS} years`, `${LIFE_YEARS} साल में से`)}</span>
            <span className="stat-value">{share.toFixed(1)}%</span>
          </div>
        </div>
      </div>

      {place ? null : (
        <ErrorText>
          {born
            ? L(
                'That date is still to come. Choose a birth date in the past.',
                'यह तारीख अभी आनी है। जन्म की बीती हुई तारीख चुनें।',
              )
            : L('Choose a birth date.', 'जन्म की तारीख चुनें।')}
        </ErrorText>
      )}
      <p className="weeks-summary" id="weeks-summary" role="status">
        {summary}
      </p>

      <div className="weeks-legend" aria-hidden="true">
        <span>
          <i data-lived="true" /> {L('Lived', 'बीता')}
        </span>
        <span>
          <i data-now="true" /> {L('This week', 'यह हफ़्ता')}
        </span>
        <span>
          <i data-lived="false" /> {L('Ahead', 'आगे')}
        </span>
      </div>

      <LifeGrid birth={born} now={now} locale={locale} />

      {place ? (
        <div className="row weeks-actions">
          <button type="button" className="btn btn-primary" onClick={() => void save()}>
            <Download size={16} aria-hidden="true" /> {L('Download picture', 'तस्वीर डाउनलोड करें')}
          </button>
          <CopyImageButton image={draw} />
        </div>
      ) : null}
      {failed ? (
        <ErrorText>{L('This browser could not draw the picture.', 'यह ब्राउज़र तस्वीर नहीं बना सका।')}</ErrorText>
      ) : null}
    </ToolLayout>
  )
}
