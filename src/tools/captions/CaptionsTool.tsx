import { useEffect, useRef, useState } from 'react'
import { Plus, Redo2, Undo2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ErrorText } from '../../components/ErrorText'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { looksLikeMedia } from '../../lib/audioDecode'
import { formatSrt, formatVtt, readCaptions, type Cue } from '../../lib/captions'
import { useDraft } from '../../lib/drafts'
import { setHandoff } from '../../lib/handoff'
import { useI18n } from '../../lib/i18n'
import { linesToTime } from '../../lib/tapAlong'
import { decodeText, ENCODINGS, readText } from '../../lib/textEncoding'
import { useUndo } from '../../lib/undo'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteMedia } from '../../lib/usePasteMedia'
import { usePlayer } from '../../lib/usePlayer'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemoval } from '../../lib/useRemoval'
import { CueList } from './CueList'
import { MediaPanel, type MediaFile } from './MediaPanel'
import { SavePanel } from './SavePanel'
import { TapPanel } from './TapPanel'
import { CAPTION_ACCEPT, TidyPanel } from './TidyPanel'
import { TimingPanel } from './TimingPanel'
import { newRowId, useCueHistory } from './useCueHistory'
import './captions.css'

const MODES = ['lines', 'tap', 'timing', 'tidy', 'text'] as const

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'captions'

type Draft = { name: string; waiting: string[]; cues: Cue[] }

type Source = { name: string; bytes: Uint8Array | null; encoding: string }

export default function CaptionsTool() {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode(MODES, 'lines')
  const history = useCueHistory()
  const { rows, change, reset, undo, redo } = history
  const player = usePlayer()
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState<Source>({ name: 'captions', bytes: null, encoding: 'utf-8' })
  const [media, setMedia] = useState<MediaFile | null>(null)
  const [mediaFile, setMediaFile] = useState<File | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [waiting, setWaiting] = useState<string[]>([])
  const [pasted, setPasted] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { push } = useUndo()
  const navigate = useNavigate()

  const mediaUrl = media?.url
  useEffect(() => () => void (mediaUrl && URL.revokeObjectURL(mediaUrl)), [mediaUrl])

  useDraft<Draft | null>(
    'captions',
    open ? { name: source.name, waiting, cues: rows.map(({ id: _id, ...cue }) => cue) } : null,
    (draft) => {
      if (draft) start(draft.cues, { name: draft.name, bytes: null, encoding: 'utf-8' }, [], draft.waiting)
      else close()
    },
  )
  useUnsavedWork(open && history.canUndo ? rows : null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      // The Undo message on screen takes the key first; one press must not undo two things.
      if (event.defaultPrevented) return
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const key = event.key.toLowerCase()
      const back = key === 'z' && !event.shiftKey
      if (!back && !(key === 'z' && event.shiftKey) && key !== 'y') return
      // Typing here goes through the same history, so one Undo works everywhere on the page.
      const target = event.target as HTMLElement | null
      if (target?.closest('input, select') || (target?.closest('textarea') && !target.closest('.cap-editor'))) return
      event.preventDefault()
      if (back) undo()
      else redo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, undo, redo])

  const leftOut = (lines: number[]) =>
    lines.length
      ? L(
          `${lines.length === 1 ? 'One subtitle was' : `${lines.length} subtitles were`} left out, because the time could not be read. See ${lines.length === 1 ? 'row' : 'rows'} ${lines.slice(0, 5).join(', ')}${lines.length > 5 ? '…' : ''} of the file.`,
          `${lines.length} सबटाइटल छोड़े गए, क्योंकि उनका समय नहीं पढ़ा जा सका। फ़ाइल की पंक्ति ${lines.slice(0, 5).join(', ')}${lines.length > 5 ? '…' : ''} देखें।`,
        )
      : null

  function start(cues: Cue[], from: Source, bad: number[] = [], lines: string[] = []) {
    reset(cues)
    setSource(from)
    setWaiting(lines)
    setSelected(null)
    setPasted('')
    setProblem(null)
    setNotice(leftOut(bad))
    setOpen(true)
  }

  /** Subtitles when the text has times in it, otherwise plain lines ready to be timed. */
  const openText = (text: string, from: Source): boolean => {
    try {
      const { cues, badLines } = readCaptions(text, from.name)
      start(cues, { ...from, name: baseName(from.name) }, badLines)
      // An address that names another view, such as Timing, is kept.
      if (mode === 'tap') setMode('lines')
      return true
    } catch {
      const lines = linesToTime(text)
      // A subtitle file with nothing readable in it is broken, not a script.
      if (
        !lines.length ||
        /-->|^\s*\[(?:Script Info|Events)\]/m.test(text) ||
        lines.some((line) => line.includes('\0'))
      ) {
        return false
      }
      start([], { ...from, name: baseName(from.name) }, [], lines)
      setMode('tap')
      setNotice(
        L(
          `There are no times in this text, so ${lines.length === 1 ? 'its line is' : `its ${lines.length} lines are`} ready to be timed.`,
          `इस टेक्स्ट में समय नहीं हैं। इसकी ${lines.length} लाइनें अब समय देने के लिए तैयार हैं।`,
        ),
      )
      return true
    }
  }

  const setPlayerFile = (file: File, withWords: boolean) => {
    const ofVideo = file.type.startsWith('video/') || /\.(mp4|mov|mkv|webm|m4v|avi)$/i.test(file.name)
    setMediaFile(file)
    setMedia({ name: file.name, url: URL.createObjectURL(file), kind: ofVideo ? 'video' : 'audio' })
    if (!open && !withWords) {
      const name = baseName(file.name)
      setSource((old) => ({ ...old, name }))
      setOpen(true)
      setNotice(null)
      setMode('tap')
    }
  }

  const take = async (files: File[]) => {
    const movie = files.find(looksLikeMedia)
    const words = files.find((file) => !looksLikeMedia(file))
    const before = open && (rows.length || waiting.length) ? { rows, source, waiting } : null
    setProblem(null)
    if (words) {
      try {
        const bytes = new Uint8Array(await words.arrayBuffer())
        const { text, encoding } = await readText(words)
        if (!openText(text, { name: words.name, bytes, encoding })) {
          setProblem(
            L(
              `No subtitles were found in ${words.name}. It should be an SRT, VTT, ASS, SBV, LRC or text file.`,
              `${words.name} में कोई सबटाइटल नहीं मिला। फ़ाइल SRT, VTT, ASS, SBV, LRC या टेक्स्ट होनी चाहिए।`,
            ),
          )
          return
        }
        if (before) {
          push({
            label: L(
              `${words.name} took the place of ${before.source.name}.`,
              `${before.source.name} की जगह ${words.name} खुली।`,
            ),
            undo: () => start(before.rows, before.source, [], before.waiting),
          })
        }
      } catch {
        setProblem(L(`${words.name} could not be opened.`, `${words.name} नहीं खुल सकी।`))
        return
      }
    }
    if (movie) setPlayerFile(movie, Boolean(words))
  }

  usePasteMedia((files) => void take(files))
  useHandoff((payload) => {
    if (payload.files?.length) void take(payload.files)
    else if (payload.text) openText(payload.text, { name: 'captions', bytes: null, encoding: 'utf-8' })
  })

  const changeEncoding = (encoding: string) => {
    if (!source.bytes) return
    try {
      const { cues, badLines } = readCaptions(decodeText(source.bytes, encoding), source.name)
      change(() => cues)
      setSelected(null)
      setNotice(leftOut(badLines))
      setProblem(null)
      setSource({ ...source, encoding })
    } catch {
      setProblem(
        L(
          'With that encoding no subtitles can be read, so nothing was changed.',
          'उस एन्कोडिंग से कोई सबटाइटल नहीं पढ़ा जा सका, इसलिए कुछ नहीं बदला।',
        ),
      )
    }
  }

  function close() {
    const before = { rows, source, waiting }
    player.pause()
    setOpen(false)
    setMedia(null)
    setMediaFile(null)
    setNotice(null)
    setProblem(null)
    setSelected(null)
    reset([])
    setWaiting([])
    setMode('lines')
    if (!before.rows.length && !before.waiting.length) return
    push({
      label: L(`Closed ${before.source.name}.`, `${before.source.name} बंद किया।`),
      undo: () => {
        start(before.rows, before.source, [], before.waiting)
        if (mediaFile) setPlayerFile(mediaFile, true)
      },
    })
  }

  const addFirst = () => {
    const id = newRowId()
    const at = player.now()
    change((list) => [...list, { start: at, end: at + 2, text: '', id } as Cue].sort((a, b) => a.start - b.start))
    setSelected(id)
  }

  const alerts = (
    <>
      {problem ? <ErrorText>{problem}</ErrorText> : null}
      {notice ? (
        <p className="banner cap-notice" role="status">
          {notice}
        </p>
      ) : null}
    </>
  )

  if (!open) {
    return (
      <ToolLayout
        title="Subtitle editor (SRT & VTT)"
        lede="Write, time and fix subtitles next to your video, or turn them into a transcript."
      >
        <DropZone
          accept={`${CAPTION_ACCEPT},video/*,audio/*,.mkv,.mov,.mp4,.webm,.m4a,.mp3`}
          multiple
          label={L('Drop subtitles, a video, or both.', 'सबटाइटल, वीडियो या दोनों यहाँ डालें।')}
          hint={L(
            'Opens SRT, VTT, ASS, SSA, SBV and LRC. A video on its own starts a new set of subtitles.',
            'SRT, VTT, ASS, SSA, SBV और LRC खुलती हैं। सिर्फ़ वीडियो डालें तो नए सबटाइटल शुरू होंगे।',
          )}
          buttonLabel={L('Choose files', 'फ़ाइलें चुनें')}
          sample="subtitles"
          onFiles={(files) => void take(files)}
        />
        {alerts}
        <section className="panel cap-start">
          <label className="field">
            <span>{L('Or paste subtitles, or the words that are spoken', 'या सबटाइटल चिपकाएँ, या बोले गए शब्द')}</span>
            <textarea
              rows={6}
              value={pasted}
              placeholder={'1\n00:00:01,000 --> 00:00:03,500\nHello there.'}
              onChange={(e) => setPasted(e.target.value)}
            />
          </label>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!pasted.trim()}
              onClick={() => {
                if (!openText(pasted, { name: 'captions', bytes: null, encoding: 'utf-8' })) {
                  setProblem(L('No subtitles were found in that text.', 'उस टेक्स्ट में कोई सबटाइटल नहीं मिला।'))
                }
              }}
            >
              {L('Use this text', 'यह टेक्स्ट लें')}
            </button>
          </div>
        </section>
      </ToolLayout>
    )
  }

  return (
    <ToolLayout
      title="Subtitle editor (SRT & VTT)"
      lede="Write, time and fix subtitles next to your video, or turn them into a transcript."
    >
      {alerts}
      <div className="cap-work">
        <MediaPanel
          media={media}
          cues={rows}
          player={player}
          onFile={(files) => void take(files)}
          onRemove={() =>
            media &&
            takeOut(media, setMedia, null, {
              name: media.name,
              restore: () => mediaFile && setMedia({ ...media, url: URL.createObjectURL(mediaFile) }),
            })
          }
          L={L}
        />

        <div className="cap-main">
          <div className="cap-bar">
            <Segmented
              label={L('View', 'दृश्य')}
              hideLabel
              value={mode}
              onChange={setMode}
              options={[
                { value: 'lines', label: L('Lines', 'लाइनें') },
                { value: 'tap', label: L('Tap along', 'सुनकर टैप') },
                { value: 'timing', label: L('Timing', 'समय') },
                { value: 'tidy', label: L('Clean up', 'साफ़ करें') },
                { value: 'text', label: L('As text', 'टेक्स्ट') },
              ]}
            />
            <div className="row">
              <button
                type="button"
                className="icon-btn"
                disabled={!history.canUndo}
                aria-label={L('Undo', 'पीछे लें')}
                title={L('Undo', 'पीछे लें')}
                onClick={undo}
              >
                <Undo2 size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={!history.canRedo}
                aria-label={L('Redo', 'दोबारा करें')}
                title={L('Redo', 'दोबारा करें')}
                onClick={redo}
              >
                <Redo2 size={17} aria-hidden="true" />
              </button>
              <button type="button" className="btn" onClick={close}>
                {L('Close', 'बंद करें')}
              </button>
            </div>
          </div>

          {mode === 'tap' && media && mediaFile && !rows.length && !waiting.length ? (
            <div className="banner cap-notice cap-auto">
              <p>
                {L(
                  'Rather not type? This device can write the words down for you.',
                  'लिखना नहीं चाहते? यह डिवाइस बोली गई बात खुद लिख सकता है।',
                )}
              </p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setHandoff({ files: [mediaFile], from: 'captions' })
                  navigate('/transcribe', { state: { handoff: Date.now() } })
                }}
              >
                {L('Open in Transcribe', 'आवाज़ से लिखाई में खोलें')}
              </button>
            </div>
          ) : null}
          {mode === 'tap' ? (
            <TapPanel history={history} player={player} waiting={waiting} setWaiting={setWaiting} L={L} />
          ) : null}
          {mode === 'timing' && rows.length ? (
            <TimingPanel history={history} player={player} selected={selected} L={L} />
          ) : null}
          {mode === 'tidy' && rows.length ? <TidyPanel history={history} L={L} /> : null}
          {mode === 'text' ? (
            <TextPanel
              key={rows.length ? 'text' : 'empty'}
              rows={rows}
              onUse={(cues) => {
                change(() => cues)
                setSelected(null)
                setNotice(
                  L(`Read ${cues.length} ${cues.length === 1 ? 'line' : 'lines'}.`, `${cues.length} लाइनें पढ़ी गईं।`),
                )
                setMode('lines')
              }}
              L={L}
            />
          ) : rows.length ? (
            <section className="cap-lines" aria-label={L('Lines', 'लाइनें')}>
              <div className="cap-lines-head">
                <h2>{L(`${rows.length} ${rows.length === 1 ? 'line' : 'lines'}`, `${rows.length} लाइनें`)}</h2>
                {source.bytes ? (
                  <label className="cap-encoding">
                    <span>{L('Letters look wrong?', 'अक्षर गलत दिख रहे हैं?')}</span>
                    <select
                      className="text-input"
                      aria-label={L('Encoding of the file', 'फ़ाइल की एन्कोडिंग')}
                      value={source.encoding}
                      onChange={(e) => changeEncoding(e.target.value)}
                    >
                      {ENCODINGS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {L(item.en, item.hi)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
              <CueList history={history} player={player} selected={selected} onSelect={setSelected} L={L} />
            </section>
          ) : mode !== 'tap' ? (
            <div className="panel cap-empty">
              <p>
                {L(
                  'No lines yet. Add one here, or use Tap along to time many quickly.',
                  'अभी कोई लाइन नहीं। यहाँ एक जोड़ें, या कई लाइनें जल्दी बनाने के लिए सुनकर टैप करें।',
                )}
              </p>
            </div>
          ) : null}
          {mode === 'lines' ? (
            <button type="button" className="btn cap-add" onClick={addFirst}>
              <Plus size={16} aria-hidden="true" />
              {L('Add a line at the player’s time', 'प्लेयर के समय पर लाइन जोड़ें')}
            </button>
          ) : null}
        </div>

        <div className="cap-side">
          <SavePanel from="captions" cues={rows} title={source.name} L={L} />
        </div>
      </div>
    </ToolLayout>
  )
}

/** All lines as one SRT or VTT text, for bulk edits such as find and replace in another editor. */
function TextPanel({
  rows,
  onUse,
  L,
}: {
  rows: Cue[]
  onUse: (cues: Cue[]) => void
  L: (en: string, hi: string) => string
}) {
  // Placement and colours survive only as WebVTT.
  const [text, setText] = useState(() =>
    rows.length ? (rows.some((row) => row.settings) ? formatVtt(rows) : formatSrt(rows)) : '',
  )
  const [problem, setProblem] = useState<string | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  return (
    <section className="panel cap-panel">
      <label className="field">
        <span>{L('All lines as text', 'सारी लाइनें टेक्स्ट में')}</span>
        <textarea
          ref={area}
          className="code-area cap-raw"
          rows={16}
          spellCheck={false}
          value={text}
          placeholder={'1\n00:00:01,000 --> 00:00:03,500\nHello there.'}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {problem ? <ErrorText>{problem}</ErrorText> : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={!text.trim()}
        onClick={() => {
          try {
            const { cues, badLines } = readCaptions(text)
            if (badLines.length) {
              setProblem(
                L(
                  `The time on row ${badLines[0]} cannot be read. Fix it and try again.`,
                  `पंक्ति ${badLines[0]} का समय नहीं पढ़ा जा सका। उसे ठीक करके फिर कोशिश करें।`,
                ),
              )
              return
            }
            onUse(cues)
          } catch {
            setProblem(L('No subtitles were found in that text.', 'उस टेक्स्ट में कोई सबटाइटल नहीं मिला।'))
          }
        }}
      >
        {L('Use these changes', 'ये बदलाव लें')}
      </button>
    </section>
  )
}
