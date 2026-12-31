import { useState } from 'react'
import { useI18n } from '../../lib/i18n'
import type { WordChange } from '../../lib/pdfCompare'
import { changePlace } from './words'

const STEP = 100

/** The places where words changed. Struck out and underlined as well as coloured, and named for screen readers. */
export function WordList({ changes }: { changes: WordChange[] }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [shown, setShown] = useState(STEP)
  return (
    <>
      <ol className="cmp-words">
        {changes.slice(0, shown).map((change, i) => (
          <li key={i} className="panel">
            <h2>{changePlace(change, L)}</h2>
            <p>
              {change.parts.map(({ type, words }, at) => {
                const text = words.join(' ')
                if (type === 'equal') return <span key={at}> {text} </span>
                const Tag = type === 'add' ? 'ins' : 'del'
                return (
                  <Tag key={at}>
                    <span className="visually-hidden">
                      {type === 'add' ? L('added:', 'जोड़ा:') : L('removed:', 'हटाया:')}{' '}
                    </span>
                    {text}
                  </Tag>
                )
              })}
            </p>
          </li>
        ))}
      </ol>
      {changes.length > shown ? (
        <button type="button" className="btn" onClick={() => setShown(shown + STEP)}>
          {L(`Show more (${changes.length - shown} left)`, `और दिखाएँ (${changes.length - shown} बाकी)`)}
        </button>
      ) : null}
    </>
  )
}
