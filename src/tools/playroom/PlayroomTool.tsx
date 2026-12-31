import '../../gameStyles'
import { useMemo, useState } from 'react'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { ToolLayout } from '../../components/ToolLayout'
import { BoardTimer } from './BoardTimer'
import { Bracket } from './Bracket'
import { CatPlay } from './CatPlay'
import { Charades } from './Charades'
import { ClassroomCountdown } from './ClassroomCountdown'
import { ClassroomScreen } from './ClassroomScreen'
import { DiceRoll } from './DiceRoll'
import { Hunger } from './Hunger'
import { Imposter } from './Imposter'
import { Meditation } from './Meditation'
import { NotationRoll } from './NotationRoll'
import { Race } from './Race'
import { Scoreboard } from './Scoreboard'
import { RACES, splitList, type RaceMode } from './shared'
import { WhiteElephant } from './WhiteElephant'

type Mode =
  | 'screen'
  | 'countdown'
  | 'score'
  | 'meditate'
  | 'dice'
  | 'notation'
  | 'board'
  | 'imposter'
  | 'charades'
  | 'elephant'
  | 'cats'
  | 'bracket'
  | 'hunger'
  | RaceMode

const ALL: Mode[] = [
  'screen',
  'countdown',
  'score',
  'meditate',
  'dice',
  'notation',
  'board',
  'imposter',
  'charades',
  'elephant',
  'cats',
  'bracket',
  'hunger',
  ...RACES.map((race) => race.mode),
]

/** The picker shows one entry for all the races; the race itself switches between them. */
const GROUPS: { label: string; items: { value: Mode; label: string }[] }[] = [
  {
    label: 'Classroom',
    items: [
      { value: 'screen', label: 'Name picker' },
      { value: 'countdown', label: 'Countdown' },
      { value: 'score', label: 'Scoreboard' },
    ],
  },
  {
    label: 'Timers',
    items: [
      { value: 'board', label: 'Turn timer' },
      { value: 'meditate', label: 'Meditation' },
    ],
  },
  {
    label: 'Dice',
    items: [
      { value: 'dice', label: 'Dice' },
      { value: 'notation', label: 'Dice notation' },
    ],
  },
  {
    label: 'Party',
    items: [
      { value: 'imposter', label: 'Imposter' },
      { value: 'charades', label: 'Charades' },
      { value: 'elephant', label: 'White elephant' },
      { value: 'bracket', label: 'Bracket' },
      { value: 'horse', label: 'Races' },
      { value: 'hunger', label: 'Last one standing' },
      { value: 'cats', label: 'Cat toy' },
    ],
  },
]

const isRace = (mode: Mode): mode is RaceMode => RACES.some((race) => race.mode === mode)

export default function PlayroomTool() {
  const [mode, setMode] = useQueryMode(ALL, 'screen')
  const [roster, setRoster] = useState('Asha\nDev\nMina\nRohit\nLeena\nOmar')
  useDraft('playroom', roster, setRoster)
  const names = useMemo(() => splitList(roster), [roster])
  const roster$ = { names, roster, onRoster: setRoster }
  const selected = (value: Mode) => value === mode || (value === 'horse' && isRace(mode))

  return (
    <ToolLayout
      title="Party games"
      lede="A name picker, timers, dice, party games, and races for a room full of people."
    >
      <div className="room">
        <label className="field room-select">
          <span>Game</span>
          <select value={isRace(mode) ? 'horse' : mode} onChange={(event) => setMode(event.target.value as Mode)}>
            {GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.items.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <nav className="room-picker" aria-label="Game">
          {GROUPS.map((group) => (
            <div key={group.label} className="room-group" role="radiogroup" aria-label={group.label}>
              <span className="room-group-label">{group.label}</span>
              <div className="room-chips">
                {group.items.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={selected(item.value)}
                    className="room-chip"
                    onClick={() => setMode(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        {mode === 'screen' ? <ClassroomScreen {...roster$} /> : null}
        {mode === 'countdown' ? <ClassroomCountdown /> : null}
        {mode === 'score' ? <Scoreboard {...roster$} /> : null}
        {mode === 'meditate' ? <Meditation /> : null}
        {mode === 'dice' ? <DiceRoll /> : null}
        {mode === 'notation' ? <NotationRoll /> : null}
        {mode === 'board' ? <BoardTimer {...roster$} /> : null}
        {mode === 'imposter' ? <Imposter {...roster$} /> : null}
        {mode === 'charades' ? <Charades /> : null}
        {mode === 'elephant' ? <WhiteElephant {...roster$} /> : null}
        {mode === 'cats' ? <CatPlay /> : null}
        {mode === 'bracket' ? <Bracket {...roster$} /> : null}
        {isRace(mode) ? <Race mode={mode} onMode={setMode} /> : null}
        {mode === 'hunger' ? <Hunger {...roster$} /> : null}
      </div>
    </ToolLayout>
  )
}
