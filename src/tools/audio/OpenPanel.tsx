import { useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import type { AudioFacts, SoundOptions } from '../../lib/audioStream'
import { parseClock, showClock } from '../../lib/captions'
import { bestChoice, openChoices, type Room } from '../../lib/editorMemory'
import { showChannels, showRate, type Translate } from './messages'

type Props = {
  name: string
  facts: AudioFacts
  room: Room
  onOpen: (options: SoundOptions) => void
  onCancel: () => void
  L: Translate
}

const size = (bytes: number) =>
  bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`

/** Shown before a long recording is read, while nothing has been spent on it yet. */
export function OpenPanel({ name, facts, room, onOpen, onCancel, L }: Props) {
  const [part, setPart] = useState({ on: false, from: '0:00', to: showClock(Math.min(600, facts.duration), 0) })
  const [picked, setPicked] = useState<string | null>(null)

  const from = parseClock(part.from)
  const to = parseClock(part.to)
  const bad = part.on && (from === null || to === null || to <= from || from >= facts.duration)
  const seconds = part.on && !bad ? Math.min(to!, facts.duration) - from! : facts.duration
  const choices = openChoices(facts, seconds)
  const choice = choices.find(({ id }) => id === picked) ?? bestChoice(choices, room)
  const tight = choice.bytes > room.most

  const about = {
    own: L('As it is', 'जैसी है वैसी'),
    mono: L('In mono', 'मोनो में'),
    small: L('In mono, with fewer details. Good for speech', 'मोनो में, कम बारीकी के साथ। बोली के लिए अच्छा'),
  }

  return (
    <section className="panel" aria-labelledby="aud-open">
      <h2 id="aud-open">{L('This is a long recording', 'यह लंबी रिकॉर्डिंग है')}</h2>
      <p>
        {L(
          `${name} runs for ${showClock(facts.duration, 0)}. Editing keeps the whole sound in memory, and that could be more than this device has to spare. Nothing has been loaded yet. How should it open?`,
          `${name} की लंबाई ${showClock(facts.duration, 0)} है। एडिट करते समय पूरी आवाज़ मेमोरी में रहती है, और इस डिवाइस में शायद उतनी जगह न हो। अभी कुछ लोड नहीं हुआ है। इसे कैसे खोलें?`,
        )}
      </p>
      <fieldset className="aud-choices">
        <legend>{L('Open it', 'इस तरह खोलें')}</legend>
        {choices.map((option) => (
          <label key={option.id} className="aud-choice" data-on={option.id === choice.id}>
            <input
              type="radio"
              name="aud-open-as"
              checked={option.id === choice.id}
              onChange={() => setPicked(option.id)}
            />
            <span>
              <strong>{about[option.id]}</strong>
              <span className="hint">
                {showRate(option.sampleRate)}, {showChannels(option.channels, L)}
                {L('. ', '। ')}
                {L(`About ${size(option.bytes)} of memory`, `लगभग ${size(option.bytes)} मेमोरी`)}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="switch">
        <input type="checkbox" checked={part.on} onChange={(e) => setPart({ ...part, on: e.target.checked })} />
        {L('Only a part of it', 'सिर्फ़ एक हिस्सा')}
      </label>
      {part.on ? (
        <div className="aud-part">
          <label className="field">
            <span>{L('From', 'कहाँ से')}</span>
            <input value={part.from} autoComplete="off" onChange={(e) => setPart({ ...part, from: e.target.value })} />
          </label>
          <label className="field">
            <span>{L('To', 'कहाँ तक')}</span>
            <input value={part.to} autoComplete="off" onChange={(e) => setPart({ ...part, to: e.target.value })} />
          </label>
        </div>
      ) : null}
      <ErrorText>
        {bad
          ? L(
              'Write times like 1:30, inside the recording, with the end after the start.',
              'समय ऐसे लिखें: 1:30, रिकॉर्डिंग के अंदर, और अंत शुरुआत के बाद।',
            )
          : null}
      </ErrorText>
      {tight ? (
        <p className="banner warn">
          {L(
            'This will probably not fit. Choose a smaller option or only a part, or the page may stop.',
            'यह शायद नहीं समाएगी। छोटा विकल्प या सिर्फ़ एक हिस्सा चुनें, नहीं तो पेज रुक सकता है।',
          )}
        </p>
      ) : null}
      <div className="row aud-open-go">
        <button
          type="button"
          className="btn btn-primary"
          disabled={bad}
          onClick={() =>
            onOpen({
              sampleRate: choice.sampleRate,
              ...(choice.channels <= 2 ? { channels: choice.channels as 1 | 2 } : {}),
              ...(part.on ? { start: from!, end: to! } : {}),
            })
          }
        >
          {L('Open', 'खोलें')}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {L('Cancel', 'रद्द करें')}
        </button>
      </div>
    </section>
  )
}
