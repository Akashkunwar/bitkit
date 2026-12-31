import { useEffect, useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import {
  AUDIO_FORMATS,
  DEFAULT_EXPORT,
  encodePieces,
  exportSize,
  rateFor,
  type ExportSettings,
} from '../../lib/audioExport'
import type { Range } from '../../lib/audioSteps'
import { downloadNamed } from '../../lib/download'
import type { Sound } from '../../lib/editorEngine'
import { uniqueName } from '../../lib/folder'
import { formatBytes } from '../../lib/format'
import { zipStore, type ZipEntry } from '../../lib/zip'
import { Busy } from './Busy'
import { ExportPicker } from './ExportPicker'
import { audioProblem, type Translate } from './messages'
import type { Part } from './PartsPanel'

type What = 'all' | 'selection' | 'parts'

type Props = {
  name: string
  sound: Sound
  read: (from: number, count: number) => Promise<Float32Array[]>
  selection: Range | null
  parts: Part[]
  /** A step is still being worked on, so the sound is not final yet. */
  waiting: boolean
  /** How far the sound goes past full level, in dB. */
  over: number
  onLimit: () => void
  L: Translate
}

/** Names come from people, so anything a file system would refuse is taken out. */
const cleanName = (name: string) =>
  name
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    // A leading dot hides the file on a Mac or Linux.
    .replace(/^[. ]+/, '')
    .trim()

export function SaveSound({ name, sound, read, selection, parts, waiting, over, onLimit, L }: Props) {
  const [settings, setSettings] = useState<ExportSettings>(DEFAULT_EXPORT)
  const [what, setWhat] = useState<What>('all')
  const [busy, setBusy] = useState<{ label: string; fraction: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useRef<AbortController | null>(null)
  useEffect(() => () => run.current?.abort(), [])

  const duration = sound.frames / sound.sampleRate
  const some = selection && selection.end - selection.start > 0.01 ? selection : null
  // The choice stays where it was when a selection or the markers go away, but it no longer applies.
  const chosen: What = what === 'selection' && !some ? 'all' : what === 'parts' && parts.length < 2 ? 'all' : what
  const { ext: extension, mime } = AUDIO_FORMATS[settings.format]
  const seconds = chosen === 'selection' ? some!.end - some!.start : duration
  const channels = AUDIO_FORMATS[settings.format].lossy ? Math.min(2, sound.channels) : sound.channels
  const bytes = exportSize(settings, seconds, rateFor(settings.format, sound.sampleRate), channels)

  const encode = (range: Range, label: string, from: number, share: number, signal: AbortSignal) => {
    const first = Math.round(range.start * sound.sampleRate)
    const frames = Math.min(sound.frames, Math.round(range.end * sound.sampleRate)) - first
    return encodePieces(
      { ...sound, frames },
      (at, count) => read(first + at, count),
      settings,
      (fraction) => setBusy({ label, fraction: from + fraction * share }),
      signal,
    )
  }

  /** The finished file, or a ZIP of all the parts. Null when it was stopped or did not work. */
  const make = async (): Promise<File | null> => {
    const controller = new AbortController()
    run.current?.abort()
    run.current = controller
    setError(null)
    const saving = L('Saving', 'सेव हो रहा है')
    setBusy({ label: saving, fraction: 0 })
    try {
      if (chosen !== 'parts') {
        const range = chosen === 'selection' ? some! : { start: 0, end: duration }
        const blob = await encode(range, saving, 0, 1, controller.signal)
        return new File([blob], `${name}${chosen === 'selection' ? '-part' : '-edited'}.${extension}`, { type: mime })
      }
      const used = new Set<string>()
      const entries: ZipEntry[] = []
      for (const [i, part] of parts.entries()) {
        const label = L(
          `Saving part ${i + 1} of ${parts.length}`,
          `${parts.length} में से हिस्सा ${i + 1} सेव हो रहा है`,
        )
        const blob = await encode(part, label, i / parts.length, 1 / parts.length, controller.signal)
        const number = String(i + 1).padStart(String(parts.length).length, '0')
        entries.push({
          name: uniqueName(`${cleanName(part.name) || `${name} ${number}`}.${extension}`, used),
          data: new Uint8Array(await blob.arrayBuffer()),
        })
      }
      return new File([zipStore(entries) as BlobPart], `${name}-parts.zip`, { type: 'application/zip' })
    } catch (problem) {
      if (!controller.signal.aborted) setError(audioProblem(problem, L))
      return null
    } finally {
      if (run.current === controller) {
        run.current = null
        setBusy(null)
      }
    }
  }

  // Only its kind matters here: it decides which tools are offered.
  const offered = useMemo(() => [new File([], `${name}.${extension}`, { type: mime })], [name, extension, mime])

  return (
    <section className="panel" aria-labelledby="aud-save">
      <h2 id="aud-save">{L('Save', 'सेव करें')}</h2>
      {some || parts.length > 1 ? (
        <Segmented
          label={L('What to save', 'क्या सेव करें')}
          value={chosen}
          onChange={setWhat}
          options={[
            { value: 'all' as What, label: L('Everything', 'पूरी आवाज़') },
            ...(some ? [{ value: 'selection' as What, label: L('Selected part', 'चुना हिस्सा') }] : []),
            ...(parts.length > 1
              ? [
                  {
                    value: 'parts' as What,
                    label: L(`${parts.length} parts (ZIP)`, `${parts.length} हिस्से (ZIP)`),
                  },
                ]
              : []),
          ]}
        />
      ) : null}
      <ExportPicker value={settings} onChange={setSettings} />
      {over > 0.05 ? (
        <div className="banner warn aud-over">
          <span>
            {L(
              `The loudest moment is ${over.toFixed(1)} dB too loud, so it could crackle in the saved file.`,
              `सबसे तेज़ पल ${over.toFixed(1)} dB ज़्यादा तेज़ है, इसलिए सेव की गई फ़ाइल में आवाज़ फट सकती है।`,
            )}
          </span>
          <button type="button" className="btn" disabled={waiting} onClick={onLimit}>
            {L('Hold the peaks down', 'तेज़ पल दबाएँ')}
          </button>
        </div>
      ) : null}
      {busy ? (
        <Busy label={busy.label} fraction={busy.fraction} onCancel={() => run.current?.abort()} />
      ) : (
        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={waiting}
            onClick={() =>
              void make().then((file) => {
                if (file) return downloadNamed(file, file.name)
              })
            }
          >
            <Download size={16} aria-hidden="true" />
            {L('Download', 'डाउनलोड करें')}
          </button>
          <span className="hint">{L(`About ${formatBytes(bytes)}`, `लगभग ${formatBytes(bytes)}`)}</span>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      {chosen === 'parts' || busy || waiting ? null : (
        <SendTo
          from="audio"
          files={offered}
          share={false}
          prepare={async () => {
            const file = await make()
            return file ? [file] : null
          }}
        />
      )}
    </section>
  )
}
