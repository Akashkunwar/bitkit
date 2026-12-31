import { useMemo, useRef, useState } from 'react'
import { PresetBar } from '../../components/PresetBar'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { getPref } from '../../lib/db'
import { handoffText } from '../../lib/handoff'
import { useI18n } from '../../lib/i18n'
import {
  joinEntries,
  MOST_NUMBERS,
  parseEntries,
  readWeight,
  shuffle,
  SIDES,
  type DrawProblem,
} from '../../lib/randomize'
import { within } from '../../lib/shareLink'
import { useUndo } from '../../lib/undo'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemembered } from '../../lib/useRemembered'
import { useSaved } from '../../lib/useSaved'
import { MOST_WINNERS, readWinners, WINNERS_KEY } from '../../lib/winners'
import { ColorsPanel } from './ColorsPanel'
import { DicePanel } from './DicePanel'
import { NamesPanel } from './NamesPanel'
import { NumbersPanel } from './NumbersPanel'
import { TeamsPanel } from './TeamsPanel'
import { WheelPanel } from './WheelPanel'
import { WinnerList } from './WinnerList'
import './random.css'

const MODE_IDS = ['wheel', 'teams', 'dice', 'number', 'names', 'colors'] as const
type Mode = (typeof MODE_IDS)[number]

const MODE_NAMES: Record<Mode, { en: string; hi: string }> = {
  wheel: { en: 'Wheel', hi: 'पहिया' },
  teams: { en: 'Teams', hi: 'टीमें' },
  dice: { en: 'Dice & coins', hi: 'पासा और सिक्का' },
  number: { en: 'Numbers', hi: 'संख्याएँ' },
  names: { en: 'Names', hi: 'नाम' },
  colors: { en: 'Colours', hi: 'रंग' },
}

const SAMPLE = 'Asha\nRohan\nMaya\nKabir\nNina\nArjun'

const wholeWithin = (low: number, high: number) => (value: number) =>
  Number.isInteger(value) && within(low, high)(value)

export default function RandomTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'wheel')
  const [text, setText] = useState(SAMPLE)
  const [winner, setWinner] = useState<string | null>(null)
  const [removeWinner, setRemoveWinner] = useState(false)
  const [sound, setSound] = useState(true)
  const winners = useSaved(WINNERS_KEY, readWinners)

  const [teamCount, setTeamCount] = useState(2)
  const [teams, setTeams] = useState<string[][]>([])

  const [sides, setSides] = useState(6)
  const [diceCount, setDiceCount] = useState(2)
  const [dice, setDice] = useState<number[]>([])
  const [coins, setCoins] = useState<string[]>([])

  const [min, setMin] = useState('1')
  const [max, setMax] = useState('100')
  const [howMany, setHowMany] = useState('1')
  const [unique, setUnique] = useState(true)
  const [drawn, setDrawn] = useState<number[] | DrawProblem | null>(null)

  /** A changed list draws the wheel anew, so the last result no longer matches the pointer. */
  const changeText = (next: string) => {
    setText(next)
    setWinner(null)
  }

  // A box that is empty or half typed is NaN here, and is not let back in.
  const typed = (value: string) => (value.trim() ? Number(value) : Number.NaN)
  useRemembered('random', {
    text: [text, changeText],
    removeWinner: [removeWinner, setRemoveWinner],
    sound: [sound, setSound],
    teams: [teamCount, setTeamCount, wholeWithin(2, 50)],
    sides: [sides, setSides, SIDES],
    dice: [diceCount, setDiceCount, wholeWithin(1, 20)],
    min: [typed(min), (value) => setMin(String(value)), Number.isSafeInteger],
    max: [typed(max), (value) => setMax(String(value)), Number.isSafeInteger],
    howMany: [typed(howMany), (value) => setHowMany(String(value)), wholeWithin(1, MOST_NUMBERS)],
    unique: [unique, setUnique],
  })

  const latest = useRef(text)
  latest.current = text
  useHandoff((payload) => {
    void handoffText(payload).then(async (sent) => {
      if (!sent) return
      // The list that was here may still be loading.
      const kept = await getPref<{ text?: unknown } | null>('tool-settings:random', null).catch(() => null)
      const before = typeof kept?.text === 'string' ? kept.text : latest.current
      changeText(sent)
      if (before !== SAMPLE && before !== sent)
        push({ label: L('Your list was replaced', 'आपकी सूची बदल गई'), undo: () => changeText(before) })
    })
  })

  const { copied, copy } = useCopied()
  const entries = useMemo(() => parseEntries(text), [text])
  const names = useMemo(() => entries.map((entry) => readWeight(entry).label), [entries])

  const won = (name: string | null) => {
    setWinner(name)
    if (name)
      winners.change((list) => [{ id: crypto.randomUUID(), name, at: Date.now() }, ...list].slice(0, MOST_WINNERS))
  }

  const summary =
    mode === 'teams' && teams.length
      ? teams.map((team, i) => `${L('Team', 'टीम')} ${i + 1}: ${team.join(', ')}`).join('\n')
      : mode === 'wheel' && winner
        ? winner
        : mode === 'dice'
          ? [
              dice.length
                ? L(
                    `Dice: ${dice.join(', ')} (total ${dice.reduce((a, b) => a + b, 0)})`,
                    `पासे: ${dice.join(', ')} (कुल ${dice.reduce((a, b) => a + b, 0)})`,
                  )
                : '',
              coins.length
                ? L(
                    `Coins: ${coins.join(', ')}`,
                    `सिक्के: ${coins.map((face) => (face === 'Heads' ? 'चित' : 'पट')).join(', ')}`,
                  )
                : '',
            ]
              .filter(Boolean)
              .join('\n')
          : mode === 'number' && Array.isArray(drawn)
            ? drawn.join(', ')
            : ''

  const entriesField = (locked: boolean) => (
    <label className="field">
      <span>{L('Entries, one on each line', 'हर पंक्ति में एक नाम')}</span>
      <textarea
        className="code-area"
        rows={mode === 'wheel' ? 8 : 6}
        spellCheck={false}
        dir="auto"
        value={text}
        readOnly={locked}
        onChange={(event) => changeText(event.target.value)}
      />
    </label>
  )

  return (
    <ToolLayout
      title={L('Random picker', 'यादृच्छिक चयन')}
      lede={L(
        'Spin a wheel, split teams, roll dice, draw numbers, or make random names and colours. The draw uses the secure random source of your browser.',
        'पहिया घुमाएँ, टीमें बनाएँ, पासा फेंकें, संख्याएँ निकालें, या नाम और रंग बनाएँ। चुनाव आपके ब्राउज़र के सुरक्षित रैंडम स्रोत से होता है।',
      )}
    >
      <div className="random-mode">
        <Segmented
          label={L('Mode', 'मोड')}
          hideLabel
          value={mode}
          options={MODE_IDS.map((value) => ({ value, label: MODE_NAMES[value][language] }))}
          onChange={setMode}
        />
      </div>

      {mode === 'wheel' ? (
        <>
          <WheelPanel
            text={text}
            onText={setText}
            entriesField={entriesField}
            removeWinner={removeWinner}
            onRemoveWinner={setRemoveWinner}
            sound={sound}
            onSound={setSound}
            winner={winner}
            onWinner={won}
          >
            <PresetBar
              toolId="random"
              title={L('My wheels', 'मेरे पहिए')}
              example={L('Class 7B', 'कक्षा 7B')}
              note={L('The list above is remembered by itself.', 'ऊपर की सूची अपने आप याद रहती है।')}
              fields={{ text: [text, changeText], removeWinner: [removeWinner, setRemoveWinner] }}
              onUse={(name) => {
                const before = { text, removeWinner }
                push({
                  label: L(`Opened ${name}`, `${name} खोला गया`),
                  undo: () => {
                    changeText(before.text)
                    setRemoveWinner(before.removeWinner)
                  },
                })
              }}
            />
          </WheelPanel>
          <WinnerList saved={winners} />
        </>
      ) : null}

      {mode === 'teams' ? (
        <div>
          {entriesField(false)}
          <TeamsPanel
            names={names}
            count={teamCount}
            onCount={setTeamCount}
            teams={teams}
            onTeams={setTeams}
            onShuffle={() => changeText(joinEntries(shuffle(entries)))}
          />
        </div>
      ) : null}

      {mode === 'dice' ? (
        <div>
          <DicePanel
            sides={sides}
            onSides={setSides}
            count={diceCount}
            onCount={setDiceCount}
            dice={dice}
            onDice={setDice}
            coins={coins}
            onCoins={setCoins}
          />
        </div>
      ) : null}

      {mode === 'number' ? (
        <NumbersPanel
          min={min}
          max={max}
          howMany={howMany}
          unique={unique}
          onMin={setMin}
          onMax={setMax}
          onHowMany={setHowMany}
          onUnique={setUnique}
          result={drawn}
          onResult={setDrawn}
        />
      ) : null}

      {mode === 'names' ? <NamesPanel /> : null}
      {mode === 'colors' ? <ColorsPanel /> : null}

      {summary ? (
        <div className="row">
          <button type="button" className="btn" onClick={() => void copy(summary, 'res')}>
            {copied === 'res' ? L('Copied', 'कॉपी हो गया') : L('Copy the result', 'नतीजा कॉपी करें')}
          </button>
        </div>
      ) : null}

      <SendTo from="random" text={summary} />
    </ToolLayout>
  )
}
