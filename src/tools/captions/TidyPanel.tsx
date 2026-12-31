import { useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { DropZone } from '../../components/DropZone'
import { cleanCues, fitCues, fixOverlaps, mergeCues, readCaptions, type Cue } from '../../lib/captions'
import { readText } from '../../lib/textEncoding'
import type { Translate } from '../audio/messages'
import type { CueHistory } from './useCueHistory'
import { useResult } from './useResult'

type Props = { history: CueHistory; L: Translate }

export const CAPTION_ACCEPT = '.srt,.vtt,.ass,.ssa,.sbv,.lrc,.txt,text/plain,text/vtt'

export function TidyPanel({ history, L }: Props) {
  const { rows, change } = history
  const [clean, setClean] = useState({ tags: true, sounds: true, speakers: false })
  const [width, setWidth] = useState(42)
  const [problem, setProblem] = useState<string | null>(null)
  const { say, result } = useResult()

  /** Says how many lines an edit touched, so a clean-up that found nothing is not mistaken for one that worked. */
  const run = (part: string, next: Cue[]) => {
    const before = new Set(rows.map((row) => `${row.start}|${row.end}|${row.text}`))
    const kept = next.filter((cue) => before.has(`${cue.start}|${cue.end}|${cue.text}`)).length
    const count = Math.max(rows.length, next.length) - kept
    if (count) change(() => next)
    say(part, count ? changed(count) : L('Nothing needed changing.', 'कुछ बदलने की ज़रूरत नहीं थी।'))
  }
  const changed = (count: number) =>
    L(count === 1 ? '1 line changed.' : `${count} lines changed.`, `${count} लाइनें बदलीं।`)

  return (
    <section className="panel cap-panel" aria-label={L('Clean up', 'साफ़ करें')}>
      <div className="panel-section">
        <h2>{L('Take out', 'हटाएँ')}</h2>
        <div className="cap-checks">
          <label className="switch">
            <input
              type="checkbox"
              checked={clean.tags}
              onChange={(e) => setClean({ ...clean, tags: e.target.checked })}
            />
            {L('Formatting, like <i> or {\\an8}', 'फ़ॉर्मेटिंग, जैसे <i> या {\\an8}')}
          </label>
          <label className="switch">
            <input
              type="checkbox"
              checked={clean.sounds}
              onChange={(e) => setClean({ ...clean, sounds: e.target.checked })}
            />
            {L('Sound notes, like [door slams]', 'आवाज़ के नोट, जैसे [दरवाज़ा बंद]')}
          </label>
          <label className="switch">
            <input
              type="checkbox"
              checked={clean.speakers}
              onChange={(e) => setClean({ ...clean, speakers: e.target.checked })}
            />
            {L('Speaker names, like ASHA:', 'बोलने वाले का नाम, जैसे ASHA:')}
          </label>
        </div>
        <button
          type="button"
          className="btn"
          disabled={!clean.tags && !clean.sounds && !clean.speakers}
          onClick={() => run('clean', cleanCues(rows, clean))}
        >
          {L('Clean up', 'साफ़ करें')}
        </button>
        {result('clean')}
      </div>
      <div className="panel-section">
        <h2>{L('Fit the screen', 'स्क्रीन में बैठाएँ')}</h2>
        <div className="cap-shift">
          <label className="field">
            <span>{L('Most letters in a row', 'एक पंक्ति में ज़्यादा से ज़्यादा अक्षर')}</span>
            <input
              type="number"
              min={10}
              max={120}
              value={width || ''}
              onChange={(e) => setWidth(Math.round(Number(e.target.value)))}
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={!(width >= 10 && width <= 120)}
            onClick={() => run('fit', fitCues(rows, width))}
          >
            {L('Break long lines', 'लंबी लाइनें तोड़ें')}
          </button>
          <button type="button" className="btn" onClick={() => run('fit', fixOverlaps(rows))}>
            {L('Fix overlaps', 'चढ़ती लाइनें ठीक करें')}
          </button>
        </div>
        {result('fit')}
      </div>
      <div className="panel-section">
        <h2>{L('Merge another file', 'दूसरी फ़ाइल मिलाएँ')}</h2>
        <DropZone
          compact
          sample={false}
          accept={CAPTION_ACCEPT}
          label={L('Its lines are put in by time.', 'उसकी लाइनें समय के हिसाब से जुड़ेंगी।')}
          buttonLabel={L('Choose file', 'फ़ाइल चुनें')}
          onFiles={(files) =>
            void (async () => {
              setProblem(null)
              try {
                const { text } = await readText(files[0])
                const { cues } = readCaptions(text, files[0].name)
                change((list) => mergeCues(list, cues))
                say(
                  'merge',
                  L(`Added ${cues.length} ${cues.length === 1 ? 'line' : 'lines'}.`, `${cues.length} लाइनें जुड़ीं।`),
                )
              } catch {
                setProblem(L('No subtitles were found in that file.', 'उस फ़ाइल में कोई सबटाइटल नहीं मिला।'))
              }
            })()
          }
        />
        {problem ? <ErrorText>{problem}</ErrorText> : null}
        {result('merge')}
      </div>
    </section>
  )
}
