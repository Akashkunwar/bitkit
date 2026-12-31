import { useMemo } from 'react'
import { Award, Lock } from 'lucide-react'
import { BADGES, OVERALL, OVERALL_BADGES } from '../../../lib/games/badges'
import { gameRoot } from '../../../lib/games/roster'
import { useI18n } from '../../../lib/i18n'
import { award, earnedBadges } from './awards'
import { GameDialog } from './GameDialog'
import { dateLocale } from '../../../lib/numberStyle'
import './awards.css'

type Words = { id: string; name: readonly [string, string]; how: readonly [string, string] }

/** Badges of one game, or of all games with `all`: the earned ones with their day, the rest with what to do. */
export function BadgeList({ name }: { name: string }) {
  const { language } = useI18n()
  const hi = language === 'hi'
  const at = hi ? 1 : 0
  const have = earnedBadges(name)
  const list: Words[] = name === OVERALL ? OVERALL_BADGES : (BADGES[name] ?? [])
  const day = (when: number) =>
    new Date(when).toLocaleDateString(dateLocale(hi ? 'hi' : 'en'), { day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <ul className="badge-list">
      {list.map((badge) => (
        <li key={badge.id} data-got={have[badge.id] ? '' : undefined}>
          <span className="badge-mark" aria-hidden="true">
            {have[badge.id] ? <Award size={20} /> : <Lock size={16} />}
          </span>
          <div>
            <strong>{badge.name[at]}</strong>
            <span>{badge.how[at]}</span>
            <small>
              {have[badge.id]
                ? hi
                  ? `${day(have[badge.id])} को मिला`
                  : `Earned ${day(have[badge.id])}`
                : hi
                  ? 'अभी नहीं मिला'
                  : 'Not earned yet'}
            </small>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function BadgesDialog({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const root = gameRoot(id)
  // Scores from before badges existed count too.
  useMemo(() => award(root, null), [root])
  const have = earnedBadges(root)
  const all = BADGES[root] ?? []
  const got = all.filter((badge) => have[badge.id]).length
  return (
    <GameDialog title={`${L('Badges', 'बैज')}: ${title}`} onClose={onClose}>
      <p>
        {L(`${got} of ${all.length} earned.`, `${all.length} में से ${got} मिले।`)}{' '}
        {L('They stay on this device.', 'ये इसी डिवाइस पर रहते हैं।')}
      </p>
      <BadgeList name={root} />
    </GameDialog>
  )
}
