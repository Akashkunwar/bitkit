import { useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { DateField } from '../../components/DateField'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import { addPoint, discordStamp, lineShares, nextPair, unfollowers, type ScreenKind } from '../../lib/socialScreens'
import { useCopied } from '../../lib/useCopied'
import { useRemoval } from '../../lib/useRemoval'

const STAMP_STYLES: Record<string, Intl.DateTimeFormatOptions> = {
  t: { timeStyle: 'short' },
  T: { timeStyle: 'medium' },
  d: { dateStyle: 'short' },
  D: { dateStyle: 'long' },
  f: { dateStyle: 'long', timeStyle: 'short' },
  F: { dateStyle: 'full', timeStyle: 'short' },
}

/** What a Discord timestamp tag shows a reader. */
function stampLabel(tag: string, date: Date, locale: string | undefined): string {
  const style = /:([a-zA-Z])>$/.exec(tag)?.[1]
  if (!tag.startsWith('<')) return locale === 'hi' ? 'यूनिक्स सेकंड' : 'Unix seconds'
  if (style === 'R') {
    const minutes = Math.round((date.getTime() - Date.now()) / 60000)
    const ago = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    if (Math.abs(minutes) < 60) return ago.format(minutes, 'minute')
    if (Math.abs(minutes) < 60 * 24) return ago.format(Math.round(minutes / 60), 'hour')
    return ago.format(Math.round(minutes / 1440), 'day')
  }
  return new Intl.DateTimeFormat(locale, STAMP_STYLES[style ?? 'f'] ?? STAMP_STYLES.f).format(date)
}

/** The four small tools beside the pictures: who does not follow back, Discord times, line share and a bias sorter. */
export function Helpers({ kind, title }: { kind: ScreenKind; title: string }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const { copied, copy } = useCopied()
  const [following, setFollowing] = useState('asha\ndev\nmina')
  const [followers, setFollowers] = useState('asha\nmina')
  const [people, setPeople] = useState('Asha, Dev, Mina')
  useDraft('social', { following, followers, people }, (saved) => {
    setFollowing(saved.following)
    setFollowers(saved.followers)
    setPeople(saved.people)
  })
  const [tapCounts, setTaps] = useState<Record<string, number>>({ Asha: 2, Dev: 1 })
  const [scores, setScores] = useState<Record<string, number>>({})
  const [step, setStep] = useState(0)
  const [stampAt, setStampAt] = useState(() => {
    const now = new Date()
    now.setSeconds(0, 0)
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  })
  const members = useMemo(
    () => [
      ...new Set(
        people
          .split(/[,\n]/)
          .map((name) => name.trim())
          .filter(Boolean),
      ),
    ],
    [people],
  )
  const taps = Object.fromEntries(members.map((name) => [name, tapCounts[name] ?? 0]))
  const pair = nextPair(members, step)
  const missing = unfollowers(following.split('\n'), followers.split('\n'))
  const stampDate = new Date(stampAt)
  const stamps = Number.isNaN(stampDate.getTime()) ? [] : discordStamp(stampDate)
  const startOver = L('Start over', 'फिर से शुरू करें')

  return (
    <div className="split">
      <section className="panel stack pf-stack">
        <h2>{title}</h2>
        {kind === 'lists' ? (
          <>
            <label className="field">
              <span>{L('Following, one per line', 'जिन्हें आप फ़ॉलो करते हैं, हर पंक्ति में एक')}</span>
              <textarea
                className="code-area"
                rows={6}
                value={following}
                onChange={(event) => setFollowing(event.target.value)}
              />
            </label>
            <label className="field">
              <span>{L('Followers, one per line', 'आपके फ़ॉलोअर, हर पंक्ति में एक')}</span>
              <textarea
                className="code-area"
                rows={6}
                value={followers}
                onChange={(event) => setFollowers(event.target.value)}
              />
            </label>
          </>
        ) : null}
        {kind === 'stamp' ? (
          <label className="field">
            <span>{L('Date and time', 'तारीख और समय')}</span>
            <DateField withTime value={stampAt} onChange={setStampAt} />
          </label>
        ) : null}
        {kind === 'share' || kind === 'bias' ? (
          <label className="field">
            <span>{L('People, separated by commas', 'लोग, कॉमा से अलग')}</span>
            <input
              className="text-input"
              value={people}
              onChange={(event) => {
                setPeople(event.target.value)
                setStep(0)
              }}
            />
          </label>
        ) : null}
        {kind === 'share' ? (
          <>
            <p className="hint">
              {L('Tap a name each time that person sings a line.', 'जो भी पंक्ति गाए, हर बार उसका नाम दबाएँ।')}
            </p>
            <div className="soc-tap-grid">
              {members.map((member) => (
                <button
                  key={member}
                  type="button"
                  className="btn"
                  onClick={() => setTaps({ ...tapCounts, [member]: (tapCounts[member] ?? 0) + 1 })}
                >
                  {member}
                  <span className="soc-tap-count">{taps[member]}</span>
                </button>
              ))}
            </div>
            <button type="button" className="btn soc-reset" onClick={() => takeOut(tapCounts, setTaps, {})}>
              <RotateCcw size={14} aria-hidden="true" />
              {startOver}
            </button>
          </>
        ) : null}
        {kind === 'bias' ? (
          <>
            {pair ? (
              <>
                <p className="hint">{L('Pick the one you like more.', 'जो ज़्यादा पसंद हो उसे चुनें।')}</p>
                <div className="soc-pick">
                  {pair.map((person) => (
                    <button
                      key={person}
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setScores(addPoint(scores, person))
                        setStep((now) => now + 1)
                      }}
                    >
                      {person}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="hint">
                {L('Add at least two names to start comparing.', 'तुलना के लिए कम से कम दो नाम लिखें।')}
              </p>
            )}
            <button
              type="button"
              className="btn soc-reset"
              disabled={!Object.keys(scores).length}
              onClick={() => {
                takeOut(scores, setScores, {}, { restore: () => setStep(step) })
                setStep(0)
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              {startOver}
            </button>
          </>
        ) : null}
      </section>
      <aside className="panel">
        {kind === 'lists' ? (
          <>
            <div className="toolbar soc-result-head">
              <h2 className="soc-result-title">
                {L('Not following back', 'जो वापस फ़ॉलो नहीं करते')} <span className="muted">· {missing.length}</span>
              </h2>
              {missing.length ? (
                <button type="button" className="btn btn-sm" onClick={() => void copy(missing.join('\n'), 'missing')}>
                  {copied === 'missing' ? L('Copied', 'कॉपी हो गया') : L('Copy list', 'सूची कॉपी करें')}
                </button>
              ) : null}
            </div>
            {missing.length ? (
              <ul className="result-list soc-plain">
                {missing.map((item) => (
                  <li key={item} className="result-row">
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {L('Everyone you follow follows you back.', 'आप जिन्हें फ़ॉलो करते हैं, वे सब आपको फ़ॉलो करते हैं।')}
              </p>
            )}
          </>
        ) : null}
        {kind === 'stamp' ? (
          <ul className="result-list soc-stamps">
            {stamps.map((item) => (
              <li key={item} className="result-row">
                <span className="soc-stamp-text">
                  <code>{item}</code>
                  <span className="soc-stamp-shows">
                    {stampLabel(item, stampDate, language === 'hi' ? 'hi' : undefined)}
                  </span>
                </span>
                <button type="button" className="btn btn-sm" onClick={() => void copy(item, item)}>
                  {copied === item ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {kind === 'share' ? (
          <>
            <h2 className="soc-result-title">{L('Line share', 'किसने कितना गाया')}</h2>
            <ul className="soc-bars">
              {lineShares(taps).map((row) => (
                <li key={row.name}>
                  <span className="soc-bar-name">{row.name}</span>
                  <span className="soc-bar">
                    <span style={{ width: `${row.share * 100}%` }} />
                  </span>
                  <span className="soc-bar-value">{Math.round(row.share * 100)}%</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {kind === 'bias' ? (
          <>
            <h2 className="soc-result-title">{L('Ranking', 'क्रम')}</h2>
            {Object.keys(scores).length ? (
              <ol className="result-list soc-plain soc-rank">
                {Object.entries(scores)
                  .sort((a, b) => b[1] - a[1])
                  .map(([person, points]) => (
                    <li key={person} className="result-row">
                      <span className="soc-rank-name">{person}</span>
                      <span className="muted">
                        {L(`${points} ${points === 1 ? 'pick' : 'picks'}`, `${points} बार चुना`)}
                      </span>
                    </li>
                  ))}
              </ol>
            ) : (
              <p className="muted">
                {L('Picks show up here, most liked first.', 'आपकी पसंद यहाँ दिखेगी, सबसे ज़्यादा पसंद सबसे ऊपर।')}
              </p>
            )}
          </>
        ) : null}
      </aside>
    </div>
  )
}
