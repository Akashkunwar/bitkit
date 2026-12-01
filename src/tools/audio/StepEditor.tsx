import { NumberSlider } from '../../components/NumberSlider'
import type { AudioOp, ChannelMode, FadeCurve } from '../../lib/audioDsp'
import type { Selection } from './Waveform'

const RATES = [8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000]

const CHANNEL_MODES: { value: ChannelMode; label: string }[] = [
  { value: 'mono', label: 'Stereo to mono (mix)' },
  { value: 'stereo', label: 'Mono to stereo' },
  { value: 'swap', label: 'Swap left and right' },
  { value: 'left', label: 'Left channel only (mono)' },
  { value: 'right', label: 'Right channel only (mono)' },
]

const CURVES: { value: FadeCurve; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'exponential', label: 'Exponential' },
  { value: 'equal-power', label: 'Equal power' },
]

type Props = {
  op: AudioOp
  onChange: (op: AudioOp) => void
  selection: Selection | null
  maxTime: number
}

/** The parameter controls for one step of the edit chain. */
export function StepEditor({ op, onChange, selection, maxTime }: Props) {
  switch (op.kind) {
    case 'trim':
    case 'cut':
      return (
        <div className="aud-params">
          <NumberSlider
            label="From (s)"
            value={op.start}
            min={0}
            max={Math.max(0.01, maxTime)}
            step={0.01}
            onChange={(start) => onChange({ ...op, start })}
          />
          <NumberSlider
            label="To (s)"
            value={op.end}
            min={0}
            max={Math.max(0.01, maxTime)}
            step={0.01}
            onChange={(end) => onChange({ ...op, end })}
          />
          <button
            type="button"
            className="btn btn-sm"
            disabled={!selection}
            onClick={() =>
              selection &&
              onChange({ ...op, start: Number(selection.start.toFixed(3)), end: Number(selection.end.toFixed(3)) })
            }
          >
            Use selection
          </button>
        </div>
      )
    case 'gain':
      return (
        <NumberSlider
          label="Gain"
          suffix="dB"
          value={op.db}
          min={-24}
          max={24}
          step={0.5}
          typedMax={60}
          onChange={(db) => onChange({ ...op, db })}
        />
      )
    case 'fade':
      return (
        <div className="aud-params">
          <NumberSlider
            label="Fade in"
            suffix="s"
            value={op.fadeIn}
            min={0}
            max={10}
            step={0.1}
            typedMax={600}
            onChange={(fadeIn) => onChange({ ...op, fadeIn })}
          />
          <NumberSlider
            label="Fade out"
            suffix="s"
            value={op.fadeOut}
            min={0}
            max={10}
            step={0.1}
            typedMax={600}
            onChange={(fadeOut) => onChange({ ...op, fadeOut })}
          />
          <label className="field">
            <span>Curve</span>
            <select value={op.curve} onChange={(e) => onChange({ ...op, curve: e.target.value as FadeCurve })}>
              {CURVES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )
    case 'normalize':
      return (
        <NumberSlider
          label="Target peak"
          suffix="dBFS"
          value={op.peakDb}
          min={-20}
          max={0}
          step={0.1}
          onChange={(peakDb) => onChange({ ...op, peakDb: Math.min(0, peakDb) })}
        />
      )
    case 'reverse':
      return <p className="hint">Plays the audio backwards.</p>
    case 'silence':
      return (
        <div className="aud-params">
          <NumberSlider
            label="Threshold"
            suffix="dBFS"
            value={op.thresholdDb}
            min={-80}
            max={-10}
            step={1}
            onChange={(thresholdDb) => onChange({ ...op, thresholdDb })}
          />
          <NumberSlider
            label="Shortest gap to remove"
            suffix="s"
            value={op.minSilence}
            min={0.05}
            max={5}
            step={0.05}
            onChange={(minSilence) => onChange({ ...op, minSilence })}
          />
          <NumberSlider
            label="Keep on each side"
            suffix="s"
            value={op.padding}
            min={0}
            max={1}
            step={0.01}
            onChange={(padding) => onChange({ ...op, padding })}
          />
        </div>
      )
    case 'channels':
      return (
        <label className="field">
          <span>Channels</span>
          <select value={op.mode} onChange={(e) => onChange({ ...op, mode: e.target.value as ChannelMode })}>
            {CHANNEL_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      )
    case 'speed':
      return (
        <>
          <NumberSlider
            label="Speed"
            suffix="×"
            value={op.factor}
            min={0.25}
            max={4}
            step={0.05}
            onChange={(factor) => onChange({ ...op, factor: Math.max(0.05, factor) })}
          />
          <p className="hint">Like a tape: faster is shorter and higher.</p>
        </>
      )
    case 'tempo':
      return (
        <>
          <NumberSlider
            label="Tempo"
            suffix="×"
            value={op.factor}
            min={0.5}
            max={2}
            step={0.05}
            typedMax={4}
            onChange={(factor) => onChange({ ...op, factor: Math.max(0.1, factor) })}
          />
          <p className="hint">Keeps the pitch (WSOLA). Speech and steady music hold up best within 0.75× to 1.5×.</p>
        </>
      )
    case 'pitch':
      return (
        <NumberSlider
          label="Pitch"
          suffix="semitones"
          value={op.semitones}
          min={-12}
          max={12}
          step={1}
          onChange={(semitones) => onChange({ ...op, semitones: Math.max(-24, Math.min(24, semitones)) })}
        />
      )
    case 'resample':
      return (
        <label className="field">
          <span>Sample rate</span>
          <select value={op.rate} onChange={(e) => onChange({ ...op, rate: Number(e.target.value) })}>
            {RATES.map((rate) => (
              <option key={rate} value={rate}>
                {rate.toLocaleString()} Hz
              </option>
            ))}
          </select>
        </label>
      )
  }
}
