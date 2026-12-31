import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { AUDIO_ACCEPT } from '../../lib/audioDecode'
import { durationOf, type AudioData } from '../../lib/audioDsp'
import { AUDIO_FORMATS, BITRATES, encodeAudio, FORMAT_ORDER, type ExportSettings } from '../../lib/audioExport'
import { isAbort } from '../../lib/audioJobs'
import { AudioFileError, readSound } from '../../lib/audioStream'
import { grantEngineConsent, hasEngineConsent } from '../../lib/cdnConsent'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { formatClock } from '../../lib/media'
import { DownloadError } from '../../lib/pinnedFile'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { stereoWidth, TOO_NARROW, VOCAL_RATE, type Stereo, type VocalWay } from '../../lib/vocals'
import { closeVocals, splitSong, vocalsModelIsHere, VOCALS_BYTES, type VocalsStep } from '../../lib/vocalsEngine'
import { useWakeLock } from '../../lib/wakeLock'
import { Busy } from '../audio/Busy'
import { ExportPicker } from '../audio/ExportPicker'
import { audioProblem } from '../audio/messages'
import { canPlayAudio, useAudioPlayer } from '../audio/useAudioPlayer'
import { MiniWave } from '../audio/Waveform'
import './vocals.css'

const DEFAULTS = {
  way: 'model' as VocalWay,
  format: 'mp3' as ExportSettings['format'],
  kbps: 192,
  depth: 16 as ExportSettings['depth'],
}

const RULES: SettingRules<typeof DEFAULTS> = {
  way: ['quick', 'model'],
  format: FORMAT_ORDER,
  kbps: BITRATES,
  depth: [16, 24, 32],
}

/** In whole megabytes, as the notice about the download gives it. */
const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`

/** Longer than this, in seconds, the sound may not fit in a phone's memory. */
const LONG = 12 * 60

type Track = 'music' | 'voice'
type Result = { file: File; way: VocalWay; tracks: Record<Track, AudioData> }
type Problem = 'mono' | 'download' | { error: unknown }

const asAudio = (channels: Stereo): AudioData => ({ sampleRate: VOCAL_RATE, channels })

export default function VocalsTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings('vocals', DEFAULTS, RULES)
  const { way, format, kbps, depth } = settings
  const [file, setFile] = useState<File | null>(null)
  const [allowed, setAllowed] = useState(() => hasEngineConsent('vocals'))
  const [here, setHere] = useState(false)
  const [busy, setBusy] = useState<{ label: string; fraction?: number } | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  /** The last piece of work was saving, so its progress belongs beside the Download buttons. */
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [track, setTrack] = useState<Track>('music')
  const run = useRef<AbortController | null>(null)
  const player = useAudioPlayer()
  useUnsavedWork(result)
  useWakeLock(busy !== null)

  useEffect(() => {
    let live = true
    void vocalsModelIsHere().then((found) => live && setHere(found))
    return () => {
      live = false
      run.current?.abort()
      closeVocals()
    }
  }, [])

  const open = (files: File[]) => {
    if (!files[0]) return
    run.current?.abort()
    player.stop()
    setFile(files[0])
    setResult(null)
    setProblem(null)
  }
  useHandoff((payload) => {
    if (payload.files?.length) open(payload.files)
  })

  /** Runs one piece of work with a Cancel button. Null when it was cancelled or did not work. */
  const work = async <T,>(label: string, job: (signal: AbortSignal) => Promise<T>): Promise<T | null> => {
    run.current?.abort()
    const controller = new AbortController()
    run.current = controller
    setProblem(null)
    setBusy({ label })
    try {
      return await job(controller.signal)
    } catch (error) {
      if (!isAbort(error) && !controller.signal.aborted) {
        setProblem(error instanceof DownloadError ? 'download' : { error })
      }
      return null
    } finally {
      if (run.current === controller) {
        run.current = null
        setBusy(null)
      }
    }
  }

  const describe = (step: VocalsStep, began: number) => {
    if (step.step === 'download') {
      const { loaded, total } = step
      return {
        label: L(
          `Downloading the model, ${megabytes(loaded)} of ${megabytes(total)}`,
          `मॉडल डाउनलोड हो रहा है, ${megabytes(total)} में से ${megabytes(loaded)}`,
        ),
        fraction: loaded / total,
      }
    }
    if (step.step === 'engine') return { label: L('Starting the model', 'मॉडल शुरू हो रहा है') }
    const { fraction } = step
    const left = fraction > 0.08 ? ((performance.now() - began) / 1000) * (1 / fraction - 1) : null
    const time =
      left === null || left < 5
        ? ''
        : L(` · about ${formatClock(Math.ceil(left))} left`, ` · लगभग ${formatClock(Math.ceil(left))} बाकी`)
    return { label: L('Separating voice and music', 'आवाज़ और संगीत अलग हो रहे हैं') + time, fraction }
  }

  const split = async () => {
    if (!file) return
    player.stop()
    setSaving(false)
    setResult(null)
    const tracks = await work(L('Opening the song', 'गाना खुल रहा है'), async (signal) => {
      const label = L('Opening the song', 'गाना खुल रहा है')
      const sound = await readSound(
        file,
        { sampleRate: VOCAL_RATE, channels: 2 },
        (fraction) => setBusy({ label, fraction }),
        signal,
      )
      const [left, right] = sound.channels
      if (!left?.length) throw new AudioFileError('no-sound', 'There is no sound in this file.')
      const mix: Stereo = [left, right ?? left]
      if (way === 'quick' && stereoWidth(mix) < TOO_NARROW) return 'mono' as const
      let began = 0
      const { voice, music } = await splitSong(
        mix,
        way,
        (step) => {
          if (step.step === 'working') began ||= performance.now()
          setBusy(describe(step, began))
        },
        signal,
      )
      return { voice: asAudio(voice), music: asAudio(music) }
    })
    if (tracks === 'mono') setProblem('mono')
    else if (tracks) {
      setTrack('music')
      setResult({ file, way, tracks })
      if (way === 'model') setHere(true)
    }
  }

  const { ext, mime } = AUDIO_FORMATS[format]
  const base = (result?.file.name ?? 'song').replace(/\.[^.]+$/, '')
  const fileName = (which: Track) => `${base}-${which}.${ext}`

  const encode = async (wanted: Track[]): Promise<File[] | null> => {
    if (!result) return null
    setSaving(true)
    const label = L('Saving', 'सेव हो रहा है')
    return work(label, async (signal) => {
      const files: File[] = []
      for (const [i, which] of wanted.entries()) {
        const blob = await encodeAudio(
          result.tracks[which],
          { format, kbps, depth },
          (fraction) => setBusy({ label, fraction: (i + fraction) / wanted.length }),
          signal,
        )
        files.push(new File([blob], fileName(which), { type: mime }))
      }
      return files
    })
  }

  // Only their kind matters: it decides which tools are offered before anything is saved.
  const offered = useMemo(() => [new File([], `music.${ext}`, { type: mime })], [ext, mime])

  const listen = (which: Track) => {
    if (!result) return
    if (player.playing && track === which) {
      player.pause()
      return
    }
    // The other track goes on at the same moment of the song, which makes the two easy to compare.
    const sound = result.tracks[which]
    const from = player.position()
    const length = durationOf(sound)
    setTrack(which)
    player.play(sound, from >= length - 0.05 ? 0 : from, length)
  }

  const names: Record<Track, string> = {
    music: L('Music without the voice', 'बिना आवाज़ का संगीत'),
    voice: L('Voice only', 'सिर्फ़ आवाज़'),
  }
  const long = result ? durationOf(result.tracks.music) > LONG : (file?.size ?? 0) > 30_000_000
  const mustAllow = way === 'model' && !allowed

  const state = (
    <>
      {busy ? <Busy label={busy.label} fraction={busy.fraction} onCancel={() => run.current?.abort()} /> : null}
      <ErrorText>
        {problem === null
          ? null
          : problem === 'mono'
            ? L(
                'Left and right are the same in this recording, so the quick cut has nothing to go by. Use the trained model.',
                'इस रिकॉर्डिंग में बायाँ और दायाँ एक जैसे हैं, इसलिए जल्दी वाला तरीका यहाँ काम नहीं करता। सीखा हुआ मॉडल चुनें।',
              )
            : problem === 'download'
              ? L(
                  'The model did not download. Check your connection and try again, or use the quick cut.',
                  'मॉडल डाउनलोड नहीं हुआ। इंटरनेट देखकर दोबारा कोशिश करें, या जल्दी वाला तरीका चुनें।',
                )
              : audioProblem(problem.error, L)}
      </ErrorText>
    </>
  )

  return (
    <ToolLayout
      title="Vocal remover"
      lede="Split a song into the voice and the music, for karaoke, practice or a remix. The song stays on your device."
    >
      <DropZone
        accept={AUDIO_ACCEPT}
        compact={!!file}
        label={file ? L('Choose another song.', 'दूसरा गाना चुनें।') : L('Drop a song here.', 'गाना यहाँ छोड़ें।')}
        hint={L('MP3, M4A, FLAC, WAV, OGG, or a video with music.', 'MP3, M4A, FLAC, WAV, OGG, या संगीत वाला वीडियो।')}
        // The sample is a tune with nobody singing, so there would be no voice to take out.
        sample={false}
        onFiles={open}
      />

      <section className="panel" aria-labelledby="vocals-how">
        <h2 id="vocals-how">{file ? file.name : L('How to split it', 'कैसे अलग करें')}</h2>
        <Segmented
          label={L('Way', 'तरीका')}
          value={way}
          onChange={(next) => {
            run.current?.abort()
            setProblem(null)
            update({ way: next })
          }}
          options={[
            { value: 'model', label: L('Trained model', 'सीखा हुआ मॉडल') },
            { value: 'quick', label: L('Quick cut', 'जल्दी वाला') },
          ]}
        />
        {way === 'model' ? (
          <>
            <p>
              {L(
                'It has learned what voices sound like, so it finds them in most songs, old mono ones too.',
                'इसने सीखा है कि गाने की आवाज़ कैसी होती है, इसलिए ज़्यादातर गानों में उसे ढूँढ लेता है, पुराने मोनो गानों में भी।',
              )}
            </p>
            <ul className="vocals-needs">
              <li>
                {here
                  ? L('The model is already on this device.', 'मॉडल इस डिवाइस पर पहले से है।')
                  : L(
                      `One download of ${megabytes(VOCALS_BYTES)} from huggingface.co, and an engine of 15 MB from this site. After that it works offline.`,
                      `एक बार huggingface.co से ${megabytes(VOCALS_BYTES)} का डाउनलोड, और इसी साइट से 15 MB का इंजन। इसके बाद यह ऑफ़लाइन चलता है।`,
                    )}
              </li>
              <li>
                {L(
                  'A song of 4 minutes takes about a minute on a laptop, and several minutes on a phone.',
                  '4 मिनट के गाने में लैपटॉप पर लगभग एक मिनट लगता है, और फ़ोन पर कई मिनट।',
                )}
              </li>
              <li>
                {L(
                  'It needs about 1 GB of free memory, so close other heavy tabs first.',
                  'इसे लगभग 1 GB खाली मेमोरी चाहिए, इसलिए पहले दूसरे भारी टैब बंद करें।',
                )}
              </li>
            </ul>
          </>
        ) : (
          <p>
            {L(
              'Takes out what is equally loud on the left and the right, which is where most songs put the voice. It is done in seconds with no download, but other sounds in the middle go too, and some echo of the voice stays.',
              'जो बाएँ और दाएँ बराबर सुनाई देता है, उसे निकालता है। ज़्यादातर गानों में आवाज़ वहीं होती है। यह कुछ सेकंड में बिना डाउनलोड के हो जाता है, पर बीच के दूसरे साज़ भी निकल जाते हैं और आवाज़ की थोड़ी गूँज रह जाती है।',
            )}
          </p>
        )}
        {long ? (
          <p className="hint">
            {L(
              'This is a long file. If the page runs out of memory, split it into parts of about 10 minutes first.',
              'यह फ़ाइल लंबी है। मेमोरी कम पड़े, तो पहले इसे लगभग 10 मिनट के हिस्सों में बाँट लें।',
            )}
          </p>
        ) : null}
        {busy ? null : mustAllow ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              grantEngineConsent('vocals')
              setAllowed(true)
              void split()
            }}
          >
            {file
              ? L('Allow the download and start', 'डाउनलोड की अनुमति दें और शुरू करें')
              : L('Allow the download', 'डाउनलोड की अनुमति दें')}
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-lg" disabled={!file} onClick={() => void split()}>
            {L('Separate voice and music', 'आवाज़ और संगीत अलग करें')}
          </button>
        )}
        {saving && result ? null : state}
      </section>

      <StatusText>
        {result && !busy ? L('Done. Listen to both before you save.', 'हो गया। सेव करने से पहले दोनों सुन लें।') : null}
      </StatusText>
      {result ? (
        <section className="panel" aria-labelledby="vocals-result">
          <h2 id="vocals-result">{L('Result', 'नतीजा')}</h2>
          <div className="vocals-tracks">
            {(['music', 'voice'] as const).map((which) => {
              const on = player.playing && track === which
              return (
                <div key={which} className="vocals-track">
                  <h3>
                    {names[which]} <span className="hint">{formatClock(durationOf(result.tracks[which]))}</span>
                  </h3>
                  <MiniWave audio={result.tracks[which]} width={320} />
                  <div className="row">
                    <button
                      type="button"
                      className="btn"
                      disabled={!canPlayAudio()}
                      aria-label={`${on ? L('Pause', 'रोकें') : L('Play', 'चलाएँ')}: ${names[which]}`}
                      onClick={() => listen(which)}
                    >
                      {on ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                      {on ? L('Pause', 'रोकें') : L('Play', 'चलाएँ')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy !== null}
                      aria-label={`${L('Download', 'डाउनलोड करें')}: ${names[which]}`}
                      onClick={() =>
                        void encode([which]).then((files) => files && downloadNamed(files[0], files[0].name))
                      }
                    >
                      <Download size={16} aria-hidden="true" />
                      {L('Download', 'डाउनलोड करें')}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
          <ExportPicker value={{ format, kbps, depth }} onChange={(next) => update(next)} />
          {saving ? state : null}
          {busy ? null : (
            <SendTo from="vocals" files={offered} share={false} prepare={() => encode(['music', 'voice'])} />
          )}
        </section>
      ) : null}
      <p className="hint">
        {L(
          'Some songs come apart better than others. Songs belong to the people who made them, so ask before you publish a version.',
          'कुछ गाने दूसरों से बेहतर अलग होते हैं। गाने उन्हें बनाने वालों के होते हैं, इसलिए अपना रूप छापने से पहले अनुमति लें।',
        )}
      </p>
    </ToolLayout>
  )
}
