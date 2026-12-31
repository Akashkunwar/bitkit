import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { ListPlus, Merge, Play, Scissors, Trash2 } from 'lucide-react'
import { cueProblems, insertAfter, joinNext, showClock, sortCues, splitCue, type CueProblem } from '../../lib/captions'
import { usePlayerValue, type Player } from '../../lib/usePlayer'
import type { Translate } from '../audio/messages'
import { TimeField } from './TimeField'
import { newRowId, type CueHistory, type Row } from './useCueHistory'

type Props = {
  history: CueHistory
  player: Player
  selected: number | null
  onSelect: (id: number | null) => void
  L: Translate
}

function problemText(problem: CueProblem, L: Translate): string {
  if (problem === 'backwards') return L('Ends before it starts', 'शुरू होने से पहले खत्म')
  if (problem === 'overlap') return L('Overlaps the next line', 'अगली लाइन पर चढ़ रही है')
  if (problem === 'fast') return L('Too short to read', 'पढ़ने के लिए समय कम')
  if (problem === 'long') return L('Long line', 'लंबी लाइन')
  return L('No words yet', 'अभी शब्द नहीं')
}

export function CueList({ history, player, selected, onSelect, L }: Props) {
  const { rows, change } = history
  const box = useRef<HTMLOListElement>(null)

  const problems = useMemo(() => rows.map((_, i) => cueProblems(rows, i)), [rows])
  const activeId = usePlayerValue(
    player,
    useCallback(
      (p: Player) => {
        const time = p.now()
        return rows.find((row) => time >= row.start && time < row.end)?.id ?? null
      },
      [rows],
    ),
  )

  // Follows the player by moving the list only, never the page.
  useEffect(() => {
    const list = box.current
    if (!list || activeId === null || !player.playing || list.contains(document.activeElement)) return
    const item = list.querySelector<HTMLElement>(`[data-id="${activeId}"]`)
    if (!item) return
    const top = item.offsetTop - list.offsetTop
    if (top < list.scrollTop || top + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: top - list.clientHeight / 3 })
    }
  }, [activeId, player])

  const choose = useCallback(
    (row: Row) => {
      onSelect(row.id)
      if (player.hasMedia && !player.playing) player.seek(row.start + 0.001)
    },
    [onSelect, player],
  )

  return (
    <ol className="cap-list" ref={box} aria-label={L('Subtitle lines', 'सबटाइटल की लाइनें')} tabIndex={-1}>
      {rows.map((row, index) =>
        row.id === selected ? (
          <li key={row.id} data-id={row.id} className="cap-item" data-open="true" data-active={row.id === activeId}>
            <CueEditor
              row={row}
              index={index}
              rows={rows}
              problems={problems[index]}
              player={player}
              change={change}
              onSelect={onSelect}
              L={L}
            />
          </li>
        ) : (
          <CueRow
            key={row.id}
            row={row}
            index={index}
            active={row.id === activeId}
            problems={problems[index].map((problem) => problemText(problem, L)).join('. ')}
            onChoose={choose}
          />
        ),
      )}
    </ol>
  )
}

const CueRow = memo(function CueRow({
  row,
  index,
  active,
  problems,
  onChoose,
}: {
  row: Row
  index: number
  active: boolean
  problems: string
  onChoose: (row: Row) => void
}) {
  return (
    <li data-id={row.id} className="cap-item" data-active={active}>
      <button type="button" className="cap-line" onClick={() => onChoose(row)}>
        <span className="cap-number">{index + 1}</span>
        <span className="cap-time">
          {showClock(row.start, 1)} – {showClock(row.end, 1)}
        </span>
        <span className="cap-words">{row.text}</span>
        {problems ? <span className="cap-problem">{problems}</span> : null}
      </button>
    </li>
  )
})

function CueEditor({
  row,
  index,
  rows,
  problems,
  player,
  change,
  onSelect,
  L,
}: {
  row: Row
  index: number
  rows: Row[]
  problems: CueProblem[]
  player: Player
  change: CueHistory['change']
  onSelect: (id: number | null) => void
  L: Translate
}) {
  const box = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const field = area.current
    if (!field) return
    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight + 2}px`
  }, [row.text])

  // Opening a line replaces the button that was pressed, so the focus has to go somewhere. On a phone the keyboard
  // stays down unless there is nothing written yet.
  useEffect(() => {
    const typing = !area.current?.value || window.matchMedia('(pointer: fine)').matches
    const target = typing ? area.current : box.current
    target?.focus({ preventScroll: true })
  }, [])

  const add = () => {
    const id = newRowId()
    change((list) => insertAfter(list, index).map((cue, i) => (i === index + 1 ? { ...cue, id } : cue)))
    onSelect(id)
  }

  const setTime = (patch: { start?: number; end?: number }, key: string) =>
    change((list) => sortCues(list.map((other) => (other.id === row.id ? { ...other, ...patch } : other))), key)

  // A start moved past the end takes the end with it.
  const setStart = (start: number) =>
    setTime({ start, end: start < row.end ? row.end : start + Math.max(0.5, row.end - row.start) }, `start:${row.id}`)

  return (
    <div className="cap-editor" ref={box} tabIndex={-1}>
      <div className="cap-editor-head">
        <strong>{L(`Line ${index + 1}`, `लाइन ${index + 1}`)}</strong>
        <button type="button" className="btn btn-ghost" onClick={() => onSelect(null)}>
          {L('Done', 'हो गया')}
        </button>
      </div>
      <label className="field">
        <span className="visually-hidden">{L('Words', 'शब्द')}</span>
        <textarea
          ref={area}
          rows={2}
          value={row.text}
          placeholder={L('Type what is said', 'जो बोला गया वह लिखें')}
          onChange={(e) => {
            const text = e.target.value
            change((list) => list.map((other) => (other.id === row.id ? { ...other, text } : other)), `text:${row.id}`)
          }}
        />
      </label>
      <div className="cap-times">
        <TimeField
          label={L('Starts', 'शुरू')}
          value={row.start}
          onChange={setStart}
          onNow={() => setStart(player.now())}
          L={L}
        />
        <TimeField
          label={L('Ends', 'खत्म')}
          value={row.end}
          onChange={(end) => setTime({ end }, `end:${row.id}`)}
          onNow={() => setTime({ end: player.now() }, `end:${row.id}`)}
          L={L}
        />
      </div>
      {problems.length ? (
        <p className="cap-problem" role="status">
          {problems.map((problem) => problemText(problem, L)).join('. ')}.
        </p>
      ) : null}
      <div className="row cap-actions">
        <button type="button" className="btn" onClick={() => player.play(row.start, row.end)}>
          <Play size={16} aria-hidden="true" />
          {L('Play line', 'लाइन चलाएँ')}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!/\S\s*\S/.test(row.text)}
          title={L('Splits where the cursor is, or in the middle', 'कर्सर की जगह से, या बीच से बाँटता है')}
          onClick={() => change((list) => splitCue(list, index, area.current?.selectionStart, player.now()))}
        >
          <Scissors size={16} aria-hidden="true" />
          {L('Split', 'बाँटें')}
        </button>
        <button
          type="button"
          className="btn"
          disabled={index === rows.length - 1}
          onClick={() => change((list) => joinNext(list, index))}
        >
          <Merge size={16} aria-hidden="true" />
          {L('Join with next', 'अगली से जोड़ें')}
        </button>
        <button type="button" className="btn" onClick={add}>
          <ListPlus size={16} aria-hidden="true" />
          {L('Add after', 'बाद में जोड़ें')}
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            onSelect(rows[index + 1]?.id ?? rows[index - 1]?.id ?? null)
            change((list) => list.filter((other) => other.id !== row.id))
          }}
        >
          <Trash2 size={16} aria-hidden="true" />
          {L('Delete', 'हटाएँ')}
        </button>
      </div>
    </div>
  )
}
