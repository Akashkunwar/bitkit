import { useEffect, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { bubbleFrames, parseNumbers } from '../../lib/sortSteps'
import { useShareLink } from '../../lib/shareLink'

export default function SortTool() {
  const [text, setText] = useState('8 3 5 1 9 2 7 4')
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  useShareLink({ text: [text, setText] })

  const parsed = useMemo(() => {
    try {
      return { frames: bubbleFrames(parseNumbers(text)), error: null as string | null }
    } catch (err) {
      return { frames: [], error: err instanceof Error ? err.message : 'Enter numbers.' }
    }
  }, [text])

  useEffect(() => {
    setFrame(0)
    setPlaying(false)
  }, [text])

  useEffect(() => {
    if (!playing || !parsed.frames.length) return
    if (frame >= parsed.frames.length - 1) {
      setPlaying(false)
      return
    }
    const id = window.setInterval(() => setFrame((current) => current + 1), 180)
    return () => window.clearInterval(id)
  }, [playing, parsed.frames.length, frame])

  const current = parsed.frames[Math.min(frame, Math.max(0, parsed.frames.length - 1))]
  const max = current ? Math.max(...current.values.map((n) => Math.abs(n)), 1) : 1

  return (
    <ToolLayout title="Sorting visualizer" lede="Bubble sort, one comparison at a time, with every swap shown.">
      <section className="panel">
        <label className="field">
          <span>Numbers</span>
          <input
            className="text-input sort-input"
            value={text}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {parsed.error ? <ErrorText>{parsed.error}</ErrorText> : null}
        <div className="sort-stage" aria-hidden={!current}>
          {current?.values.map((value, index) => (
            <div key={`${index}-${value}`} className="sort-col">
              <div
                className="sort-bar"
                data-active={index === current.i || index === current.j}
                style={{ height: `${Math.max(2, (Math.abs(value) / max) * 100)}%` }}
              />
              <span className="sort-num">{value}</span>
            </div>
          ))}
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!parsed.frames.length}
            onClick={() => {
              if (!playing && frame >= parsed.frames.length - 1) setFrame(0)
              setPlaying((on) => !on)
            }}
          >
            {playing ? 'Pause' : frame > 0 && frame >= parsed.frames.length - 1 ? 'Replay' : 'Play'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!parsed.frames.length || frame >= parsed.frames.length - 1}
            onClick={() => {
              setPlaying(false)
              setFrame((n) => n + 1)
            }}
          >
            Step
          </button>
          <button
            type="button"
            className="btn"
            disabled={frame === 0}
            onClick={() => {
              setPlaying(false)
              setFrame(0)
            }}
          >
            Reset
          </button>
          <span className="hint sort-count">
            {parsed.frames.length ? `Step ${frame + 1} of ${parsed.frames.length}` : ''}
          </span>
        </div>
        <p className="hint">Separate numbers with spaces or commas. The highlighted pair is the one being compared.</p>
      </section>
    </ToolLayout>
  )
}
