import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileMusic } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { AUDIO_FORMATS } from '../../lib/audioExport'
import { isAbort } from '../../lib/audioJobs'
import { AudioFileError } from '../../lib/audioStream'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { formatClock } from '../../lib/media'
import { speakPiece, VOICE_RATE } from '../../lib/naturalSpeech/client'
import { showNumber } from '../../lib/numberStyle'
import type { Book } from '../../lib/readAloudFile'
import { speechPieces } from '../../lib/speech'
import { speechToFile } from '../../lib/speechFile'
import { useUnsavedWork } from '../../lib/unsaved'
import { useWakeLock } from '../../lib/wakeLock'
import { ExportPicker } from '../audio/ExportPicker'
import { audioProblem } from '../audio/messages'
import type { SpeechSettings } from './SpeechTool'
import { NATURAL_PIECE } from './useReader'
import { voiceProblem, voiceStep } from './voiceMessages'

type Props = {
  settings: SpeechSettings
  update: (patch: Partial<SpeechSettings>) => void
  voice: string
  allowed: boolean
  text: string
  book: Book | null
  part: number
}

type Progress = { label: string; value?: number }

/** Makes a sound file of the text in the background. Nobody has to listen to it first. */
export function SaveSpeech({ settings, update, voice, allowed, text, book, part }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [scope, setScope] = useState<'part' | 'all'>('part')
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [made, setMade] = useState<{ key: string; file: File; url: string; seconds: number } | null>(null)
  const run = useRef<AbortController | null>(null)
  useEffect(() => () => run.current?.abort(), [])
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made])
  useWakeLock(progress !== null)
  useUnsavedWork(made)

  const { format, kbps, depth, rate } = settings
  const whole = !!book && book.parts.length > 1 && scope === 'all'
  const words = whole ? book.parts.map((item) => item.text).join('\n\n') : text
  const key = `${voice} ${rate} ${format} ${kbps} ${depth} ${words.length} ${words}`
  /** Finished, but the text or the settings have moved on since, as they do when a book goes on to its next chapter. */
  const stale = !!made && made.key !== key
  const { ext, mime } = AUDIO_FORMATS[format]

  const make = async () => {
    const controller = new AbortController()
    run.current = controller
    setError(null)
    setMade(null)
    const pieces = speechPieces(words, NATURAL_PIECE)
    const letters = pieces.reduce((sum, piece) => sum + piece.text.length, 0)
    let done = 0
    let began = 0
    const show = (count: number) => {
      const parts = `${showNumber(count)} / ${showNumber(pieces.length)}`
      const left = done ? (((performance.now() - began) / done) * (letters - done)) / 60_000 : null
      const time =
        left === null || count < 3
          ? ''
          : left < 1
            ? L(' · less than a minute left', ' · एक मिनट से कम बाकी')
            : L(` · about ${Math.ceil(left)} min left`, ` · लगभग ${Math.ceil(left)} मिनट बाकी`)
      setProgress({ label: `${L('Making the sound', 'आवाज़ बन रही है')} · ${parts}${time}`, value: done / letters })
    }
    setProgress({ label: L('Starting', 'शुरू हो रहा है') })
    try {
      const { blob, seconds } = await speechToFile(
        pieces,
        async (piece) => {
          const sound = await speakPiece(piece.text, voice, rate, controller.signal, (step) =>
            setProgress({
              label: voiceStep(step, language),
              value: step.step === 'engine' ? undefined : step.percent / 100,
            }),
          )
          began ||= performance.now()
          return sound
        },
        VOICE_RATE,
        { format, kbps, depth },
        (count) => {
          // The first piece also waits for the voice to load, so it says nothing about the speed.
          if (count > 1) done += pieces[count - 1].text.length
          show(count)
        },
        controller.signal,
      )
      const title = book ? book.name.replace(/\.[^.]+$/, '') : 'speech'
      const label = book && !whole && book.parts.length > 1 ? `-${book.parts[part].page ?? part + 1}` : ''
      const file = new File([blob], `${title}${label}.${ext}`, { type: mime })
      setMade({ key, file, url: URL.createObjectURL(blob), seconds })
    } catch (problem) {
      if (isAbort(problem)) return
      if (problem instanceof AudioFileError && problem.code === 'no-sound') {
        setError(
          L(
            'This voice cannot read this text. Pick a voice for its language.',
            'यह आवाज़ यह टेक्स्ट नहीं पढ़ सकती। इसकी भाषा की आवाज़ चुनें।',
          ),
        )
      } else if (problem instanceof Error && 'code' in problem && !(problem instanceof AudioFileError)) {
        setError(voiceProblem(problem, language))
      } else setError(audioProblem(problem, L))
    } finally {
      if (run.current === controller) {
        run.current = null
        setProgress(null)
      }
    }
  }

  const madeAs = made?.file.name.split('.').pop()?.toUpperCase()
  const files = useMemo(() => (made ? [made.file] : undefined), [made])

  if (settings.engine === 'device') {
    return (
      <p className="hint">
        {L(
          'Browsers do not let a page save their own voices. Choose the natural voice to make an MP3.',
          'ब्राउज़र अपनी आवाज़ें सेव नहीं करने देते। MP3 बनाने के लिए प्राकृतिक आवाज़ चुनें।',
        )}
      </p>
    )
  }

  return (
    <section className="speech-save" aria-labelledby="speech-save">
      <h2 id="speech-save">{L('Save as a sound file', 'आवाज़ की फ़ाइल बनाएँ')}</h2>
      {book && book.parts.length > 1 ? (
        <Segmented
          label={L('How much', 'कितना')}
          value={scope}
          onChange={setScope}
          options={[
            {
              value: 'part',
              label: book.kind === 'pages' ? L('This page', 'यह पेज') : L('This chapter', 'यह अध्याय'),
            },
            { value: 'all', label: L('The whole file', 'पूरी फ़ाइल') },
          ]}
        />
      ) : null}
      <ExportPicker value={{ format, kbps, depth }} onChange={(next) => update(next)} />
      {progress ? (
        <JobProgress label={progress.label} value={progress.value} onStop={() => run.current?.abort()} />
      ) : made && !stale ? null : (
        <button type="button" className="btn" disabled={!allowed || !text.trim()} onClick={() => void make()}>
          <FileMusic size={16} aria-hidden="true" />
          {L(`Make the ${format.toUpperCase()}`, `${format.toUpperCase()} बनाएँ`)}
        </button>
      )}
      <ErrorText>{error}</ErrorText>
      <StatusText>
        {made
          ? L(
              `Ready: ${made.file.name}, ${formatClock(made.seconds)}, ${formatBytes(made.file.size)}`,
              `तैयार है: ${made.file.name}, ${formatClock(made.seconds)}, ${formatBytes(made.file.size)}`,
            )
          : null}
      </StatusText>
      {made ? (
        <>
          {stale ? (
            <p className="hint">
              {L(
                'You changed something after this was made, so it may not match what you see now.',
                'इसके बनने के बाद आपने कुछ बदला है, इसलिए यह अभी के टेक्स्ट या सेटिंग से अलग हो सकती है।',
              )}
            </p>
          ) : null}
          <audio className="speech-made" controls src={made.url} aria-label={made.file.name} />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void downloadNamed(made.file, made.file.name)}
          >
            <Download size={16} aria-hidden="true" />
            {L(`Download ${madeAs}`, `${madeAs} डाउनलोड करें`)}
          </button>
          <SendTo from="speech" files={files} />
        </>
      ) : null}
    </section>
  )
}
