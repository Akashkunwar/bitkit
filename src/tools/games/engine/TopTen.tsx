import { useId, useState, type FormEvent } from 'react'
import { Medal, Trash2, Undo2, X } from 'lucide-react'
import { cleanName, countsWins, NAME_LENGTH, type TopEntry } from '../../../lib/games/topTen'
import { gameKind } from '../../../lib/games/roster'
import { useI18n } from '../../../lib/i18n'
import { GameDialog } from './GameDialog'
import { write } from './store'
import { topOf, usedNames, type TopTen } from './useTopTen'
import { dateLocale } from '../../../lib/numberStyle'
import './awards.css'

function useWords() {
  const { language } = useI18n()
  const hi = language === 'hi'
  return { hi, L: (en: string, hindi: string) => (hi ? hindi : en) }
}

/** "3 wins", or "3 solved" for a puzzle. */
function winsText(id: string, count: number, hi: boolean) {
  if (gameKind(id, 'none') === 'solve') return hi ? `${count} पूरे` : `${count} solved`
  return hi ? `${count} जीत` : `${count} ${count === 1 ? 'win' : 'wins'}`
}

/** Asks who played, with the names used lately one press away. */
function NameForm({ top, format }: { top: TopTen; format: (value: number) => string }) {
  const { hi, L } = useWords()
  const fieldId = useId()
  const [typed, setTyped] = useState('')
  const [names] = useState(usedNames)
  const { ticket, save } = top
  if (!ticket) return null
  const name = cleanName(typed)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save(name)
  }
  return (
    <form className="top-form" onSubmit={submit}>
      <p>
        {ticket.score === null
          ? L('Who won? Their wins are counted here.', 'कौन जीता? उनकी जीत यहाँ गिनी जाएगी।')
          : L(
              `${format(ticket.score)} is number ${ticket.place} on this device. Who played?`,
              `${format(ticket.score)} इस डिवाइस पर नंबर ${ticket.place} है। कौन खेला?`,
            )}
      </p>
      {names.length ? (
        <div className="top-names" role="group" aria-label={L('Names used before', 'पहले के नाम')}>
          {names.map((other) => (
            <button key={other} type="button" className="btn btn-sm" onClick={() => save(other)} dir="auto">
              {other}
            </button>
          ))}
        </div>
      ) : null}
      <div className="top-name">
        <label htmlFor={fieldId}>{L('Name or initials', 'नाम या छोटा नाम')}</label>
        <input
          id={fieldId}
          className="text-input"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="done"
          dir="auto"
          aria-describedby={`${fieldId}-hint`}
        />
        <button type="submit" className="btn btn-primary" disabled={!name}>
          {L('Save', 'सहेजें')}
        </button>
      </div>
      <p id={`${fieldId}-hint`} className="hint">
        {typed.trim() && name !== typed.trim()
          ? hi
            ? `नाम ऐसे दिखेगा: ${name}`
            : `Shown as: ${name}`
          : L(
              `Up to ${NAME_LENGTH} letters. Kept on this device only.`,
              `${NAME_LENGTH} अक्षर तक। सिर्फ़ इसी डिवाइस पर।`,
            )}
      </p>
    </form>
  )
}

/** One list, with a way to take a line out and bring it back. */
export function TopList({
  id,
  format,
  mark,
}: {
  id: string
  format: (value: number) => string
  /** When the line just added was made, to pick it out. */
  mark?: number
}) {
  const { hi, L } = useWords()
  const [undo, setUndo] = useState<{ list: TopEntry[]; said: string } | null>(null)
  const [, redraw] = useState(0)
  const list = topOf(id)
  const wins = countsWins(id)
  const put = (next: TopEntry[], before: TopEntry[] | null, said = '') => {
    write(`${id}.top`, next)
    setUndo(before ? { list: before, said } : null)
    redraw((count) => count + 1)
  }
  const day = (at: number) =>
    at
      ? new Date(at).toLocaleDateString(dateLocale(hi ? 'hi' : 'en'), {
          day: 'numeric',
          month: 'short',
          year: '2-digit',
        })
      : ''
  return (
    <div className="top-list">
      {list.length ? (
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">{L('Place', 'स्थान')}</span>
              </th>
              <th scope="col">{L('Name', 'नाम')}</th>
              <th scope="col">{wins ? L('Total', 'कुल') : L('Score', 'स्कोर')}</th>
              <th scope="col">{wins ? L('Last', 'आखिरी') : L('Day', 'दिन')}</th>
              <td />
            </tr>
          </thead>
          <tbody>
            {list.map((entry, index) => (
              <tr key={`${entry.at}-${entry.name}`} data-new={mark && entry.at === mark ? '' : undefined}>
                <td>{index + 1}</td>
                <th scope="row" dir="auto">
                  {entry.name}
                </th>
                <td>{wins ? winsText(id, entry.score, hi) : format(entry.score)}</td>
                <td>{day(entry.at)}</td>
                <td>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={L(
                      `Remove number ${index + 1}, ${entry.name}`,
                      `नंबर ${index + 1}, ${entry.name} को हटाएँ`,
                    )}
                    onClick={() =>
                      put(
                        list.filter((other) => other !== entry),
                        list,
                        L(`${entry.name} removed.`, `${entry.name} हटाया गया।`),
                      )
                    }
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : undo ? null : (
        <p>
          {wins
            ? L('No names yet. Win a game and add yours.', 'अभी कोई नाम नहीं है। एक खेल जीतें और अपना नाम जोड़ें।')
            : L(
                'No names yet. Finish a game and add yours.',
                'अभी कोई नाम नहीं है। एक खेल पूरा करें और अपना नाम जोड़ें।',
              )}
        </p>
      )}
      <div className="top-foot">
        <span role="status">{undo?.said}</span>
        {undo ? (
          <button type="button" className="btn btn-sm" onClick={() => put(undo.list, null)}>
            <Undo2 size={14} aria-hidden="true" /> {L('Undo', 'वापस लाएँ')}
          </button>
        ) : null}
        {list.length > 1 ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => put([], list, L('List cleared.', 'सूची मिटा दी गई।'))}
          >
            <Trash2 size={14} aria-hidden="true" /> {L('Clear the list', 'सूची मिटाएँ')}
          </button>
        ) : null}
      </div>
    </div>
  )
}

export function TopTenDialog({
  id,
  title,
  level,
  format,
  top,
  onClose,
}: {
  id: string
  title: string
  level: string
  format: (value: number) => string
  top: TopTen
  onClose: () => void
}) {
  const { L } = useWords()
  const mine = top.ticket?.id === id ? top.ticket : null
  const name = level ? `${title}, ${level}` : title
  return (
    <GameDialog title={`${L('Top ten', 'टॉप टेन')}: ${name}`} onClose={onClose} className="top-ten">
      {mine && !mine.name ? <NameForm top={top} format={format} /> : null}
      {mine?.name ? (
        <div className="top-saved">
          <p role="status">
            {mine.place
              ? L(`Saved. ${mine.name} is number ${mine.place}.`, `सहेजा गया। ${mine.name} नंबर ${mine.place} पर।`)
              : L(`Saved for ${mine.name}.`, `${mine.name} के लिए सहेजा गया।`)}
          </p>
          <button type="button" className="btn btn-sm" onClick={top.rename}>
            {L('Change the name', 'नाम बदलें')}
          </button>
        </div>
      ) : null}
      <TopList key={mine?.name ?? ''} id={id} format={format} mark={mine?.name ? mine.at : undefined} />
    </GameDialog>
  )
}

/** On the result: the place this run took, and a press away from putting a name to it. */
export function TopTenButton({ top, onOpen }: { top: TopTen; onOpen: () => void }) {
  const { L } = useWords()
  const { ticket } = top
  if (!ticket) return null
  return (
    <button type="button" className="game-award" onClick={onOpen}>
      <Medal size={15} aria-hidden="true" />
      {ticket.name
        ? ticket.place
          ? L(`No. ${ticket.place}: ${ticket.name}`, `नं. ${ticket.place}: ${ticket.name}`)
          : ticket.name
        : ticket.score === null
          ? L('Add a name to this win', 'इस जीत पर नाम लिखें')
          : L(`No. ${ticket.place} here. Add a name`, `यहाँ नं. ${ticket.place}। नाम लिखें`)}
    </button>
  )
}
