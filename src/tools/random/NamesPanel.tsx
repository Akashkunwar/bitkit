import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { useCopied } from '../../lib/useCopied'
import { namePoolSize, randomNames, type NamePart, type NameSet } from '../../lib/randomize'

export function NamesPanel() {
  const [set, setSet] = useState<NameSet>('indian')
  const [part, setPart] = useState<NamePart>('full')
  const [count, setCount] = useState(10)
  const [unique, setUnique] = useState(true)
  const [names, setNames] = useState<string[]>([])
  const { copied, copy } = useCopied()
  const pool = namePoolSize(set, part)

  return (
    <>
      <Segmented
        label="Names from"
        value={set}
        onChange={setSet}
        options={[
          { value: 'indian', label: 'Indian' },
          { value: 'international', label: 'International' },
          { value: 'both', label: 'Both' },
        ]}
      />
      <Segmented
        label="Part"
        value={part}
        onChange={setPart}
        options={[
          { value: 'full', label: 'Full name' },
          { value: 'first', label: 'First' },
          { value: 'last', label: 'Last' },
        ]}
      />
      <div className="row" style={{ flexWrap: 'wrap', marginTop: '0.75rem' }}>
        <label className="field" style={{ minWidth: '9rem' }}>
          <span>How many</span>
          <input
            className="text-input"
            type="number"
            min={1}
            max={500}
            value={count}
            onChange={(e) => setCount(Math.min(500, Math.max(1, Number(e.target.value) || 1)))}
          />
        </label>
        <label className="row">
          <input type="checkbox" checked={unique} onChange={(e) => setUnique(e.target.checked)} />
          No repeats
        </label>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setNames(randomNames({ set, part, count, unique }))}
        >
          Generate
        </button>
      </div>
      {unique && count > pool ? (
        <p className="hint">The lists hold {pool} different names here, so you will get at most that many.</p>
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
              {copied === 'names' ? 'Copied' : 'Copy all'}
            </button>
          </div>
        </>
      ) : null}
      <p className="hint">Names come from small lists bundled with the app. Nothing is looked up online.</p>
    </>
  )
}
