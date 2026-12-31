import { useId, useState, useRef } from 'react'
import { Trash2, UserPlus } from 'lucide-react'
import { emptyAuthor, parseNames, splitRow, suggestRow, type Author } from '../../lib/citeNames'
import { useI18n } from '../../lib/i18n'
import { useRemoval } from '../../lib/useRemoval'

type Props = {
  authors: Author[]
  onChange: (authors: Author[]) => void
}

export function AuthorsField({ authors, onChange }: Props) {
  const takeOut = useRemoval()
  const latest = useRef(authors)
  latest.current = authors
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [pasting, setPasting] = useState(false)
  const [list, setList] = useState('')
  const listId = useId()
  const hintId = useId()
  const read = parseNames(list)

  const replace = (index: number, next: Author[]) =>
    onChange([...authors.slice(0, index), ...next, ...authors.slice(index + 1)])

  const describe = (author: Author) =>
    author.kind === 'organisation'
      ? L(`${author.family} (organisation)`, `${author.family} (संस्था)`)
      : [author.family, author.given].filter(Boolean).join(', ')

  const setKind = (index: number, organisation: boolean) => {
    const author = authors[index]
    const whole = [author.given, author.family].filter((part) => part.trim()).join(' ')
    if (organisation) replace(index, [{ kind: 'organisation', given: '', family: whole }])
    else {
      const words = whole.split(/\s+/).filter(Boolean)
      replace(index, [{ kind: 'person', given: words.slice(0, -1).join(' '), family: words.slice(-1).join('') }])
    }
  }

  const addList = () => {
    onChange([...authors.filter((author) => author.family.trim() || author.given.trim()), ...read])
    setList('')
    setPasting(false)
  }

  return (
    <fieldset className="cite-authors">
      <legend className="field-label">
        {L('Authors, in the order the source lists them', 'लेखक, उसी क्रम में जैसे स्रोत में हैं')}
      </legend>
      {authors.map((author, index) => {
        const split = splitRow(author)
        const better = split ?? suggestRow(author)
        const name = L(`Author ${index + 1}`, `लेखक ${index + 1}`)
        return (
          <div className="cite-author" role="group" aria-label={name} key={index}>
            <div className="cite-author-head">
              <span aria-hidden="true">{name}</span>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={author.kind === 'organisation'}
                  onChange={(event) => setKind(index, event.target.checked)}
                />
                <span>{L('Organisation', 'संस्था')}</span>
              </label>
              {authors.length > 1 ? (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={L(`Remove author ${index + 1}`, `लेखक ${index + 1} हटाएँ`)}
                  title={L('Remove', 'हटाएँ')}
                  onClick={() =>
                    takeOut(
                      authors,
                      (change) => onChange(change(latest.current)),
                      authors.filter((_, at) => at !== index),
                      { name: describe(author) },
                    )
                  }
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            {author.kind === 'organisation' ? (
              <label className="field">
                <span>{L('Name of the organisation', 'संस्था का नाम')}</span>
                <input
                  className="text-input"
                  value={author.family}
                  placeholder="World Health Organization"
                  autoComplete="off"
                  onChange={(event) => replace(index, [{ ...author, family: event.target.value }])}
                />
              </label>
            ) : (
              <div className="grid-2">
                <label className="field">
                  <span>{L('First and middle names', 'पहला और बीच का नाम')}</span>
                  <input
                    className="text-input"
                    value={author.given}
                    placeholder="Ada"
                    autoComplete="off"
                    onChange={(event) => replace(index, [{ ...author, given: event.target.value }])}
                  />
                </label>
                <label className="field">
                  <span>{L('Last name', 'उपनाम')}</span>
                  <input
                    className="text-input"
                    value={author.family}
                    placeholder="Lovelace"
                    autoComplete="off"
                    onChange={(event) => replace(index, [{ ...author, family: event.target.value }])}
                  />
                </label>
              </div>
            )}
            <div role="status">
              {better ? (
                <div className="cite-suggest">
                  <span>
                    {split ? L('Read as: ', 'ऐसे पढ़ा गया: ') : L('Did you mean: ', 'क्या आपका मतलब था: ')}
                    <strong>{better.map(describe).join('; ')}</strong>
                  </span>
                  <button type="button" className="btn btn-sm" onClick={() => replace(index, better)}>
                    {split ? L('Fill it in that way', 'ऐसे ही भरें') : L('Use that', 'यही रखें')}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        )
      })}
      <div className="row">
        <button type="button" className="btn btn-sm" onClick={() => onChange([...authors, emptyAuthor()])}>
          <UserPlus size={16} aria-hidden="true" />
          {L('Add author', 'लेखक जोड़ें')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          aria-expanded={pasting}
          aria-controls={listId}
          onClick={() => setPasting((open) => !open)}
        >
          {L('Paste a list of names', 'नामों की सूची पेस्ट करें')}
        </button>
      </div>
      <div id={listId} hidden={!pasting}>
        <div className="field cite-list">
          <label className="field">
            <span>{L('Names', 'नाम')}</span>
            <textarea
              rows={3}
              aria-describedby={hintId}
              value={list}
              placeholder={'Ada Lovelace and Charles Babbage\nLovelace, Ada; Babbage, Charles'}
              onChange={(event) => setList(event.target.value)}
            />
          </label>
          <span className="hint" id={hintId}>
            {L(
              'Separate names with “and”, semicolons, commas or new lines. “Lovelace, Ada” is read as one person.',
              'नामों को “और”, सेमीकोलन, अल्पविराम या नई पंक्ति से अलग करें। “Lovelace, Ada” एक ही व्यक्ति माना जाता है।',
            )}
          </span>
        </div>
        {read.length ? (
          <ol className="cite-read" aria-label={L('How the names are read', 'नाम ऐसे पढ़े गए')}>
            {read.map((author, index) => (
              <li key={index}>{describe(author)}</li>
            ))}
          </ol>
        ) : null}
        <button type="button" className="btn btn-sm" disabled={!read.length} onClick={addList}>
          {read.length > 1
            ? L(`Add these ${read.length} authors`, `ये ${read.length} लेखक जोड़ें`)
            : L('Add this author', 'यह लेखक जोड़ें')}
        </button>
      </div>
    </fieldset>
  )
}
