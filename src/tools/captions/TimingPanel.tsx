import { useState } from 'react'
import { Timer } from 'lucide-react'
import {
  CaptionError,
  changeFrameRate,
  FRAME_RATES,
  parseClock,
  shiftCues,
  showClock,
  sortCues,
  twoPointSync,
  type Cue,
} from '../../lib/captions'
import { ErrorText } from '../../components/ErrorText'
import type { Player } from '../../lib/usePlayer'
import type { Translate } from '../audio/messages'
import type { CueHistory, Row } from './useCueHistory'
import { useResult } from './useResult'

type Props = {
  history: CueHistory
  player: Player
  selected: number | null
  L: Translate
}

export function TimingPanel({ history, player, selected, L }: Props) {
  const { rows, change } = history
  const [shift, setShift] = useState('0.5')
  const [from, setFrom] = useState<'all' | 'selected'>('all')
  const [madeFor, setMadeFor] = useState('25')
  const [plays, setPlays] = useState('23.976')
  const [problem, setProblem] = useState<string | null>(null)
  const { say, result } = useResult()
  const at = rows.findIndex((row) => row.id === selected)
  const amount = Number(shift.replace(',', '.'))
  const badShift = !shift.trim() || !Number.isFinite(amount)

  const move = (direction: 1 | -1) => {
    const start = from === 'selected' && at >= 0 ? at : 0
    const by = direction * amount
    change((list) => sortCues([...list.slice(0, start), ...shiftCues(list.slice(start), by)]))
    // Nothing can start before zero, so those lines are held there and no longer keep their distance.
    const early = rows.slice(start).filter((row) => row.start + by < -0.0005).length
    const size = Math.abs(amount)
    say(
      'move',
      (by > 0
        ? L(`Moved ${size} s later.`, `${size} सेकंड बाद किया।`)
        : L(`Moved ${size} s earlier.`, `${size} सेकंड पहले किया।`)) +
        (early
          ? L(
              ` ${early === 1 ? 'One line would have started' : `${early} lines would have started`} before 0:00, so check the first ones. Undo puts them back.`,
              ` ${early} लाइनें 0:00 से पहले चली जातीं, इसलिए शुरू की लाइनें जाँच लें। “पीछे लें” से वापस आ जाएँगी।`,
            )
          : ''),
    )
  }

  const rate = (id: string) => FRAME_RATES.find((item) => item.id === id)!.value

  return (
    <section className="panel cap-panel" aria-label={L('Timing', 'समय')}>
      <div className="panel-section">
        <h2>{L('Move every line', 'हर लाइन खिसकाएँ')}</h2>
        <div className="cap-shift">
          <label className="field">
            <span>{L('Seconds', 'सेकंड')}</span>
            <input inputMode="decimal" value={shift} onChange={(e) => setShift(e.target.value)} />
          </label>
          <button type="button" className="btn" disabled={badShift || !amount} onClick={() => move(-1)}>
            {L('Earlier', 'पहले')}
          </button>
          <button type="button" className="btn" disabled={badShift || !amount} onClick={() => move(1)}>
            {L('Later', 'बाद में')}
          </button>
        </div>
        {at > 0 ? (
          <label className="switch">
            <input
              type="checkbox"
              checked={from === 'selected'}
              onChange={(e) => setFrom(e.target.checked ? 'selected' : 'all')}
            />
            {L(`Only from line ${at + 1} on`, `सिर्फ़ लाइन ${at + 1} से आगे`)}
          </label>
        ) : null}
        {result('move')}
      </div>

      <div className="panel-section">
        <h2>{L('Match two lines', 'दो लाइनें मिलाएँ')}</h2>
        <p className="hint">
          {L(
            'For subtitles that drift. Say when one early line and one late line are really spoken; everything between follows.',
            'जब सबटाइटल धीरे-धीरे आगे-पीछे हो जाएँ। बताएँ कि एक शुरू की और एक आख़िर की लाइन असल में कब बोली जाती है; बीच की सब उसी हिसाब से चलेंगी।',
          )}
        </p>
        {/* Starts again when lines are added or removed, since the last line is then another one. */}
        <TwoPoints
          key={rows.length}
          rows={rows}
          player={player}
          history={history}
          onDone={(text) => say('match', text)}
          L={L}
        />
        {result('match')}
      </div>

      <div className="panel-section">
        <h2>{L('Change the frame rate', 'फ़्रेम रेट बदलें')}</h2>
        <p className="hint">
          {L(
            'For subtitles made for another copy of the film, such as a 25 fps TV version.',
            'जब सबटाइटल फ़िल्म की दूसरी कॉपी के लिए बने हों, जैसे 25 fps वाली टीवी कॉपी।',
          )}
        </p>
        <div className="cap-rates">
          <label className="field">
            <span>{L('Made for', 'किसके लिए बने')}</span>
            <select value={madeFor} onChange={(e) => setMadeFor(e.target.value)}>
              {FRAME_RATES.map(({ id }) => (
                <option key={id} value={id}>
                  {id} fps
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{L('Your video is', 'आपका वीडियो')}</span>
            <select value={plays} onChange={(e) => setPlays(e.target.value)}>
              {FRAME_RATES.map(({ id }) => (
                <option key={id} value={id}>
                  {id} fps
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn"
            disabled={madeFor === plays}
            onClick={() => {
              try {
                change((list) => changeFrameRate(list, rate(madeFor), rate(plays)))
                setProblem(null)
                say('rate', L(`Changed from ${madeFor} to ${plays} fps.`, `${madeFor} से ${plays} fps किया।`))
              } catch (error) {
                setProblem(error instanceof CaptionError ? error.message : String(error))
              }
            }}
          >
            {L('Change', 'बदलें')}
          </button>
        </div>
        {problem ? <ErrorText>{problem}</ErrorText> : null}
        {result('rate')}
      </div>
    </section>
  )
}

function TwoPoints({
  rows,
  player,
  history,
  onDone,
  L,
}: {
  rows: Row[]
  player: Player
  history: CueHistory
  onDone: (message: string) => void
  L: Translate
}) {
  const [first, setFirst] = useState({ line: 1, to: '' })
  const [last, setLast] = useState({ line: rows.length, to: '' })
  const [problem, setProblem] = useState<string | null>(null)
  const a = rows[first.line - 1] as Cue | undefined
  const b = rows[last.line - 1] as Cue | undefined
  const toA = parseClock(first.to)
  const toB = parseClock(last.to)

  const apply = () => {
    if (!a || !b || toA === null || toB === null) return
    try {
      const next = twoPointSync(rows, { from: a.start, to: toA }, { from: b.start, to: toB })
      history.change(() => next)
      setProblem(null)
      setFirst({ ...first, to: '' })
      setLast({ ...last, to: '' })
      onDone(L('Both lines now match.', 'अब दोनों लाइनें मिल गईं।'))
    } catch {
      setProblem(
        L(
          'The second line must come after the first, both now and in the times you wrote.',
          'दूसरी लाइन पहली के बाद होनी चाहिए, अभी भी और आपके लिखे समय में भी।',
        ),
      )
    }
  }

  const point = (
    name: string,
    value: { line: number; to: string },
    set: (next: { line: number; to: string }) => void,
    cue: Cue | undefined,
    bad: boolean,
  ) => (
    <fieldset className="cap-point">
      <legend>{name}</legend>
      <div className="cap-point-row">
        <label className="field">
          <span>{L('Line number', 'लाइन नंबर')}</span>
          <input
            type="number"
            min={1}
            max={rows.length}
            value={value.line || ''}
            onChange={(e) => set({ ...value, line: Math.round(Number(e.target.value)) })}
          />
        </label>
        <label className="field cap-point-time">
          <span>{L('Really starts at', 'असल में शुरू')}</span>
          <input
            value={value.to}
            placeholder={cue ? showClock(cue.start) : '0:00.000'}
            autoComplete="off"
            aria-invalid={bad}
            onChange={(e) => set({ ...value, to: e.target.value })}
          />
        </label>
        <button
          type="button"
          className="icon-btn"
          aria-label={L(`${name}: use the time in the player`, `${name}: प्लेयर का समय लें`)}
          title={L('Use the time in the player', 'प्लेयर का समय लें')}
          onClick={() => set({ ...value, to: showClock(player.now()) })}
        >
          <Timer size={16} aria-hidden="true" />
        </button>
      </div>
      <p className="hint cap-point-text">
        {cue
          ? `${showClock(cue.start, 1)}  ${cue.text}`
          : L(`Choose a line from 1 to ${rows.length}.`, `1 से ${rows.length} तक की लाइन चुनें।`)}
      </p>
      {bad ? (
        <p className="status-bad" role="alert">
          {L('Write a time like 1:23.5', 'समय ऐसे लिखें: 1:23.5')}
        </p>
      ) : null}
    </fieldset>
  )

  return (
    <>
      <div className="cap-points">
        {point(L('An early line', 'शुरू की लाइन'), first, setFirst, a, first.to.trim() !== '' && toA === null)}
        {point(L('A late line', 'आख़िर की लाइन'), last, setLast, b, last.to.trim() !== '' && toB === null)}
      </div>
      {problem ? <ErrorText>{problem}</ErrorText> : null}
      <button
        type="button"
        className="btn"
        disabled={!a || !b || toA === null || toB === null || first.line === last.line}
        onClick={apply}
      >
        {L('Match these two', 'इन दोनों को मिलाएँ')}
      </button>
    </>
  )
}
