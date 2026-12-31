import { useEffect, useMemo, useState } from 'react'
import { Check, Play, SkipForward } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { buzz, sfx } from '../games/engine'
import { countdownLabel, nextPrompt, raceStep } from '../../lib/playroom'
import { useDraft } from '../../lib/drafts'
import { tone } from '../games/partyAudio'
import { splitList } from './shared'
import { ModeShell, NamesField, Ring } from './shell'
import { useCountdown, useSeed } from './hooks'

const PACK = [
  'Brushing your teeth',
  'A cat at a piano',
  'Lost keys',
  'Making tea',
  'A slow train',
  'Riding a bike uphill',
  'Building a snowman',
  'Walking a stubborn dog',
  'A tightrope walker',
  'Opening a stuck jar',
  'Learning to skate',
  'A surprise party',
  'Catching a bus',
  'Flying a kite',
  'A haunted house',
  'Changing a tyre',
  'Washing an elephant',
  'A magician’s trick',
  'Baking bread',
  'Stepping on a plug',
  'Paddling a canoe',
  'A sneeze that won’t come',
  'Planting a tree',
  'A robot learning to dance',
]

type Length = '30' | '60' | '90'

export function Charades() {
  const [source, setSource] = useState<'pack' | 'own'>('pack')
  const [text, setText] = useState('The moon landing\nA cat at a piano\nLost keys\nMaking tea\nA slow train')
  useDraft('playroom:charades', text, (saved) => {
    setSource('own')
    setText(saved)
  })
  const [length, setLength] = useState<Length>('60')
  const [seed, nextSeed] = useSeed()
  const prompts = useMemo(() => raceStep(source === 'pack' ? PACK : splitList(text), seed), [source, text, seed])
  const [index, setIndex] = useState(0)
  const [got, setGot] = useState(0)
  const [skipped, setSkipped] = useState(0)
  const per = Number(length) * 1000
  const timer = useCountdown(per, () => {
    sfx('lose')
    buzz(300)
  })
  const playing = timer.running
  const over = !timer.running && timer.left <= 0
  const prompt = nextPrompt(prompts, index)
  const secs = Math.ceil(timer.left / 1000)

  useEffect(() => {
    if (playing && secs <= 5 && secs > 0) tone(880, 70, 'square', 0.15)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secs])

  const begin = () => {
    nextSeed()
    setIndex(0)
    setGot(0)
    setSkipped(0)
    sfx('start')
    timer.start(per)
  }
  const next = (correct: boolean) => {
    if (correct) {
      setGot((n) => n + 1)
      sfx('coin')
    } else {
      setSkipped((n) => n + 1)
      sfx('whoosh')
    }
    setIndex((n) => n + 1)
  }

  return (
    <ModeShell
      title="Charades"
      controls={
        <>
          <Segmented
            label="Prompts"
            value={source}
            onChange={setSource}
            options={[
              { value: 'pack', label: 'Built in' },
              { value: 'own', label: 'Your own' },
            ]}
          />
          {source === 'own' ? <NamesField value={text} onChange={setText} label="Prompts, one per line" /> : null}
          <Segmented
            label="Round"
            value={length}
            onChange={(value) => {
              setLength(value)
              timer.reset(Number(value) * 1000)
            }}
            options={[
              { value: '30', label: '30 s' },
              { value: '60', label: '1 min' },
              { value: '90', label: '90 s' },
            ]}
          />
          <p className="hint">The actor reads the prompt, then acts it out without words. Tap Got it or Skip.</p>
        </>
      }
      result={
        <div className="room-center">
          {playing ? (
            <>
              <p className="room-big is-medium charade-prompt" key={index}>
                {prompt || 'Add a prompt.'}
              </p>
              <Ring small value={timer.left / per} tone={secs <= 5 ? 'low' : undefined}>
                <span className="room-clock is-small">{countdownLabel(secs)}</span>
                <span className="room-note">
                  {got} got · {skipped} skipped
                </span>
              </Ring>
              <div className="room-actions">
                <button type="button" className="btn btn-lg" onClick={() => next(false)}>
                  <SkipForward size={18} aria-hidden="true" /> Skip
                </button>
                <button type="button" className="btn btn-primary btn-lg" onClick={() => next(true)}>
                  <Check size={18} aria-hidden="true" /> Got it
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="room-big is-medium">{over ? `${got} guessed` : 'Ready to act?'}</p>
              <p className="room-note">
                {over
                  ? `${skipped} skipped. Hand over to the next actor.`
                  : `${prompts.length} prompts, ${length} seconds a round.`}
              </p>
              <button type="button" className="btn btn-primary btn-lg" onClick={begin} disabled={!prompts.length}>
                <Play size={18} aria-hidden="true" /> {over ? 'Next actor' : 'Start the round'}
              </button>
            </>
          )}
        </div>
      }
    />
  )
}
