import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import type { ChannelMode, FadeCurve } from '../../lib/audioDsp'
import { canTakePart, type EditStep, type Range } from '../../lib/audioSteps'
import { TimeField } from '../captions/TimeField'
import type { Translate } from './messages'

const RATES = [8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000]

type Props = {
  step: EditStep
  onChange: (step: EditStep) => void
  selection: Range | null
  /** Length of the sound this step receives, in seconds. */
  length: number
  now: () => number
  L: Translate
}

/** Named settings above the sliders, for people who would rather not tune by hand. */
function Presets<T extends object>({
  label,
  value,
  options,
  onChange,
  L,
}: {
  label: string
  value: T
  options: { id: string; label: string; settings: Partial<T> }[]
  onChange: (settings: Partial<T>) => void
  L: Translate
}) {
  const current = options.find(({ settings }) =>
    Object.entries(settings).every(([key, setting]) => value[key as keyof T] === setting),
  )
  return (
    <label className="field">
      <span>{label}</span>
      <select
        value={current?.id ?? 'own'}
        onChange={(e) => {
          const next = options.find((option) => option.id === e.target.value)
          if (next) onChange(next.settings)
        }}
      >
        {current ? null : <option value="own">{L('Your own settings', 'आपकी अपनी सेटिंग')}</option>}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/** The controls for one step, and which part of the sound it works on. */
export function StepEditor({ step, onChange, selection, length, now, L }: Props) {
  const part = canTakePart(step.kind) ? step.range : null
  return (
    <>
      <StepSettings step={step} onChange={onChange} selection={selection} length={length} now={now} L={L} />
      {part !== null ? (
        <>
          <Segmented
            label={L('Works on', 'कहाँ लागू हो')}
            value={part ? 'part' : 'all'}
            onChange={(next) =>
              onChange({ ...step, range: next === 'part' ? (selection ?? { start: 0, end: length }) : undefined })
            }
            options={[
              { value: 'all', label: L('Everything', 'पूरी आवाज़') },
              { value: 'part', label: L('One part', 'एक हिस्सा') },
            ]}
          />
          {part ? (
            <RangeFields
              value={part}
              onChange={(range) => onChange({ ...step, range })}
              selection={selection}
              length={length}
              now={now}
              L={L}
            />
          ) : null}
        </>
      ) : null}
    </>
  )
}

function RangeFields({
  value,
  onChange,
  selection,
  length,
  now,
  L,
}: {
  value: Range
  onChange: (range: Range) => void
  selection: Range | null
  length: number
  now: () => number
  L: Translate
}) {
  const inside = (seconds: number) => Math.max(0, Math.min(length, seconds))
  return (
    <div className="aud-params">
      <TimeField
        label={L('From', 'कहाँ से')}
        value={value.start}
        onChange={(start) => onChange({ start: inside(start), end: Math.max(inside(start), value.end) })}
        onNow={() => onChange({ start: now(), end: Math.max(now(), value.end) })}
        L={L}
      />
      <TimeField
        label={L('To', 'कहाँ तक')}
        value={value.end}
        onChange={(end) => onChange({ start: Math.min(value.start, inside(end)), end: inside(end) })}
        onNow={() => onChange({ start: Math.min(value.start, now()), end: now() })}
        L={L}
      />
      {selection && Math.abs(selection.start - value.start) + Math.abs(selection.end - value.end) > 0.005 ? (
        <button type="button" className="btn" onClick={() => onChange(selection)}>
          {L('Use the selected part', 'चुना हुआ हिस्सा लें')}
        </button>
      ) : null}
    </div>
  )
}

function StepSettings({ step, onChange, selection, length, now, L }: Props) {
  switch (step.kind) {
    case 'trim':
    case 'cut':
      return (
        <RangeFields
          value={step}
          onChange={(range) => onChange({ ...step, ...range })}
          selection={selection}
          length={length}
          now={now}
          L={L}
        />
      )
    case 'gain':
      return (
        <NumberSlider
          label={L('Louder or quieter', 'तेज़ या धीमा')}
          suffix="dB"
          value={step.db}
          min={-40}
          max={24}
          step={0.5}
          typedMax={60}
          onChange={(db) => onChange({ ...step, db })}
        />
      )
    case 'fade':
      return (
        <div className="aud-params">
          <NumberSlider
            label={L('Fade in', 'शुरुआत में')}
            suffix={L('s', 'सेकंड')}
            value={step.fadeIn}
            min={0}
            max={10}
            step={0.1}
            typedMax={600}
            onChange={(fadeIn) => onChange({ ...step, fadeIn: Math.max(0, fadeIn) })}
          />
          <NumberSlider
            label={L('Fade out', 'अंत में')}
            suffix={L('s', 'सेकंड')}
            value={step.fadeOut}
            min={0}
            max={10}
            step={0.1}
            typedMax={600}
            onChange={(fadeOut) => onChange({ ...step, fadeOut: Math.max(0, fadeOut) })}
          />
          <label className="field">
            <span>{L('Curve', 'ढंग')}</span>
            <select value={step.curve} onChange={(e) => onChange({ ...step, curve: e.target.value as FadeCurve })}>
              <option value="equal-power">{L('Smooth (music)', 'नरम (संगीत)')}</option>
              <option value="linear">{L('Straight', 'सीधा')}</option>
              <option value="exponential">{L('Slow start', 'धीमी शुरुआत')}</option>
            </select>
          </label>
        </div>
      )
    case 'normalize':
      return (
        <NumberSlider
          label={L('Highest peak', 'सबसे ऊँचा शिखर')}
          suffix="dBFS"
          value={step.peakDb}
          min={-20}
          max={0}
          step={0.1}
          onChange={(peakDb) => onChange({ ...step, peakDb: Math.min(0, peakDb) })}
        />
      )
    case 'reverse':
      return <p className="hint">{L('Plays the sound backwards.', 'आवाज़ उल्टी चलती है।')}</p>
    case 'mute':
      return (
        <p className="hint">
          {L('Silence, with the length kept as it is.', 'खामोशी, लंबाई उतनी ही रहती है।')}
          {step.range
            ? null
            : ` ${L('Choose a part, or everything goes quiet.', 'एक हिस्सा चुनें, नहीं तो सब चुप हो जाएगा।')}`}
        </p>
      )
    case 'bleep':
      return (
        <div className="aud-params">
          <NumberSlider
            label={L('Bleep volume', 'बीप का वॉल्यूम')}
            suffix="dBFS"
            value={step.db}
            min={-40}
            max={-3}
            step={1}
            onChange={(db) => onChange({ ...step, db: Math.min(0, db) })}
          />
          <NumberSlider
            label={L('Bleep pitch', 'बीप का सुर')}
            suffix="Hz"
            value={step.hz}
            min={200}
            max={3000}
            step={50}
            onChange={(hz) => onChange({ ...step, hz: Math.max(50, Math.min(8000, hz)) })}
          />
        </div>
      )
    case 'silence':
      return (
        <div className="aud-params">
          <NumberSlider
            label={L('Quieter than this counts as silence', 'इससे धीमी आवाज़ खामोशी मानी जाए')}
            suffix="dBFS"
            value={step.thresholdDb}
            min={-80}
            max={-10}
            step={1}
            onChange={(thresholdDb) => onChange({ ...step, thresholdDb })}
          />
          <NumberSlider
            label={L('Shortest silence to shorten', 'कम से कम इतनी लंबी खामोशी')}
            suffix={L('s', 'सेकंड')}
            value={step.minSilence}
            min={0.05}
            max={5}
            step={0.05}
            onChange={(minSilence) => onChange({ ...step, minSilence })}
          />
          <NumberSlider
            label={L('Leave on each side', 'दोनों ओर इतनी छोड़ें')}
            suffix={L('s', 'सेकंड')}
            value={step.padding}
            min={0}
            max={1}
            step={0.01}
            onChange={(padding) => onChange({ ...step, padding })}
          />
        </div>
      )
    case 'denoise':
      return (
        <>
          <NumberSlider
            label={L('Strength', 'कितना')}
            suffix="%"
            value={Math.round(step.strength * 100)}
            min={0}
            max={100}
            step={5}
            onChange={(percent) => onChange({ ...step, strength: Math.max(0, Math.min(100, percent)) / 100 })}
          />
          <p className="hint">
            {L(
              'For voices: takes out fans, hiss, traffic and typing. Music can lose some of its instruments. Lower it if the voice sounds thin.',
              'बोली के लिए: पंखा, सरसराहट, ट्रैफ़िक और टाइपिंग की आवाज़ हटाता है। संगीत में कुछ वाद्य दब सकते हैं। आवाज़ पतली लगे तो कम करें।',
            )}
          </p>
        </>
      )
    case 'tone':
      return (
        <div className="aud-params">
          <Presets
            label={L('Ready settings', 'तैयार सेटिंग')}
            value={step}
            onChange={(settings) => onChange({ ...step, ...settings })}
            options={[
              { id: 'voice', label: L('Clearer voice', 'साफ़ आवाज़'), settings: { bass: -3, mid: 2, treble: 3 } },
              { id: 'boom', label: L('Less boom', 'गूँज कम'), settings: { bass: -8, mid: 0, treble: 0 } },
              { id: 'warm', label: L('Warmer', 'भरी हुई आवाज़'), settings: { bass: 4, mid: 0, treble: -3 } },
              { id: 'bright', label: L('Brighter', 'चमकदार'), settings: { bass: 0, mid: 0, treble: 6 } },
              { id: 'bass', label: L('More bass', 'ज़्यादा बेस'), settings: { bass: 8, mid: 0, treble: 0 } },
              { id: 'flat', label: L('No change', 'कोई बदलाव नहीं'), settings: { bass: 0, mid: 0, treble: 0 } },
            ]}
            L={L}
          />
          {(['bass', 'mid', 'treble'] as const).map((band) => (
            <NumberSlider
              key={band}
              label={{ bass: L('Bass', 'बेस'), mid: L('Middle', 'मध्य'), treble: L('Treble', 'ट्रेबल') }[band]}
              suffix="dB"
              value={step[band]}
              min={-15}
              max={15}
              step={0.5}
              onChange={(db) => onChange({ ...step, [band]: Math.max(-24, Math.min(24, db)) })}
            />
          ))}
        </div>
      )
    case 'compress':
      return (
        <div className="aud-params">
          <Presets
            label={L('Ready settings', 'तैयार सेटिंग')}
            value={step}
            onChange={(settings) => onChange({ ...step, ...settings })}
            options={[
              {
                id: 'speech',
                label: L('Speech', 'बोली'),
                settings: { thresholdDb: -24, ratio: 3, attack: 10, release: 200 },
              },
              {
                id: 'gentle',
                label: L('Gentle (music)', 'हल्का (संगीत)'),
                settings: { thresholdDb: -18, ratio: 2, attack: 25, release: 250 },
              },
              {
                id: 'strong',
                label: L('Strong (noisy places)', 'ज़ोरदार (शोर वाली जगह)'),
                settings: { thresholdDb: -32, ratio: 6, attack: 5, release: 150 },
              },
            ]}
            L={L}
          />
          <NumberSlider
            label={L('Turn down above', 'इससे ऊपर धीमा करें')}
            suffix="dBFS"
            value={step.thresholdDb}
            min={-60}
            max={0}
            step={1}
            onChange={(thresholdDb) => onChange({ ...step, thresholdDb: Math.min(0, thresholdDb) })}
          />
          <NumberSlider
            label={L('How strongly', 'कितने ज़ोर से')}
            suffix=": 1"
            value={step.ratio}
            min={1}
            max={12}
            step={0.5}
            typedMax={50}
            onChange={(ratio) => onChange({ ...step, ratio: Math.max(1, ratio) })}
          />
          <NumberSlider
            label={L('Reacts in', 'कितनी जल्दी पकड़े')}
            suffix="ms"
            value={step.attack}
            min={1}
            max={100}
            step={1}
            onChange={(attack) => onChange({ ...step, attack: Math.max(0.1, attack) })}
          />
          <NumberSlider
            label={L('Lets go in', 'कितनी देर में छोड़े')}
            suffix="ms"
            value={step.release}
            min={20}
            max={1000}
            step={10}
            onChange={(release) => onChange({ ...step, release: Math.max(1, release) })}
          />
          <label className="switch">
            <input
              type="checkbox"
              checked={step.makeup}
              onChange={(e) => onChange({ ...step, makeup: e.target.checked })}
            />
            {L('Then make it all louder', 'फिर सब थोड़ा तेज़ करें')}
          </label>
        </div>
      )
    case 'limit':
      return (
        <NumberSlider
          label={L('Nothing louder than', 'इससे तेज़ कुछ नहीं')}
          suffix="dBFS"
          value={step.ceilingDb}
          min={-20}
          max={0}
          step={0.5}
          onChange={(ceilingDb) => onChange({ ...step, ceilingDb: Math.min(0, ceilingDb) })}
        />
      )
    case 'loudness':
      return (
        <div className="aud-params">
          <Presets
            label={L('For', 'किसके लिए')}
            value={step}
            onChange={(settings) => onChange({ ...step, ...settings })}
            options={[
              { id: 'podcast', label: L('Podcast (−16 LUFS)', 'पॉडकास्ट (−16 LUFS)'), settings: { target: -16 } },
              {
                id: 'music',
                label: L('Music apps and video sites (−14 LUFS)', 'संगीत ऐप और वीडियो साइट (−14 LUFS)'),
                settings: { target: -14 },
              },
              { id: 'book', label: L('Audiobook (−20 LUFS)', 'ऑडियोबुक (−20 LUFS)'), settings: { target: -20 } },
              { id: 'tv', label: L('Television (−23 LUFS)', 'टीवी (−23 LUFS)'), settings: { target: -23 } },
            ]}
            L={L}
          />
          <NumberSlider
            label={L('Loudness', 'आवाज़ का स्तर')}
            suffix="LUFS"
            value={step.target}
            min={-40}
            max={-8}
            step={0.5}
            onChange={(target) => onChange({ ...step, target: Math.max(-60, Math.min(-5, target)) })}
          />
          <NumberSlider
            label={L('Nothing louder than', 'इससे तेज़ कुछ नहीं')}
            suffix="dBFS"
            value={step.ceilingDb}
            min={-9}
            max={0}
            step={0.5}
            onChange={(ceilingDb) => onChange({ ...step, ceilingDb: Math.min(0, ceilingDb) })}
          />
        </div>
      )
    case 'channels': {
      const modes: [ChannelMode, string][] = [
        ['mono', L('Mix to mono', 'मिलाकर मोनो')],
        ['stereo', L('Mono to stereo', 'मोनो से स्टीरियो')],
        ['swap', L('Swap left and right', 'बाएँ और दाएँ की अदला-बदली')],
        ['left', L('Only the left side', 'सिर्फ़ बायाँ')],
        ['right', L('Only the right side', 'सिर्फ़ दायाँ')],
      ]
      return (
        <label className="field">
          <span>{L('Channels', 'चैनल')}</span>
          <select value={step.mode} onChange={(e) => onChange({ ...step, mode: e.target.value as ChannelMode })}>
            {modes.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )
    }
    case 'speed':
      return (
        <>
          <NumberSlider
            label={L('Speed', 'स्पीड')}
            suffix="×"
            value={step.factor}
            min={0.25}
            max={4}
            step={0.05}
            onChange={(factor) => onChange({ ...step, factor: Math.max(0.05, factor) })}
          />
          <p className="hint">
            {L('Like a tape: faster is shorter and higher.', 'टेप की तरह: तेज़ करने पर छोटा और पतला सुर।')}
          </p>
        </>
      )
    case 'tempo':
      return (
        <>
          <NumberSlider
            label={L('Tempo', 'रफ़्तार')}
            suffix="×"
            value={step.factor}
            min={0.5}
            max={2}
            step={0.05}
            typedMax={4}
            onChange={(factor) => onChange({ ...step, factor: Math.max(0.1, factor) })}
          />
          <p className="hint">
            {L('Sounds most natural between 0.75× and 1.5×.', '0.75× से 1.5× के बीच सबसे स्वाभाविक लगता है।')}
          </p>
        </>
      )
    case 'pitch':
      return (
        <NumberSlider
          label={L('Higher or lower', 'ऊँचा या नीचा')}
          suffix={L('semitones', 'सेमीटोन')}
          value={step.semitones}
          min={-12}
          max={12}
          step={1}
          onChange={(semitones) => onChange({ ...step, semitones: Math.max(-24, Math.min(24, semitones)) })}
        />
      )
    case 'resample':
      return (
        <label className="field">
          <span>{L('Sample rate', 'सैंपल रेट')}</span>
          <select value={step.rate} onChange={(e) => onChange({ ...step, rate: Number(e.target.value) })}>
            {RATES.map((rate) => (
              <option key={rate} value={rate}>
                {rate / 1000} kHz
              </option>
            ))}
          </select>
        </label>
      )
  }
}
