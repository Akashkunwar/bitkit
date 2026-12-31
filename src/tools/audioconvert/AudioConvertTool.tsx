import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { DropZone } from '../../components/DropZone'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { AUDIO_ACCEPT, looksLikeMedia } from '../../lib/audioDecode'
import {
  AUDIO_FORMATS,
  convertAudio,
  DEFAULT_EXPORT,
  exportSize,
  FORMAT_ORDER,
  type ConvertSettings,
  type WavDepth,
} from '../../lib/audioExport'
import { audioFacts, AudioFileError, type AudioFacts } from '../../lib/audioStream'
import { downloadNamed } from '../../lib/download'
import { uniqueName } from '../../lib/folder'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { formatClock } from '../../lib/media'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteMedia } from '../../lib/usePasteMedia'
import { useQueryMode } from '../../lib/useQueryMode'
import { zipStore } from '../../lib/zip'
import { useRemoval } from '../../lib/useRemoval'
import { Busy } from '../audio/Busy'
import { ExportPicker } from '../audio/ExportPicker'
import { audioProblem, showChannels, showRate } from '../audio/messages'
import './audioconvert.css'

type Result = {
  settings: string
  name: string
  blob: Blob
  url: string
  copied: boolean
  /** Seconds that were read, when the file ended well before it said it would. */
  short: number | null
}

type Row = {
  id: number
  file: File
  /** Undefined while it is being read, null when only converting will tell. */
  facts?: AudioFacts | null
  result?: Result
  problem?: string
  /** The settings the problem belongs to, or 'any' when no setting would help. */
  failed?: string
}

/** One file larger than this cannot be built in a browser tab. */
const FILE_LIMIT = 1.9e9
/** The ZIP is built in memory next to the files it holds. */
const ZIP_LIMIT = 1.2e9

let nextId = 1

export default function AudioConvertTool() {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [format, setFormat] = useQueryMode(FORMAT_ORDER, 'mp3')
  const [quality, setQuality] = useState({ kbps: DEFAULT_EXPORT.kbps, depth: DEFAULT_EXPORT.depth })
  const [sampleRate, setSampleRate] = useState<number | null>(null)
  const [channels, setChannels] = useState<1 | 2 | null>(null)
  const [keepOriginal, setKeepOriginal] = useState(true)
  const [keepTags, setKeepTags] = useState(true)
  const [rows, setRows] = useState<Row[]>([])
  const [working, setWorking] = useState<{ id: number; fraction: number; at: number; of: number } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [zipping, setZipping] = useState(false)
  const stop = useRef<AbortController | null>(null)
  /** Stops only the file being converted, when that one is taken out of the list. */
  const skip = useRef<AbortController | null>(null)
  const latest = useRef(rows)
  latest.current = rows

  const { rates, lossy } = AUDIO_FORMATS[format]
  const settings: ConvertSettings = useMemo(
    () => ({
      format,
      kbps: quality.kbps,
      depth: (format === 'flac' && quality.depth === 32 ? 24 : quality.depth) as WavDepth,
      sampleRate: sampleRate && rates.includes(sampleRate) ? sampleRate : null,
      channels,
      keepOriginal,
      keepTags,
    }),
    [format, quality, sampleRate, rates, channels, keepOriginal, keepTags],
  )
  const settingsKey = JSON.stringify(settings)

  useEffect(
    () => () => {
      stop.current?.abort()
      for (const row of latest.current) if (row.result) URL.revokeObjectURL(row.result.url)
    },
    [],
  )

  const change = (id: number, patch: Partial<Row>) =>
    setRows((list) => list.map((row) => (row.id === id ? { ...row, ...patch } : row)))

  const add = (files: File[]) => {
    const good = files.filter(looksLikeMedia)
    const left = files.length - good.length
    setMessage(
      left
        ? L(
            left === 1
              ? 'One file was left out: it is not audio or video.'
              : `${left} files were left out: they are not audio or video.`,
            `${left} फ़ाइल छोड़ी गई, क्योंकि वह ऑडियो या वीडियो नहीं है।`,
          )
        : null,
    )
    const added: Row[] = good.map((file) => ({ id: nextId++, file }))
    setRows((list) => [...list, ...added])
    void (async () => {
      for (const { id, file } of added) {
        try {
          change(id, { facts: await audioFacts(file) })
        } catch (error) {
          change(id, { facts: null, problem: audioProblem(error, L), failed: 'any' })
        }
      }
    })()
  }

  useHandoff((payload) => {
    if (payload.files?.length) add(payload.files)
  })
  usePasteMedia(add)

  const sizeOf = (row: Row): number | null =>
    row.facts?.duration
      ? exportSize(
          settings,
          row.facts.duration,
          settings.sampleRate ?? row.facts.sampleRate,
          settings.channels ?? row.facts.channels,
        )
      : null

  const pending = rows.filter(
    (row) => row.result?.settings !== settingsKey && row.failed !== 'any' && row.failed !== settingsKey,
  )

  const convert = async () => {
    const controller = new AbortController()
    stop.current = controller
    setMessage(null)
    const queue = pending
    try {
      for (const [index, row] of queue.entries()) {
        if (!latest.current.some((other) => other.id === row.id)) continue
        const size = sizeOf(row)
        if (size && size > FILE_LIMIT) {
          change(row.id, {
            failed: settingsKey,
            problem: L(
              `The result would be about ${formatBytes(size)}, which is too large. Choose MP3, mono or a lower sample rate.`,
              `नतीजा लगभग ${formatBytes(size)} का होगा, जो बहुत बड़ा है। MP3, मोनो या कम सैंपल रेट चुनें।`,
            ),
          })
          continue
        }
        change(row.id, { problem: undefined, failed: undefined })
        const report = (fraction: number) => setWorking({ id: row.id, fraction, at: index + 1, of: queue.length })
        report(0)
        const own = new AbortController()
        skip.current = own
        controller.signal.addEventListener('abort', () => own.abort(), { once: true })
        try {
          const { blob, copied, seconds } = await convertAudio(row.file, settings, report, own.signal)
          if (controller.signal.aborted) return
          if (own.signal.aborted) continue
          const said = row.facts?.duration ?? 0
          const short = seconds !== undefined && said - seconds > Math.max(1, said * 0.02) ? seconds : null
          const name = `${row.file.name.replace(/\.[^.]+$/, '') || 'audio'}.${AUDIO_FORMATS[format].ext}`
          setRows((list) =>
            list.map((other) => {
              if (other.id !== row.id) return other
              if (other.result) URL.revokeObjectURL(other.result.url)
              return {
                ...other,
                result: { settings: settingsKey, name, blob, copied, short, url: URL.createObjectURL(blob) },
              }
            }),
          )
        } catch (error) {
          if (controller.signal.aborted) return
          if (own.signal.aborted) continue
          const hopeless = error instanceof AudioFileError && error.code !== 'codec'
          change(row.id, { problem: audioProblem(error, L), failed: hopeless ? 'any' : settingsKey })
        }
      }
    } finally {
      if (stop.current === controller) stop.current = null
      setWorking(null)
    }
  }

  const release = (gone: Row[]) => {
    for (const row of gone) if (row.result) URL.revokeObjectURL(row.result.url)
  }

  const remove = (row: Row) => {
    if (working?.id === row.id) skip.current?.abort()
    takeOut(
      rows,
      setRows,
      rows.filter((other) => other.id !== row.id),
      { name: row.file.name, expire: () => release([row]) },
    )
  }

  const finished = rows.filter((row) => row.result)

  const sendable = useMemo(
    () =>
      rows.flatMap(({ result }) => (result ? [new File([result.blob], result.name, { type: result.blob.type })] : [])),
    [rows],
  )

  const saveAll = async () => {
    const total = finished.reduce((sum, row) => sum + row.result!.blob.size, 0)
    if (total > ZIP_LIMIT) {
      setMessage(
        L(
          `Together these are ${formatBytes(total)}, too much for one ZIP. Download them one at a time.`,
          `ये सब मिलाकर ${formatBytes(total)} हैं, एक ZIP के लिए बहुत ज़्यादा। इन्हें एक-एक करके डाउनलोड करें।`,
        ),
      )
      return
    }
    setZipping(true)
    try {
      const used = new Set<string>()
      const entries = []
      for (const { result } of finished) {
        entries.push({ name: uniqueName(result!.name, used), data: new Uint8Array(await result!.blob.arrayBuffer()) })
      }
      await downloadNamed(new Blob([zipStore(entries) as BlobPart], { type: 'application/zip' }), 'audio.zip')
    } catch (error) {
      setMessage(audioProblem(error, L))
    } finally {
      setZipping(false)
    }
  }

  const current = working ? rows.find((row) => row.id === working.id) : null

  return (
    <ToolLayout
      title="Audio converter"
      lede="Change audio files to MP3, M4A, OGG, FLAC or WAV, or take the sound out of a video."
    >
      <DropZone
        accept={AUDIO_ACCEPT}
        multiple
        compact={rows.length > 0}
        label={
          rows.length
            ? L('Add more files.', 'और फ़ाइलें जोड़ें।')
            : L('Drop audio or video files here.', 'ऑडियो या वीडियो फ़ाइलें यहाँ डालें।')
        }
        buttonLabel={L('Choose files', 'फ़ाइलें चुनें')}
        hint={
          rows.length
            ? undefined
            : L(
                'Long recordings are fine: they are read a piece at a time.',
                'लंबी रिकॉर्डिंग भी चलेगी, वह टुकड़ों में पढ़ी जाती है।',
              )
        }
        onFiles={add}
      />
      {message ? <ErrorText>{message}</ErrorText> : null}

      <div className="aconv-split" data-files={rows.length > 0}>
        <aside className="panel" aria-label={L('Settings', 'सेटिंग')}>
          <ExportPicker
            value={settings}
            onChange={(next) => {
              if (next.format !== format) setFormat(next.format)
              setQuality({ kbps: next.kbps, depth: next.depth })
              // Asking for another bitrate means wanting the file made again, not copied as it is.
              if (next.kbps !== quality.kbps) setKeepOriginal(false)
            }}
          />
          <div className="aconv-pair">
            <label className="field">
              <span>{L('Sample rate', 'सैंपल रेट')}</span>
              <select
                value={settings.sampleRate ?? ''}
                onChange={(e) => setSampleRate(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">{L('Same as the file', 'फ़ाइल जैसा')}</option>
                {[...rates].reverse().map((rate) => (
                  <option key={rate} value={rate}>
                    {showRate(rate)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{L('Channels', 'चैनल')}</span>
              <select
                value={channels ?? ''}
                onChange={(e) => setChannels(e.target.value ? (Number(e.target.value) as 1 | 2) : null)}
              >
                <option value="">{L('Same as the file', 'फ़ाइल जैसे')}</option>
                <option value={2}>{L('Stereo', 'स्टीरियो')}</option>
                <option value={1}>{L('Mono (half the size)', 'मोनो (आधा आकार)')}</option>
              </select>
            </label>
          </div>
          <label className="switch">
            <input type="checkbox" checked={keepTags} onChange={(e) => setKeepTags(e.target.checked)} />
            {L('Keep the title, artist and cover', 'शीर्षक, कलाकार और कवर रखें')}
          </label>
          <label className="switch">
            <input type="checkbox" checked={keepOriginal} onChange={(e) => setKeepOriginal(e.target.checked)} />
            {lossy
              ? L(
                  'Do not convert sound that is already in this format',
                  'जो आवाज़ पहले से इसी फ़ॉर्मेट में है, उसे दोबारा न बदलें',
                )
              : L('Copy the sound as it is when it already fits', 'आवाज़ पहले से सही हो तो ज्यों की त्यों रखें')}
          </label>
          <p className="hint">
            {L(
              'Copying is instant and loses nothing. Turn it off to make a file smaller at the quality you chose.',
              'ज्यों का त्यों रखना तुरंत होता है और गुणवत्ता नहीं घटती। चुनी हुई गुणवत्ता पर फ़ाइल छोटी करनी हो तो इसे बंद करें।',
            )}
          </p>

          {working ? (
            <Busy
              label={
                working.of > 1
                  ? L(
                      `Converting ${working.at} of ${working.of}: ${current?.file.name ?? ''}`,
                      `${working.of} में से ${working.at} बदल रहे हैं: ${current?.file.name ?? ''}`,
                    )
                  : L('Converting', 'बदल रहे हैं')
              }
              fraction={working.fraction}
              onCancel={() => stop.current?.abort()}
            />
          ) : (
            <div className="row aconv-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!pending.length}
                onClick={() => void convert()}
              >
                {pending.length > 1
                  ? L(`Convert ${pending.length} files`, `${pending.length} फ़ाइलें बदलें`)
                  : L('Convert', 'बदलें')}
              </button>
              {finished.length > 1 ? (
                <button type="button" className="btn" disabled={zipping} onClick={() => void saveAll()}>
                  <Download size={16} aria-hidden="true" />
                  {zipping ? L('Making the ZIP…', 'ZIP बन रही है…') : L('Download all (ZIP)', 'सब डाउनलोड करें (ZIP)')}
                </button>
              ) : null}
            </div>
          )}
          <p className="visually-hidden" role="status">
            {!working && finished.length
              ? L(`${finished.length} of ${rows.length} ready`, `${rows.length} में से ${finished.length} तैयार`)
              : ''}
          </p>
        </aside>

        {rows.length ? (
          <section className="panel aconv-files" aria-labelledby="aconv-files">
            <div className="panel-title">
              <h2 id="aconv-files">
                {L(`${rows.length} ${rows.length === 1 ? 'file' : 'files'}`, `${rows.length} फ़ाइलें`)}
              </h2>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  stop.current?.abort()
                  takeOut(rows, setRows, [], { expire: () => release(rows) })
                  setMessage(null)
                }}
              >
                {L('Clear all', 'सब हटाएँ')}
              </button>
            </div>
            <ul className="aconv-list">
              {rows.map((row) => {
                const estimate = sizeOf(row)
                const outdated = row.result && row.result.settings !== settingsKey
                return (
                  <li key={row.id}>
                    <div className="aconv-row">
                      <div className="aconv-name">
                        <strong>{row.file.name}</strong>
                        <span className="hint">
                          {[
                            row.facts?.duration ? formatClock(row.facts.duration) : null,
                            row.facts ? showRate(row.facts.sampleRate) : null,
                            row.facts ? showChannels(row.facts.channels, L) : null,
                            formatBytes(row.file.size),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        {row.facts === undefined ? (
                          <span className="hint">{L('Reading…', 'पढ़ रहे हैं…')}</span>
                        ) : row.result ? (
                          <span className="hint aconv-done">
                            {L('Ready: ', 'तैयार: ')}
                            {AUDIO_FORMATS[row.result.name.split('.').pop() as typeof format].label},{' '}
                            {formatBytes(row.result.blob.size)}
                            {row.result.copied
                              ? L('. Copied across, with no loss.', '। ज्यों का त्यों, बिना किसी नुकसान के।')
                              : ''}
                            {outdated ? L(' Made with your earlier settings.', ' यह पिछली सेटिंग से बनी है।') : ''}
                          </span>
                        ) : estimate && !row.problem ? (
                          <span className="hint">
                            {L(`Will be about ${formatBytes(estimate)}`, `लगभग ${formatBytes(estimate)} की बनेगी`)}
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={L(`Remove ${row.file.name}`, `${row.file.name} हटाएँ`)}
                        onClick={() => remove(row)}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    </div>
                    {row.problem ? <ErrorText>{row.problem}</ErrorText> : null}
                    {row.result && row.result.short !== null ? (
                      <p className="banner warn">
                        {L(
                          `Only the first ${formatClock(row.result.short)} of ${formatClock(row.facts?.duration ?? 0)} could be read. The file may be damaged or not fully downloaded.`,
                          `${formatClock(row.facts?.duration ?? 0)} में से सिर्फ़ शुरू के ${formatClock(row.result.short)} पढ़े जा सके। फ़ाइल शायद ख़राब है या पूरी डाउनलोड नहीं हुई।`,
                        )}
                      </p>
                    ) : null}
                    {row.result ? (
                      <div className="aconv-result">
                        <audio
                          controls
                          preload="metadata"
                          src={row.result.url}
                          aria-label={L(`Listen to ${row.result.name}`, `${row.result.name} सुनें`)}
                        />
                        <button
                          type="button"
                          className="btn"
                          onClick={() => void downloadNamed(row.result!.blob, row.result!.name)}
                        >
                          <Download size={16} aria-hidden="true" />
                          {L('Download', 'डाउनलोड')}
                          <span className="visually-hidden"> {row.result.name}</span>
                        </button>
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <SendTo from="audioconvert" files={sendable} />
          </section>
        ) : null}
      </div>
    </ToolLayout>
  )
}
