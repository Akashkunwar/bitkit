import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, Redo2, SkipBack, Undo2 } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { AUDIO_ACCEPT, looksLikeMedia } from '../../lib/audioDecode'
import type { AudioStats } from '../../lib/audioDsp'
import type { EditKind, Range } from '../../lib/audioSteps'
import { audioFacts, readSound, type AudioFacts, type SoundOptions } from '../../lib/audioStream'
import { showClock } from '../../lib/captions'
import { StepError, type Sound, type Which } from '../../lib/editorEngine'
import { editingBytes, roomFor } from '../../lib/editorMemory'
import { useI18n } from '../../lib/i18n'
import { SoundEditor } from '../../lib/soundEditor'
import { timeAfterNear, timeBackThrough, timeThrough, type TimeMap } from '../../lib/timeMap'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { useTouch } from '../../lib/useMedia'
import { usePasteMedia } from '../../lib/usePasteMedia'
import { clampView, partsOf, type View } from '../../lib/waveView'
import { TimeField } from '../captions/TimeField'
import { Busy } from './Busy'
import { LevelsPanel } from './LevelsPanel'
import { audioProblem } from './messages'
import { OpenPanel } from './OpenPanel'
import { PartsPanel, type Part } from './PartsPanel'
import { SaveSound } from './SaveSound'
import { StepList } from './StepList'
import { newStep, newStepId, stepName } from './steps'
import { useEdits } from './useEdits'
import { canPlaySound, useSoundPlayer } from './useSoundPlayer'
import { WaveEditor } from './WaveEditor'
import './audio.css'

type Opened = { file: File; facts: AudioFacts | null; source: Sound; options: SoundOptions }

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'audio'
const lengthOf = (sound: Sound) => sound.frames / sound.sampleRate

export default function AudioTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const touch = useTouch()
  const edits = useEdits()
  const { steps, markers, firstName, change, undo, redo, reset } = edits

  const [opened, setOpened] = useState<Opened | null>(null)
  /** A long file waiting for an answer about how to open it. */
  const [asking, setAsking] = useState<{ file: File; facts: AudioFacts } | null>(null)
  const [result, setResult] = useState<{ sound: Sound; maps: TimeMap[]; ids: number[] } | null>(null)
  const [stats, setStats] = useState<{ source: AudioStats | null; result: AudioStats | null }>({
    source: null,
    result: null,
  })
  const [which, setWhich] = useState<Which>('result')
  const [selection, setSelection] = useState<Range | null>(null)
  const [view, setView] = useState<View>({ start: 0, end: 1 })
  const [busy, setBusy] = useState<{ label: string; fraction?: number; loading?: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [problem, setProblem] = useState<{ id: number; text: string } | null>(null)
  /** Redraws the clock after the playhead was moved by hand. */
  const [moved, setMoved] = useState(0)

  const editor = useRef<SoundEditor | null>(null)
  const loading = useRef<AbortController | null>(null)
  const read = useCallback(
    (from: Which, at: number, count: number) =>
      editor.current ? editor.current.read(from, at, count) : Promise.resolve([]),
    [],
  )
  const { player, playing, now } = useSoundPlayer(read)

  useUnsavedWork(opened && (steps.length || markers.length) ? { steps, markers } : null)

  const letGo = () => {
    loading.current?.abort()
    loading.current = null
    player.seek(0)
    editor.current?.close()
    editor.current = null
  }
  useEffect(
    () => () => {
      loading.current?.abort()
      editor.current?.close()
      editor.current = null
    },
    [],
  )

  const open = async (file: File, facts: AudioFacts | null, options: SoundOptions) => {
    letGo()
    setAsking(null)
    setOpened(null)
    setResult(null)
    setError(null)
    setProblem(null)
    reset()
    const controller = new AbortController()
    loading.current = controller
    const label = L(`Opening ${file.name}`, `${file.name} खुल रही है`)
    setBusy({ label, fraction: 0, loading: true })
    try {
      const audio = await readSound(
        file,
        options,
        (fraction) => setBusy({ label, fraction, loading: true }),
        controller.signal,
      )
      if (controller.signal.aborted) return
      const next = new SoundEditor()
      editor.current = next
      const source = await next.open(audio)
      if (editor.current !== next) return
      setOpened({ file, facts, source, options })
      setResult({ sound: source, maps: [], ids: [] })
      setStats({ source: null, result: null })
      setWhich('result')
      setSelection(null)
      setView({ start: 0, end: lengthOf(source) })
      setBusy(null)
      const measured = await next.stats('source')
      if (editor.current === next) setStats((old) => ({ source: measured, result: old.result }))
    } catch (failure) {
      if (controller.signal.aborted || (failure instanceof Error && failure.name === 'AbortError')) return
      setError(audioProblem(failure, L))
    } finally {
      if (loading.current === controller) {
        loading.current = null
        setBusy(null)
      }
    }
  }

  const take = async (files: File[]) => {
    const file = files.find(looksLikeMedia)
    if (!file) {
      setError(L('That is not an audio or video file.', 'यह ऑडियो या वीडियो फ़ाइल नहीं है।'))
      return
    }
    setError(null)
    try {
      const facts = await audioFacts(file)
      const { deviceMemory } = navigator as Navigator & { deviceMemory?: number }
      if (facts && editingBytes(facts.duration, facts) > roomFor(deviceMemory, touch).comfortable) {
        // Asked before anything is let go, so Cancel leaves the page as it was.
        player.pause()
        setAsking({ file, facts })
        return
      }
      await open(file, facts, {})
    } catch (failure) {
      setError(audioProblem(failure, L))
    }
  }
  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
  })
  usePasteMedia((files) => void take(files))

  /* ---------------------------------------------------------- the steps */

  const active = useMemo(() => steps.filter((step) => !step.off), [steps])
  const recipe = useMemo(() => JSON.stringify(active.map(({ step }) => step)), [active])
  const latest = useRef({ which, view, selection, result, playing, active })
  latest.current = { which, view, selection, result, playing, active }

  useEffect(() => {
    const worker = editor.current
    const before = latest.current.result
    if (!opened || !worker || !before) return
    const list = latest.current.active
    if (JSON.stringify(list.map(({ step }) => step)) !== recipe) return
    let over = false
    // Said at once, so nobody saves the sound from before this change.
    const changing = before.ids.length > 0 || list.length > 0
    if (changing) setBusy({ label: L('Working', 'काम हो रहा है') })
    const timer = window.setTimeout(
      async () => {
        try {
          const { sound, maps } = await worker.run(
            list.map(({ step }) => step),
            (fraction) => {
              const step = list[Math.min(list.length - 1, Math.floor(fraction * list.length + 1e-9))]
              if (!over)
                setBusy({ label: step ? stepName(step.step.kind, L) : L('Working', 'काम हो रहा है'), fraction })
            },
          )
          if (over) return
          const { which: shown, view: seen, selection: chosen, playing: sounding } = latest.current
          setResult({ sound, maps, ids: list.map(({ id }) => id) })
          setProblem(null)
          setBusy(null)
          setStats((old) => ({ ...old, result: null }))
          if (shown === 'result') {
            // What was on screen, selected or playing stays with the same moment of the recording.
            const follow = (time: number) =>
              maps.reduce((at, map) => timeAfterNear(map, at), timeBackThrough(before.maps, time))
            const length = lengthOf(sound)
            const all = seen.end - seen.start >= lengthOf(before.sound) - 1e-6
            setView(
              all
                ? { start: 0, end: length }
                : clampView({ start: follow(seen.start), end: follow(seen.start) + seen.end - seen.start }, length),
            )
            if (chosen) {
              const ends = [follow(chosen.start), follow(chosen.end)].sort((a, b) => a - b)
              const whole = ends[0] < 0.001 && ends[1] > length - 0.001
              setSelection(ends[1] - ends[0] < 0.005 || whole ? null : { start: ends[0], end: ends[1] })
            }
            const at = Math.min(length, follow(player.now()))
            if (sounding) void player.play({ which: 'result', ...sound }, at, length)
            else player.seek(at)
            setMoved((n) => n + 1)
          }
          const measured = await worker.stats('result')
          if (!over) setStats((old) => ({ ...old, result: measured }))
        } catch (failure) {
          if (over || (failure instanceof Error && failure.name === 'AbortError')) return
          setBusy(null)
          if (failure instanceof StepError && list[failure.step]) {
            setProblem({
              id: list[failure.step].id,
              text: failure.empty
                ? L(
                    'Nothing is left after this step. Change it or turn it off.',
                    'इसके बाद कुछ नहीं बचता। इसे बदलें या बंद करें।',
                  )
                : audioProblem(new Error(failure.message), L),
            })
            return
          }
          // The worker is gone, most likely for want of memory, and the sound with it.
          setError(audioProblem(failure, L))
          setOpened(null)
          setResult(null)
          worker.close()
        }
      },
      list.length ? 250 : 0,
    )
    return () => {
      over = true
      window.clearTimeout(timer)
      worker.stop()
    }
    // Only a different recipe or another file starts the work again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe, opened])

  // Ctrl or Cmd with Z, unless the visitor is typing somewhere.
  const isOpen = opened !== null
  useEffect(() => {
    if (!isOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      if ((event.target as HTMLElement | null)?.closest('input:not([type=range]):not([type=checkbox]), textarea'))
        return
      event.preventDefault()
      if (key === 'z' && !event.shiftKey) undo()
      else redo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, undo, redo])

  /* --------------------------------------------------- what is on screen */

  const sound = which === 'source' ? opened?.source : result?.sound
  const duration = sound ? lengthOf(sound) : 0
  const maps = useMemo(() => result?.maps ?? [], [result])

  /** From the time on screen to the time in the edited sound. */
  const toResult = (time: number) => maps.reduce((at, map) => timeAfterNear(map, at), time)
  const toSource = (time: number) => timeBackThrough(maps, time)

  const switchTo = (next: Which) => {
    if (next === which || !opened || !result) return
    const convert = next === 'source' ? toSource : toResult
    const target = next === 'source' ? opened.source : result.sound
    const length = lengthOf(target)
    const at = convert(player.now())
    if (selection) {
      const ends = [convert(selection.start), convert(selection.end)].sort((a, b) => a - b)
      setSelection(ends[1] - ends[0] < 0.005 ? null : { start: ends[0], end: ends[1] })
    }
    const all = view.end - view.start >= duration - 1e-6
    const start = convert(view.start)
    setView(all ? { start: 0, end: length } : clampView({ start, end: start + view.end - view.start }, length))
    setWhich(next)
    if (playing) void player.play({ which: next, ...target }, at, length)
    else player.seek(Math.min(length, at))
  }

  const some = selection && selection.end - selection.start > 0.01 ? selection : null

  const toggle = () => {
    if (!sound) return
    if (playing) {
      player.pause()
      return
    }
    const at = player.now()
    if (some) {
      const inside = at > some.start && at < some.end - 0.02
      void player.play({ which, ...sound }, inside ? at : some.start, some.end)
    } else void player.play({ which, ...sound }, at >= duration - 0.02 ? 0 : at, duration)
  }

  const seek = useCallback(
    (seconds: number) => {
      const { which: shown, playing: sounding, result: current } = latest.current
      const target = shown === 'source' ? opened?.source : current?.sound
      if (sounding && target) void player.play({ which: shown, ...target }, seconds, lengthOf(target))
      else player.seek(seconds)
      setMoved((n) => n + 1)
    },
    [player, opened],
  )

  /** The selection in the time of the edited sound, which is what a new step receives. */
  const selected = useMemo(() => {
    if (!some || which === 'result') return some
    const ends = [some.start, some.end].map((time) => maps.reduce((at, map) => timeAfterNear(map, at), time))
    ends.sort((a, b) => a - b)
    return ends[1] - ends[0] < 0.005 ? null : { start: ends[0], end: ends[1] }
  }, [some, which, maps])

  const add = (kind: EditKind, own?: { db: number } | 'everything') => {
    if (!result) return
    const all = own === 'everything'
    const step = {
      ...newStep(kind, all ? null : selected, lengthOf(result.sound)),
      ...(all ? {} : own),
    } as ReturnType<typeof newStep>
    change((old) => ({ steps: [...old.steps, { id: newStepId(), step }] }))
    if (which === 'source') switchTo('result')
  }

  const mark = () => {
    if (!opened) return
    const time = which === 'source' ? player.now() : toSource(player.now())
    // Two markers on one spot would make an empty part.
    if (time <= 0.001 || time >= lengthOf(opened.source) || markers.some((m) => Math.abs(m.time - time) < 0.01)) return
    change((old) => ({
      markers: [...old.markers, { id: newStepId(), time, name: '' }].sort((a, b) => a.time - b.time),
    }))
  }

  /** Markers where they are in the sound on screen, and in the edited one. A marker in a part that was cut is hidden. */
  const placed = useMemo(
    () =>
      markers
        .map((marker) => ({
          ...marker,
          shown: which === 'source' ? marker.time : timeThrough(maps, marker.time),
          after: timeThrough(maps, marker.time),
        }))
        .filter((marker) => marker.shown !== null),
    [markers, maps, which],
  )
  const flags = useMemo(() => placed.map(({ shown }) => shown!).sort((a, b) => a - b), [placed])

  const makeParts = (at: (marker: (typeof placed)[number]) => number | null, length: number): Part[] => {
    const real = placed.filter((marker) => at(marker) !== null)
    return partsOf(
      real.map((marker) => at(marker)!),
      length,
    ).map((range, i) => {
      const marker = i ? real.find((item) => Math.abs(at(item)! - range.start) < 1e-6) : undefined
      return { ...range, marker: marker?.id ?? null, name: i ? (marker?.name ?? '') : firstName }
    })
  }
  const shownParts = sound ? makeParts((marker) => marker.shown, duration) : []
  const savedParts = result ? makeParts((marker) => marker.after, lengthOf(result.sound)) : []

  /** How far the edited sound goes past full level, in dB. */
  const over = active.length && stats.result ? stats.result.peakDb : 0

  /** How long the sound is when it reaches each step. */
  const lengths = useMemo(() => {
    const known = new Map<number, number>()
    if (!opened || !result) return known
    let length = lengthOf(opened.source)
    result.ids.forEach((id, i) => {
      known.set(id, length)
      length = result.maps[i].reduce((longest, s) => Math.max(longest, s.at, s.until), 0) || length
    })
    return known
  }, [opened, result])

  const readResult = useCallback((from: number, count: number) => read('result', from, count), [read])
  const readShown = useCallback((from: number, count: number) => read(which, from, count), [read, which])

  const setEdge = (edge: Partial<Range>) => {
    const base = selection ?? { start: 0, end: duration }
    const next = { ...base, ...edge }
    const inside = (time: number) => Math.max(0, Math.min(duration, time))
    const start = inside(next.start)
    const end = inside(next.end)
    if (edge.start !== undefined) setSelection({ start, end: Math.max(start, end) })
    else setSelection({ start: Math.min(start, end), end })
  }

  return (
    <ToolLayout
      title="Audio editor"
      lede="Cut, clean up and level a recording, change one part of it, and save it as MP3 and more."
    >
      {opened || asking ? null : (
        <DropZone
          accept={AUDIO_ACCEPT}
          sample="audio"
          label={L('Drop an audio or video file.', 'ऑडियो या वीडियो फ़ाइल यहाँ डालें।')}
          hint={L(
            'MP3, M4A, OGG, Opus, FLAC, WAV and AIFF, or the sound of a video.',
            'MP3, M4A, OGG, Opus, FLAC, WAV और AIFF, या वीडियो की आवाज़।',
          )}
          buttonLabel={L('Choose file', 'फ़ाइल चुनें')}
          onFiles={(files) => void take(files)}
        />
      )}
      <ErrorText>{error}</ErrorText>
      {asking ? (
        <OpenPanel
          key={`${asking.file.name}:${asking.file.size}`}
          name={asking.file.name}
          facts={asking.facts}
          room={roomFor((navigator as Navigator & { deviceMemory?: number }).deviceMemory, touch)}
          onOpen={(options) => void open(asking.file, asking.facts, options)}
          onCancel={() => setAsking(null)}
          L={L}
        />
      ) : null}
      {busy?.loading ? (
        <Busy
          label={busy.label}
          fraction={busy.fraction}
          onCancel={() => {
            letGo()
            setBusy(null)
          }}
        />
      ) : null}

      {opened && result && sound && !asking ? (
        <div className="aud-stack">
          <section className="panel aud-main" aria-labelledby="aud-wave">
            <div className="aud-title">
              <h2 id="aud-wave">{opened.file.name}</h2>
              <div className="row">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!edits.canUndo}
                  aria-label={L('Undo', 'पीछे लें')}
                  title={L('Undo', 'पीछे लें')}
                  onClick={undo}
                >
                  <Undo2 size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!edits.canRedo}
                  aria-label={L('Redo', 'दोबारा करें')}
                  title={L('Redo', 'दोबारा करें')}
                  onClick={redo}
                >
                  <Redo2 size={17} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="aud-working-place">
              <WaveEditor
                sound={sound}
                view={view}
                onView={setView}
                selection={selection}
                onSelect={setSelection}
                onSeek={seek}
                now={now}
                playing={playing}
                moved={moved}
                onToggle={toggle}
                markers={flags}
                onMark={mark}
                read={readShown}
                L={L}
              />
              {/* Laid over the waveform, so nothing below moves away from under a finger. */}
              {busy && !busy.loading ? (
                <div className="aud-working">
                  <Busy label={busy.label} fraction={busy.fraction} />
                </div>
              ) : null}
            </div>
            <div className="row aud-transport">
              <button type="button" className="btn btn-primary" onClick={toggle} disabled={!canPlaySound()}>
                {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                {playing ? L('Pause', 'रोकें') : some ? L('Play selection', 'चुना हिस्सा चलाएँ') : L('Play', 'चलाएँ')}
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={L('Back to the start', 'शुरू में जाएँ')}
                title={L('Back to the start', 'शुरू में जाएँ')}
                onClick={() => seek(0)}
              >
                <SkipBack size={17} aria-hidden="true" />
              </button>
              <Clock now={now} playing={playing} moved={moved} duration={duration} />
              {active.length ? (
                <Segmented
                  label={L('Which sound', 'कौन सी आवाज़')}
                  hideLabel
                  value={which}
                  onChange={switchTo}
                  options={[
                    { value: 'source', label: L('Original', 'असली') },
                    { value: 'result', label: L('Edited', 'एडिट की हुई') },
                  ]}
                />
              ) : null}
            </div>
            {some ? (
              <div className="aud-selected">
                <div className="aud-part">
                  <TimeField
                    label={L('Selected from', 'यहाँ से चुना')}
                    value={some.start}
                    onChange={(start) => setEdge({ start })}
                    onNow={() => setEdge({ start: now() })}
                    L={L}
                  />
                  <TimeField
                    label={L('to', 'यहाँ तक')}
                    value={some.end}
                    onChange={(end) => setEdge({ end })}
                    onNow={() => setEdge({ end: now() })}
                    L={L}
                  />
                </div>
                <div className="row aud-actions" role="group" aria-label={L('Selected part', 'चुना हुआ हिस्सा')}>
                  <button type="button" className="btn" onClick={() => add('cut')}>
                    {L('Cut out', 'काट दें')}
                  </button>
                  <button type="button" className="btn" onClick={() => add('trim')}>
                    {L('Keep only this', 'सिर्फ़ यही रखें')}
                  </button>
                  <button type="button" className="btn" onClick={() => add('gain', { db: -12 })}>
                    {L('Quieter', 'धीमा करें')}
                  </button>
                  <button type="button" className="btn" onClick={() => add('gain', { db: 6 })}>
                    {L('Louder', 'तेज़ करें')}
                  </button>
                  <button type="button" className="btn" onClick={() => add('mute')}>
                    {L('Mute', 'आवाज़ बंद')}
                  </button>
                  <button type="button" className="btn" onClick={() => add('bleep')}>
                    {L('Bleep', 'बीप')}
                  </button>
                  <button type="button" className="btn" onClick={() => setSelection(null)}>
                    {L('Clear', 'चुनाव हटाएँ')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="aud-none">
                <p className="hint">
                  {L(
                    'Drag across the waveform to select a part. New effects then work on that part only.',
                    'हिस्सा चुनने के लिए लहर पर उँगली या माउस खींचें। नया इफ़ेक्ट फिर उसी हिस्से पर लगेगा।',
                  )}
                </p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    // For those who cannot drag: a selection to adjust with the time boxes.
                    const at = Math.min(now(), Math.max(0, duration - 0.1))
                    setSelection({ start: at, end: Math.min(duration, at + Math.max(0.1, Math.min(5, duration / 4))) })
                  }}
                >
                  {L('Select from the playhead', 'प्लेहेड से चुनें')}
                </button>
              </div>
            )}
          </section>

          <StepList
            edits={edits}
            onAdd={(kind) => add(kind)}
            selection={selected}
            lengths={lengths}
            length={lengthOf(result.sound)}
            now={() => (which === 'source' ? toResult(now()) : now())}
            problem={problem}
            L={L}
          />
          <PartsPanel
            parts={shownParts}
            onMark={mark}
            onName={(part, name) =>
              change(
                (old) =>
                  part.marker === null
                    ? { firstName: name }
                    : { markers: old.markers.map((m) => (m.id === part.marker ? { ...m, name } : m)) },
                `name:${part.marker}`,
              )
            }
            onRemove={(part) => change((old) => ({ markers: old.markers.filter((m) => m.id !== part.marker) }))}
            onSelect={(part) => setSelection({ start: part.start, end: part.end })}
            onPlay={(part) => void player.play({ which, ...sound }, part.start, part.end)}
            L={L}
          />
          <SaveSound
            name={baseName(opened.file.name)}
            sound={result.sound}
            read={readResult}
            selection={selected}
            parts={savedParts}
            waiting={busy !== null}
            over={over}
            onLimit={() => add('limit', 'everything')}
            L={L}
          />
          <LevelsPanel
            file={opened.file}
            own={opened.facts}
            source={opened.source}
            result={result.sound}
            sourceStats={stats.source}
            resultStats={stats.result}
            L={L}
          />
          {/* Last, so the waveform comes first on a phone. A file can still be dropped anywhere on the page. */}
          <DropZone
            accept={AUDIO_ACCEPT}
            compact
            sample={false}
            label={L('Open another file.', 'दूसरी फ़ाइल खोलें।')}
            buttonLabel={L('Choose file', 'फ़ाइल चुनें')}
            onFiles={(files) => void take(files)}
          />
        </div>
      ) : null}
    </ToolLayout>
  )
}

/** The time under the playhead, drawn on its own so the rest of the page can rest. */
function Clock({
  now,
  playing,
  moved,
  duration,
}: {
  now: () => number
  playing: boolean
  moved: number
  duration: number
}) {
  const [time, setTime] = useState(0)
  useEffect(() => {
    setTime(now())
    if (!playing) return
    const timer = window.setInterval(() => setTime(now()), 100)
    return () => window.clearInterval(timer)
  }, [now, playing, moved])
  return (
    <span className="aud-time">
      {showClock(time, 1)} / {showClock(duration, 1)}
    </span>
  )
}
