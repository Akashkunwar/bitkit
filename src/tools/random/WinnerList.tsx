import { NotSaved } from '../../components/NotSaved'
import { useI18n } from '../../lib/i18n'
import { showDate } from '../../lib/numberStyle'
import { putBack } from '../../lib/savedList'
import { useCopied } from '../../lib/useCopied'
import { useUndo } from '../../lib/undo'
import type { Saved } from '../../lib/useSaved'
import type { Winner } from '../../lib/winners'

export function WinnerList({ saved }: { saved: Saved<Winner[]> }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const { copied, copy } = useCopied()
  const winners = saved.value
  const when = (at: number) =>
    showDate(new Date(at), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }, language)
  const text = winners.map(({ name, at }) => `${name}\t${when(at)}`).join('\n')

  const clear = () => {
    const ids = new Set(winners.map(({ id }) => id))
    saved.change((list) => list.filter(({ id }) => !ids.has(id)))
    push({
      label: L('Winners cleared', 'विजेताओं की सूची साफ़ हुई'),
      undo: () => saved.change((list) => putBack(list, winners, ids)),
    })
  }

  return (
    <>
      <NotSaved failed={saved.failed} text={text} onRetry={saved.retry} />
      {winners.length ? (
        <section className="panel random-winners" aria-labelledby="random-winners">
          <h2 id="random-winners">{L('Winners so far', 'अब तक के विजेता')}</h2>
          {/* A long list scrolls inside, so it can be reached with the keyboard as well. */}
          <ol tabIndex={0} aria-labelledby="random-winners">
            {winners.map(({ id, name, at }) => (
              <li key={id}>
                <strong dir="auto">{name}</strong>
                <span>{when(at)}</span>
              </li>
            ))}
          </ol>
          <div className="row">
            <button type="button" className="btn" onClick={() => void copy(text)}>
              {copied ? L('Copied', 'कॉपी हो गया') : L('Copy the list', 'सूची कॉपी करें')}
            </button>
            <button type="button" className="btn-ghost" onClick={clear}>
              {L('Clear the list', 'सूची साफ़ करें')}
            </button>
          </div>
        </section>
      ) : null}
    </>
  )
}
