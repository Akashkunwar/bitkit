import { Flag, Play, Trash2 } from 'lucide-react'
import type { Range } from '../../lib/audioSteps'
import { showClock } from '../../lib/captions'
import type { Translate } from './messages'

export type Part = Range & {
  /** The marker it begins at. The first part begins at the start and has none. */
  marker: number | null
  name: string
}

type Props = {
  parts: Part[]
  onMark: () => void
  onName: (part: Part, name: string) => void
  onRemove: (part: Part) => void
  onSelect: (part: Part) => void
  onPlay: (part: Part) => void
  L: Translate
}

/** Markers cut the sound into parts: each can be named, heard, selected, and saved as its own file. */
export function PartsPanel({ parts, onMark, onName, onRemove, onSelect, onPlay, L }: Props) {
  return (
    <section className="panel" aria-labelledby="aud-parts">
      <h2 id="aud-parts">{L('Markers and parts', 'निशान और हिस्से')}</h2>
      <p className="hint">
        {L(
          'A marker begins a new part. Put one wherever you want to split, then save every part as its own file.',
          'हर निशान से नया हिस्सा शुरू होता है। जहाँ बाँटना हो वहाँ निशान लगाएँ, फिर हर हिस्सा अलग फ़ाइल में सेव करें।',
        )}
      </p>
      <button type="button" className="btn" onClick={onMark}>
        <Flag size={16} aria-hidden="true" />
        {L('Add a marker at the playhead', 'प्लेहेड पर निशान लगाएँ')}
      </button>
      {parts.length > 1 ? (
        <ol className="aud-parts">
          {parts.map((part, i) => (
            <li key={part.marker ?? 'first'}>
              <span className="aud-part-time">
                {showClock(part.start, 1)} – {showClock(part.end, 1)}
              </span>
              <input
                className="text-input"
                value={part.name}
                placeholder={L(`Part ${i + 1}`, `हिस्सा ${i + 1}`)}
                aria-label={L(`Name of part ${i + 1}`, `हिस्से ${i + 1} का नाम`)}
                autoComplete="off"
                onChange={(e) => onName(part, e.target.value)}
              />
              <div className="row">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={L(`Play part ${i + 1}`, `हिस्सा ${i + 1} चलाएँ`)}
                  onClick={() => onPlay(part)}
                >
                  <Play size={16} aria-hidden="true" />
                </button>
                <button type="button" className="btn" onClick={() => onSelect(part)}>
                  {L('Select', 'चुनें')}
                  <span className="visually-hidden"> {L(`part ${i + 1}`, `हिस्सा ${i + 1}`)}</span>
                </button>
                {part.marker === null ? null : (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={L(
                      `Remove the marker at ${showClock(part.start, 1)}`,
                      `${showClock(part.start, 1)} का निशान हटाएँ`,
                    )}
                    onClick={() => onRemove(part)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}
