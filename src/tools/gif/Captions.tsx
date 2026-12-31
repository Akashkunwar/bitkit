import { Plus, X } from 'lucide-react'
import { HexInput } from '../../components/HexInput'
import { WholeInput } from '../../components/WholeInput'
import type { Caption, CaptionPlace } from '../../lib/gifMaker'
import { useI18n } from '../../lib/i18n'
import { useRemoval } from '../../lib/useRemoval'
import type { Look } from './paint'

type Props = {
  captions: Caption[]
  onChange: (change: (now: Caption[]) => Caption[]) => void
  /** Frames there are now. */
  count: number
  /** The highest number a frame can have, which here means "to the end". */
  most: number
  look: Look
  onLook: (patch: Partial<Look>) => void
}

/** Words on the animation, each on a run of frames. */
export function Captions({ captions, onChange, count, most, look, onLook }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const set = (id: string, patch: Partial<Caption>) =>
    onChange((now) => now.map((one) => (one.id === id ? { ...one, ...patch } : one)))
  return (
    <>
      <h2>{L('Words on the picture', 'तस्वीर पर शब्द')}</h2>
      {captions.map((one, at) => (
        <fieldset key={one.id} className="soc-fieldset stack">
          <legend>{L(`Caption ${at + 1}`, `कैप्शन ${at + 1}`)}</legend>
          <label className="field">
            <span>{L('Words', 'शब्द')}</span>
            <textarea
              className="text-input"
              rows={2}
              dir="auto"
              maxLength={500}
              value={one.text}
              onChange={(event) => set(one.id, { text: event.target.value })}
            />
          </label>
          <div className="gifm-pair">
            <WholeInput
              label={L('From frame', 'इस फ़्रेम से')}
              value={Math.min(one.from, count)}
              min={1}
              max={count}
              onChange={(from) => set(one.id, { from, to: Math.max(from, one.to) })}
            />
            <WholeInput
              label={L('To frame', 'इस फ़्रेम तक')}
              value={Math.min(one.to, count)}
              min={1}
              max={count}
              onChange={(to) => set(one.id, { to: to === count ? most : to, from: Math.min(one.from, to) })}
            />
          </div>
          <label className="field">
            <span>{L('Place', 'जगह')}</span>
            <select value={one.place} onChange={(event) => set(one.id, { place: event.target.value as CaptionPlace })}>
              <option value="top">{L('Top', 'ऊपर')}</option>
              <option value="middle">{L('Middle', 'बीच में')}</option>
              <option value="bottom">{L('Bottom', 'नीचे')}</option>
            </select>
          </label>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              takeOut(
                captions,
                onChange,
                captions.filter((other) => other.id !== one.id),
                { name: L(`caption ${at + 1}`, `कैप्शन ${at + 1}`) },
              )
            }
          >
            <X size={15} aria-hidden="true" />
            {L(`Remove caption ${at + 1}`, `कैप्शन ${at + 1} हटाएँ`)}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="btn"
        onClick={() =>
          onChange((now) => [
            ...now,
            { id: crypto.randomUUID(), text: '', from: 1, to: most, place: now.length ? 'top' : 'bottom' },
          ])
        }
      >
        <Plus size={16} aria-hidden="true" />
        {L('Add words', 'शब्द जोड़ें')}
      </button>
      {captions.length ? (
        <>
          <label className="field">
            <span>
              {L('Letter size', 'अक्षरों का आकार')} · {look.captionSize}%
            </span>
            <input
              type="range"
              min={3}
              max={30}
              value={look.captionSize}
              onChange={(event) => onLook({ captionSize: Number(event.target.value) })}
            />
          </label>
          <HexInput
            label={L('Letter colour', 'अक्षरों का रंग')}
            value={look.captionColor}
            onChange={(captionColor) => onLook({ captionColor })}
          />
          <label className="row gifm-tick">
            <input
              type="checkbox"
              checked={look.captionEdge}
              onChange={(event) => onLook({ captionEdge: event.target.checked })}
            />
            <span>{L('Edge around the letters', 'अक्षरों के चारों ओर किनारा')}</span>
          </label>
        </>
      ) : null}
    </>
  )
}
