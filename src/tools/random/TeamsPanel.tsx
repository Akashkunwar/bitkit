import { useI18n } from '../../lib/i18n'
import { makeTeams } from '../../lib/randomize'
import { CountField } from '../timers/fields'

type Props = {
  names: string[]
  count: number
  onCount: (count: number) => void
  teams: string[][]
  onTeams: (teams: string[][]) => void
  onShuffle: () => void
}

export function TeamsPanel({ names, count, onCount, teams, onTeams, onShuffle }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const few = names.length < 2
  return (
    <>
      <div className="random-controls">
        <CountField label={L('Teams', 'टीमें')} value={count} low={2} high={50} onChange={onCount} />
        <button
          type="button"
          className="btn btn-primary"
          disabled={few}
          onClick={() => onTeams(makeTeams(names, Math.min(count, names.length)))}
        >
          {L('Split', 'बाँटें')}
        </button>
        <button type="button" className="btn" disabled={few} onClick={onShuffle}>
          {L('Just shuffle', 'सिर्फ़ फेंटें')}
        </button>
      </div>
      {few ? <p className="hint">{L('Add at least two names.', 'कम से कम दो नाम जोड़ें।')}</p> : null}
      {!few && count > names.length ? (
        <p className="hint">
          {L(
            `With ${names.length} names there can be ${names.length} teams at most.`,
            `${names.length} नामों से ज़्यादा से ज़्यादा ${names.length} टीमें बन सकती हैं।`,
          )}
        </p>
      ) : null}
      {teams.length ? (
        <div className="grid-tools random-teams">
          {teams.map((team, i) => (
            <div key={i} className="panel">
              <p className="field-label">
                {L(`Team ${i + 1}`, `टीम ${i + 1}`)} · {team.length}
              </p>
              <ul className="plain-list">
                {team.map((member, at) => (
                  <li key={at} dir="auto">
                    {member}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </>
  )
}
