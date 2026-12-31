import { useMemo, useState } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { captionFile, captionText, isPdf, type CaptionExport } from '../../lib/captionExport'
import type { Cue } from '../../lib/captions'
import { downloadNamed } from '../../lib/download'
import { useCopied } from '../../lib/useCopied'
import type { Translate } from '../audio/messages'

type Props = {
  from: string
  cues: Cue[]
  /** File name without its ending; also the heading of a PDF. */
  title: string
  L: Translate
}

/** Saves timed lines as subtitles, lyrics or a transcript. Shared by Captions and Transcribe. */
export function SavePanel({ from, cues, title, L }: Props) {
  const [kind, setKind] = useState<CaptionExport>('srt')
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { copied, copy } = useCopied()
  const filled = useMemo(() => cues.filter((cue) => cue.text.trim()), [cues])
  const sent = useMemo(() => (filled.length ? captionText(isPdf(kind) ? 'txt' : kind, filled) : ''), [filled, kind])

  const save = async () => {
    setProblem(null)
    setBusy(L('Making the file', 'फ़ाइल बन रही है'))
    try {
      const file = await captionFile(kind, filled, title, (page, total) =>
        setBusy(L(`Drawing page ${page} of ${total}`, `पन्ना ${page} / ${total} बन रहा है`)),
      )
      setBusy(null)
      await downloadNamed(file, file.name)
    } catch (error) {
      setProblem(
        L('The file could not be made.', 'फ़ाइल नहीं बन सकी।') + (error instanceof Error ? ` ${error.message}` : ''),
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="panel cap-save" aria-label={L('Save', 'सेव करें')}>
      <label className="field">
        <span>{L('Save as', 'किस रूप में सेव करें')}</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as CaptionExport)}>
          <optgroup label={L('Subtitles', 'सबटाइटल')}>
            <option value="srt">{L('SRT (works almost everywhere)', 'SRT (लगभग हर जगह चलता है)')}</option>
            <option value="vtt">{L('VTT (for websites)', 'VTT (वेबसाइट के लिए)')}</option>
            <option value="sbv">SBV (YouTube)</option>
            <option value="lrc">{L('LRC (song lyrics)', 'LRC (गाने के बोल)')}</option>
          </optgroup>
          <optgroup label={L('Transcript', 'लिखा हुआ रूप')}>
            <option value="txt">{L('Plain text', 'सादा टेक्स्ट')}</option>
            <option value="txt-times">{L('Plain text with times', 'समय के साथ सादा टेक्स्ट')}</option>
            <option value="pdf">PDF</option>
            <option value="pdf-times">{L('PDF with times', 'समय के साथ PDF')}</option>
          </optgroup>
        </select>
      </label>
      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!filled.length || busy !== null}
          onClick={() => void save()}
        >
          <Download size={16} aria-hidden="true" />
          {L('Download', 'डाउनलोड करें')}
        </button>
        <button type="button" className="btn" disabled={!filled.length} onClick={() => void copy(sent)}>
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          {copied ? L('Copied', 'कॉपी हो गया') : L('Copy text', 'टेक्स्ट कॉपी करें')}
        </button>
      </div>
      {busy ? (
        <p className="hint" role="status">
          {busy}…
        </p>
      ) : null}
      {problem ? <ErrorText>{problem}</ErrorText> : null}
      {cues.length > filled.length ? (
        <p className="hint">
          {L(
            `${cues.length - filled.length} empty ${cues.length - filled.length === 1 ? 'line is' : 'lines are'} left out of the file.`,
            `${cues.length - filled.length} खाली लाइनें फ़ाइल में नहीं जाएँगी।`,
          )}
        </p>
      ) : null}
      <SendTo from={from} text={sent} />
    </section>
  )
}
