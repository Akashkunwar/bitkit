import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { StatusText } from '../../components/StatusText'
import { GAME_ROSTER } from '../../lib/games/roster'
import { awardKeys, statKeys, summarize } from '../../lib/games/summary'
import { useI18n } from '../../lib/i18n'
import { useUndo } from '../../lib/undo'
import { reloadGamePrefs } from '../games/engine/gamePrefs'
import { GameSettingsFields } from '../games/engine/GameSettings'
import { reloadMuted } from '../games/engine/sound'
import { erase, read, storedKeys, write } from '../games/engine/store'

/** Sound, touch buttons and colours of the games, and a way to start all scores afresh. */
export function GamesPanel({ version }: { version: number }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const undo = useUndo()
  const [kept, setKept] = useState(0)
  const [named, setNamed] = useState(false)
  const [asking, setAsking] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  const count = useCallback(() => {
    const keys = storedKeys()
    setKept(summarize(keys, (key) => read<unknown>(key, null)).length)
    setNamed(awardKeys(keys).length > 0)
  }, [])
  useEffect(() => {
    // A restored backup wrote these behind the games' back.
    reloadGamePrefs()
    reloadMuted()
    count()
  }, [count, version])

  const clear = () => {
    const keys = storedKeys()
    const before = [...Object.keys(GAME_ROSTER).flatMap((root) => statKeys(root, keys)), ...awardKeys(keys)].map(
      (key) => [key, read<unknown>(key, null)] as const,
    )
    before.forEach(([key]) => erase(key))
    count()
    setAsking(false)
    setStatus(L('All scores, badges and names are cleared.', 'सारे स्कोर, बैज और नाम मिटा दिए गए।'))
    undo.push({
      label: L('Game scores cleared', 'खेलों के स्कोर मिटाए गए'),
      undo: () => {
        before.forEach(([key, value]) => write(key, value))
        count()
        setStatus(null)
      },
    })
  }

  return (
    <section className="panel" id="games" aria-labelledby="games-title">
      <h2 id="games-title">{L('Games', 'खेल')}</h2>
      <GameSettingsFields />
      <h3>{L('Scores', 'स्कोर')}</h3>
      <p className="hint">
        {kept
          ? L(
              `Best scores, past results and counts are kept for ${kept} ${kept === 1 ? 'game' : 'games'}, on this device only.`,
              `${kept} खेलों के सबसे अच्छे स्कोर, पिछले नतीजे और गिनती रखी है, सिर्फ़ इसी डिवाइस पर।`,
            )
          : L('No game scores are kept yet.', 'अभी किसी खेल का स्कोर नहीं रखा है।')}{' '}
        <Link to="/game-stats">{L('See game statistics', 'खेल के आँकड़े देखें')}</Link>
      </p>
      {asking ? (
        <>
          <p>
            {L(
              'Clear the scores of every game, the badges, and the names in the top ten lists? Unfinished games and your settings stay.',
              'सभी खेलों के स्कोर, बैज और टॉप टेन के नाम मिटाएँ? अधूरे खेल और आपकी सेटिंग बनी रहेंगी।',
            )}
          </p>
          <div className="row">
            <button type="button" className="btn btn-danger" onClick={clear}>
              {L('Yes, clear all scores', 'हाँ, सारे स्कोर मिटाएँ')}
            </button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              {L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </>
      ) : kept || named ? (
        <div className="row">
          <button type="button" className="btn" onClick={() => setAsking(true)}>
            {L('Clear all game scores', 'सारे खेलों के स्कोर मिटाएँ')}
          </button>
        </div>
      ) : null}
      <StatusText>{status}</StatusText>
    </section>
  )
}
