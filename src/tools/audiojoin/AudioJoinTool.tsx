import { useMemo, useRef, useState } from 'react'
import { SlidersHorizontal, Trash2 } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { SortableGrid } from '../../components/SortableGrid'
import { ErrorText } from '../../components/ErrorText'
import { downloadNamed } from '../../lib/download'
import { formatClock } from '../../lib/media'
import { AUDIO_ACCEPT, looksLikeMedia } from '../../lib/audioDecode'
import { durationOf, joinedFrames, trimAudio, type AudioData, type JoinOptions } from '../../lib/audioDsp'
import { AUDIO_FORMATS, BITRATES, encodeAudio, FORMAT_ORDER, type ExportSettings } from '../../lib/audioExport'
import { isAbort, runAudioJob } from '../../lib/audioJobs'
import { readSound } from '../../lib/audioStream'
import { useHandoff } from '../../lib/useHandoff'
import { useI18n } from '../../lib/i18n'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { useUnsavedWork } from '../../lib/unsaved'
import { useRemoval } from '../../lib/useRemoval'
import { Busy } from '../audio/Busy'
import { ExportPicker } from '../audio/ExportPicker'
import { audioProblem, showChannels, showRate } from '../audio/messages'
import { canPlayAudio, useAudioPlayer } from '../audio/useAudioPlayer'
import { MiniWave } from '../audio/Waveform'
import { ClipEditor } from './ClipEditor'
import type { Clip } from './clips'
import './audiojoin.css'

const RATES = [16000, 22050, 32000, 44100, 48000, 96000]

const DEFAULTS = {
  mode: 'gap' as JoinOptions['mode'],
  seconds: 0.5,
  rateMode: 'highest' as 'highest' | 'fixed',
  fixedRate: 44100,
  channelMode: 'auto' as 'auto' | 'mono' | 'stereo',
  level: false,
  levelBy: 'ear' as 'ear' | 'peak',
  peakDb: 1,
  fadeIn: 0,
  fadeOut: 0,
  format: 'mp3' as ExportSettings['format'],
  kbps: 192,
  depth: 16 as ExportSettings['depth'],
}

const RULES: SettingRules<typeof DEFAULTS> = {
  mode: ['gap', 'crossfade'],
  seconds: { min: 0, max: 60 },
  rateMode: ['highest', 'fixed'],
  fixedRate: RATES,
  channelMode: ['auto', 'mono', 'stereo'],
  levelBy: ['ear', 'peak'],
  peakDb: { min: 0, max: 20 },
  fadeIn: { min: 0, max: 10 },
  fadeOut: { min: 0, max: 10 },
  format: FORMAT_ORDER,
  kbps: BITRATES,
  depth: [16, 24, 32],
}

let clipId = 1

export default function AudioJoinTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const { settings, update } = useToolSettings('audiojoin', DEFAULTS, RULES)
  const [clips, setClips] = useState<Clip[]>([])
  const [editing, setEditing] = useState<number | null>(null)
  useUnsavedWork(clips.length > 1 ? clips : null)
  const [busy, setBusy] = useState<{ label: string; fraction?: number } | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [joined, setJoined] = useState<{ key: string; audio: AudioData } | null>(null)
  const player = useAudioPlayer()
  const clipPlayer = useAudioPlayer()
  const abortRef = useRef<AbortController | null>(null)
  const edited = clips.find((clip) => clip.id === editing) ?? null

  const { mode, seconds, rateMode, fixedRate, channelMode, level, levelBy, peakDb, fadeIn, fadeOut } = settings
  const options: JoinOptions | null = useMemo(() => {
    if (!clips.length) return null
    const sampleRate = rateMode === 'highest' ? Math.max(...clips.map((c) => c.audio.sampleRate)) : fixedRate
    const most = Math.max(...clips.map((c) => c.audio.channels.length))
    const channelCount: 1 | 2 = channelMode === 'mono' ? 1 : channelMode === 'stereo' ? 2 : most > 1 ? 2 : 1
    return {
      mode,
      seconds,
      sampleRate,
      channelCount,
      normalizeDb: level && levelBy === 'peak' ? -peakDb : null,
      level: level && levelBy === 'ear',
      volumes: clips.map((clip) => clip.volume / 100),
      fadeIn,
      fadeOut,
    }
  }, [clips, rateMode, fixedRate, channelMode, mode, seconds, level, levelBy, peakDb, fadeIn, fadeOut])

  const key = JSON.stringify({ clips: clips.map((c) => [c.id, c.start, c.end]), options })
  const current = joined && joined.key === key ? joined.audio : null

  const totalSeconds = useMemo(() => {
    if (!options) return 0
    const lengths = clips.map((c) => Math.round((c.end - c.start) * options.sampleRate))
    return joinedFrames(lengths, options.mode, Math.round(options.seconds * options.sampleRate)) / options.sampleRate
  }, [clips, options])

  /** Shows progress for one piece of work and gives it a Cancel button. Null when it was cancelled or failed. */
  const run = async <T,>(label: string, work: (signal: AbortSignal) => Promise<T>): Promise<T | null> => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setErrors([])
    setBusy({ label, fraction: 0 })
    try {
      return await work(controller.signal)
    } catch (error) {
      if (!isAbort(error) && !controller.signal.aborted) setErrors([audioProblem(error, L)])
      return null
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setBusy(null)
      }
    }
  }

  const add = async (files: File[]) => {
    const media = files.filter(looksLikeMedia)
    const problems: string[] = []
    if (media.length < files.length) {
      problems.push(
        L(
          'Some files were skipped because they are not audio or video.',
          'कुछ फ़ाइलें छोड़ दी गईं, क्योंकि वे ऑडियो या वीडियो नहीं हैं।',
        ),
      )
    }
    await run(L('Opening', 'खुल रहा है'), async (signal) => {
      for (const [i, file] of media.entries()) {
        const label = L(`Opening ${file.name}`, `${file.name} खुल रही है`)
        const show = (fraction: number) => setBusy({ label, fraction: (i + fraction) / media.length })
        show(0)
        try {
          const audio = await readSound(file, {}, show, signal)
          const clip: Clip = { id: clipId++, name: file.name, audio, start: 0, end: durationOf(audio), volume: 100 }
          setClips((list) => [...list, clip])
        } catch (error) {
          if (signal.aborted) throw error
          problems.push(`${file.name}: ${audioProblem(error, L)}`)
        }
      }
    })
    setErrors(problems)
  }

  useHandoff((payload) => {
    if (payload.files?.length) void add(payload.files)
  })

  const build = async (): Promise<AudioData | null> => {
    if (!options || !clips.length) return null
    if (current) return current
    player.stop()
    const label = L('Joining', 'जुड़ रहा है')
    const audio = await run(label, (signal) =>
      runAudioJob(
        { type: 'join', clips: clips.map((c) => trimAudio(c.audio, c.start, c.end)), options },
        ({ fraction }) => setBusy({ label, fraction }),
        signal,
      ),
    )
    if (audio) setJoined({ key, audio })
    return audio
  }

  const preview = async () => {
    if (player.playing) {
      player.pause()
      return
    }
    clipPlayer.stop()
    const audio = await build()
    if (!audio) return
    const from = player.position()
    const length = durationOf(audio)
    player.play(audio, from >= length - 0.01 ? 0 : from, length)
  }

  const { ext, mime } = AUDIO_FORMATS[settings.format]
  const make = async (): Promise<File | null> => {
    const audio = await build()
    if (!audio) return null
    const label = L('Saving', 'सेव हो रहा है')
    const { format, kbps, depth } = settings
    const blob = await run(label, (signal) =>
      encodeAudio(audio, { format, kbps, depth }, (fraction) => setBusy({ label, fraction }), signal),
    )
    return blob && new File([blob], `joined.${ext}`, { type: mime })
  }

  // Only its kind matters: it decides which tools are offered before the clips are joined.
  const offered = useMemo(() => [new File([], `joined.${ext}`, { type: mime })], [ext, mime])

  const change = (id: number, patch: Partial<Clip>) => {
    clipPlayer.stop()
    setClips((list) => list.map((clip) => (clip.id === id ? { ...clip, ...patch } : clip)))
  }

  const remove = (clip: Clip) => {
    if (clip.id === editing) {
      clipPlayer.stop()
      setEditing(null)
    }
    takeOut(
      clips,
      setClips,
      clips.filter((other) => other.id !== clip.id),
      { name: clip.name },
    )
  }

  const sec = L('s', 'से.')

  return (
    <ToolLayout
      title="Audio joiner"
      lede="Put clips one after another, with gaps or crossfades, and save them as one MP3, M4A, OGG, FLAC or WAV."
    >
      <DropZone
        accept={AUDIO_ACCEPT}
        multiple
        compact={clips.length > 0}
        label={
          clips.length
            ? L('Add more clips.', 'और क्लिप जोड़ें।')
            : L('Drop audio or video files.', 'ऑडियो या वीडियो फ़ाइलें यहाँ छोड़ें।')
        }
        hint={L(
          'Drag the cards, or use their number menus, to set the order.',
          'क्रम बदलने के लिए कार्ड खींचें, या उनके नंबर वाले मेन्यू से चुनें।',
        )}
        onFiles={(files) => void add(files)}
      />
      {errors.map((message) => (
        <ErrorText key={message}>{message}</ErrorText>
      ))}
      {busy ? <Busy label={busy.label} fraction={busy.fraction} onCancel={() => abortRef.current?.abort()} /> : null}

      {clips.length ? (
        <div className="aud-stack">
          <section className="panel join-clips" aria-labelledby="join-clips">
            <div className="panel-title">
              <h2 id="join-clips">
                {clips.length} {clips.length === 1 ? L('clip', 'क्लिप') : L('clips', 'क्लिप')}
              </h2>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  player.stop()
                  clipPlayer.stop()
                  setEditing(null)
                  takeOut(clips, setClips, [], { restore: () => setJoined(joined) })
                  setJoined(null)
                }}
              >
                {L('Clear all', 'सब हटाएँ')}
              </button>
            </div>
            <SortableGrid
              ariaLabel={L('Clips, in order', 'क्लिप, क्रम से')}
              items={clips}
              getKey={(c) => String(c.id)}
              getLabel={(c) => c.name}
              cardProps={(c) => ({ 'data-selected': c.id === editing })}
              onMove={(from, to) =>
                setClips((prev) => {
                  const next = prev.slice()
                  const [item] = next.splice(from, 1)
                  next.splice(to, 0, item)
                  return next
                })
              }
              renderMedia={(c) => (
                <div className="join-media">
                  <MiniWave audio={c.audio} />
                  <span className="join-duration">{formatClock(c.end - c.start)}</span>
                  <span className="hint">
                    {showRate(c.audio.sampleRate)} · {showChannels(c.audio.channels.length, L)}
                    {c.volume === 100 ? '' : ` · ${c.volume}%`}
                  </span>
                </div>
              )}
              renderActions={(c) => (
                <>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={L(`Trim and volume of ${c.name}`, `${c.name} को काटें और आवाज़ बदलें`)}
                    title={L('Trim and volume', 'काटें और आवाज़ बदलें')}
                    aria-pressed={c.id === editing}
                    onClick={() => {
                      clipPlayer.stop()
                      setEditing(c.id === editing ? null : c.id)
                    }}
                  >
                    <SlidersHorizontal size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={L(`Remove ${c.name}`, `${c.name} हटाएँ`)}
                    title={L('Remove', 'हटाएँ')}
                    onClick={() => remove(c)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </>
              )}
            />
          </section>

          {edited ? (
            <ClipEditor
              key={edited.id}
              clip={edited}
              onChange={(patch) => change(edited.id, patch)}
              onClose={() => {
                clipPlayer.stop()
                setEditing(null)
              }}
              player={clipPlayer}
              onPlay={() => player.pause()}
              L={L}
            />
          ) : null}

          <section className="panel" aria-labelledby="join-settings">
            <h2 id="join-settings">{L('Join', 'कैसे जोड़ें')}</h2>
            <Segmented
              label={L('Between clips', 'क्लिप के बीच')}
              value={mode}
              onChange={(value) => update({ mode: value })}
              options={[
                { value: 'gap', label: L('Gap of silence', 'थोड़ी चुप्पी') },
                { value: 'crossfade', label: L('Crossfade', 'एक से दूसरे में घुले') },
              ]}
            />
            <NumberSlider
              label={mode === 'gap' ? L('Gap', 'चुप्पी') : L('Crossfade', 'घुलने का समय')}
              suffix={sec}
              value={seconds}
              min={0}
              max={10}
              step={0.1}
              typedMax={60}
              onChange={(value) => update({ seconds: Math.max(0, value) })}
            />
            {mode === 'crossfade' ? (
              <p className="hint">
                {L(
                  'One clip fades out while the next fades in. It never runs longer than the shorter of the two.',
                  'एक क्लिप धीमी होती है और अगली उभरती है। यह दोनों में से छोटी क्लिप से लंबा नहीं होता।',
                )}
              </p>
            ) : null}
            <label className="switch">
              <input type="checkbox" checked={level} onChange={(e) => update({ level: e.target.checked })} />
              {L('Level all clips, so none is louder than the rest', 'सभी क्लिप की आवाज़ बराबर करें')}
            </label>
            {level ? (
              <Segmented
                label={L('Level by', 'किस हिसाब से')}
                value={levelBy}
                onChange={(value) => update({ levelBy: value })}
                options={[
                  { value: 'ear', label: L('How loud they sound', 'कान को कितनी तेज़ लगे') },
                  { value: 'peak', label: L('Loudest moment', 'सबसे तेज़ पल') },
                ]}
              />
            ) : null}
            {level && levelBy === 'peak' ? (
              <NumberSlider
                label={L('Room below full level', 'पूरे स्तर से कितना नीचे')}
                suffix="dB"
                value={peakDb}
                min={0}
                max={20}
                step={0.1}
                onChange={(value) => update({ peakDb: Math.max(0, value) })}
              />
            ) : null}
            <div className="grid-2 aud-gap-top">
              <NumberSlider
                label={L('Fade in at the start', 'शुरू में धीरे-धीरे उभरे')}
                suffix={sec}
                value={fadeIn}
                min={0}
                max={10}
                step={0.1}
                onChange={(value) => update({ fadeIn: Math.max(0, value) })}
              />
              <NumberSlider
                label={L('Fade out at the end', 'अंत में धीरे-धीरे घटे')}
                suffix={sec}
                value={fadeOut}
                min={0}
                max={10}
                step={0.1}
                onChange={(value) => update({ fadeOut: Math.max(0, value) })}
              />
            </div>
            <div className="grid-2">
              <div>
                <Segmented
                  label={L('Sample rate', 'सैंपल रेट')}
                  value={rateMode}
                  onChange={(value) => update({ rateMode: value })}
                  options={[
                    { value: 'highest', label: L('Highest', 'सबसे ऊँचा') },
                    { value: 'fixed', label: L('Choose', 'खुद चुनें') },
                  ]}
                />
                {rateMode === 'fixed' ? (
                  <label className="field">
                    <span>{L('Rate', 'रेट')}</span>
                    <select value={fixedRate} onChange={(e) => update({ fixedRate: Number(e.target.value) })}>
                      {RATES.map((rate) => (
                        <option key={rate} value={rate}>
                          {showRate(rate)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
              <Segmented
                label={L('Channels', 'चैनल')}
                value={channelMode}
                onChange={(value) => update({ channelMode: value })}
                options={[
                  { value: 'auto', label: L('Match clips', 'क्लिप जैसा') },
                  { value: 'mono', label: L('Mono', 'मोनो') },
                  { value: 'stereo', label: L('Stereo', 'स्टीरियो') },
                ]}
              />
            </div>
          </section>

          <section className="panel" aria-labelledby="join-out">
            <h2 id="join-out">{L('Result', 'नतीजा')}</h2>
            <p className="join-total">
              {L('Total', 'कुल')} {formatClock(totalSeconds)} · {showRate(options?.sampleRate ?? 0)} ·{' '}
              {showChannels(options?.channelCount ?? 2, L)}
            </p>
            <ExportPicker value={settings} onChange={({ format, kbps, depth }) => update({ format, kbps, depth })} />
            <div className="row">
              <button
                type="button"
                className="btn"
                disabled={!canPlayAudio() || (Boolean(busy) && !player.playing)}
                onClick={() => void preview()}
              >
                {player.playing ? L('Pause', 'रोकें') : L('Preview', 'सुनकर देखें')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={!player.playing && player.position() === 0}
                onClick={() => player.stop()}
              >
                {L('Stop', 'बंद करें')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={Boolean(busy)}
                onClick={() => void make().then((file) => file && downloadNamed(file, file.name))}
              >
                {L(`Download ${settings.format.toUpperCase()}`, `${settings.format.toUpperCase()} डाउनलोड करें`)}
              </button>
            </div>
            {busy ? null : (
              <SendTo
                from="audiojoin"
                files={offered}
                share={false}
                prepare={async () => {
                  const file = await make()
                  return file ? [file] : null
                }}
              />
            )}
          </section>
        </div>
      ) : null}
    </ToolLayout>
  )
}
