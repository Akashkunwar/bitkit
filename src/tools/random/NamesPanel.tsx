import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { useShareLink, within } from '../../lib/shareLink'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import { namePoolSize, randomNames, type NamePart, type NameSet } from '../../lib/randomize'
import { CountField } from '../timers/fields'

export function NamesPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [set, setSet] = useState<NameSet>('indian')
  const [part, setPart] = useState<NamePart>('full')
  const [count, setCount] = useState(10)
  const [unique, setUnique] = useState(true)
  const [names, setNames] = useState<string[]>([])
  useShareLink({
    nameSet: [set, setSet, ['indian', 'international', 'both']],
    namePart: [part, setPart, ['first', 'last', 'full']],
    nameCount: [count, setCount, (n) => Number.isInteger(n) && within(1, 500)(n)],
    nameUnique: [unique, setUnique],
  })
  const { copied, copy } = useCopied()
  const pool = namePoolSize(set, part)

  return (
    <>
      <Segmented
        label={L('Names from', 'नाम कहाँ के')}
        value={set}
        onChange={setSet}
        options={[
          { value: 'indian', label: L('Indian', 'भारतीय') },
          { value: 'international', label: L('International', 'अंतरराष्ट्रीय') },
          { value: 'both', label: L('Both', 'दोनों') },
        ]}
      />
      <Segmented
        label={L('Part', 'हिस्सा')}
        value={part}
        onChange={setPart}
        options={[
          { value: 'full', label: L('Full name', 'पूरा नाम') },
          { value: 'first', label: L('First', 'पहला नाम') },
          { value: 'last', label: L('Last', 'उपनाम') },
        ]}
      />
      <div className="random-controls">
        <CountField label={L('How many', 'कितने')} value={count} low={1} high={500} onChange={setCount} />
        <label className="random-check">
          <input type="checkbox" checked={unique} onChange={(e) => setUnique(e.target.checked)} />
          {L('No repeats', 'दोहराव नहीं')}
        </label>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setNames(randomNames({ set, part, count, unique }))}
        >
          {L('Generate', 'बनाएँ')}
        </button>
      </div>
      {unique && count > pool ? (
        <p className="hint">
          {L(
            `The lists hold ${pool} different names here, so you will get at most that many.`,
            `इन सूचियों में ${pool} अलग नाम हैं, इसलिए ज़्यादा से ज़्यादा इतने ही मिलेंगे।`,
          )}
        </p>
      ) : null}
      {names.length ? (
        <>
          <ol className="rnd-names">
            {names.map((name, i) => (
              <li key={`${name}-${i}`}>{name}</li>
            ))}
          </ol>
          <div className="row">
            <button type="button" className="btn" onClick={() => void copy(names.join('\n'), 'names')}>
              {copied === 'names' ? L('Copied', 'कॉपी हो गया') : L('Copy all', 'सब कॉपी करें')}
            </button>
          </div>
        </>
      ) : null}
      <p className="hint">
        {L(
          'The names come from small lists inside BitKit. Nothing is looked up online.',
          'नाम BitKit के अंदर की छोटी सूचियों से आते हैं। कुछ भी ऑनलाइन नहीं खोजा जाता।',
        )}
      </p>
    </>
  )
}
