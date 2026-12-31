import { useDeferredValue, useMemo, useState } from 'react'
import { doubledWords, overusedWords, repeatedPhrases } from '../../lib/extract'
import { useI18n } from '../../lib/i18n'

/** The words and phrases a text leans on, and words typed twice by mistake. */
export function RepeatsPanel({ text, total }: { text: string; total: number }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [small, setSmall] = useState(false)
  const settled = useDeferredValue(text)
  const words = useMemo(
    () => overusedWords(settled, { minLength: 2, limit: 30, stopWords: small ? new Set() : undefined }),
    [settled, small],
  )
  const phrases = useMemo(() => repeatedPhrases(settled, { limit: 50 }), [settled])
  const doubled = useMemo(() => doubledWords(settled), [settled])

  if (!text.trim())
    return (
      <p className="hint">
        {L(
          'Type or paste a text to see which words it repeats.',
          'कौन से शब्द दोहराए गए हैं, यह देखने के लिए टेक्स्ट लिखें।',
        )}
      </p>
    )

  return (
    <div className="ext-repeats">
      <section>
        <h2 className="ext-sub">{L('Most used words', 'सबसे ज़्यादा आए शब्द')}</h2>
        <label className="switch">
          <input type="checkbox" checked={small} onChange={(event) => setSmall(event.target.checked)} />
          {L('Count small words such as “the”', '“the” जैसे छोटे शब्द भी गिनें')}
        </label>
        {words.length ? (
          <div className="table-wrap ext-table">
            <table className="simple-table">
              <thead>
                <tr>
                  <th scope="col">{L('Word', 'शब्द')}</th>
                  <th scope="col" className="num">
                    {L('Times', 'बार')}
                  </th>
                  <th scope="col" className="num">
                    {L('Density', 'हिस्सा')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {words.map((row) => (
                  <tr key={row.word}>
                    <td>{row.word}</td>
                    <td className="num">{row.count}</td>
                    <td className="num">{((row.count / Math.max(1, total)) * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="hint">{L('No word appears twice.', 'कोई शब्द दो बार नहीं आया।')}</p>
        )}
      </section>
      <section>
        <h2 className="ext-sub">{L('Repeated phrases', 'दोहराए गए वाक्यांश')}</h2>
        {phrases.length ? (
          <ol className="ext-list">
            {phrases.map((phrase) => (
              <li key={phrase.phrase}>
                <bdi>“{phrase.phrase}”</bdi> <span className="hint">× {phrase.count}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="hint">
            {L('No phrase of two to six words repeats.', 'दो से छह शब्दों का कोई वाक्यांश नहीं दोहराया।')}
          </p>
        )}
      </section>
      <section>
        <h2 className="ext-sub">{L('Typed twice', 'दो बार लिखे गए')}</h2>
        {doubled.length ? (
          <ul className="ext-list">
            {doubled.slice(0, 200).map((found) => (
              <li key={found.index}>
                <strong>
                  {found.word} {found.word}
                </strong>{' '}
                <span className="hint">{L(`line ${found.line}`, `पंक्ति ${found.line}`)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">{L('None, such as “the the”.', '“the the” जैसा कुछ नहीं।')}</p>
        )}
      </section>
    </div>
  )
}
