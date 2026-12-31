import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { SendTo } from '../../components/SendTo'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import { CRON_FIELDS, describeCron, nextRuns, parseCron, PRESETS } from '../../lib/cron'
import { useShareLink } from '../../lib/shareLink'
import { dateLocale } from '../../lib/numberStyle'

export default function CronTool() {
  const [expr, setExpr] = useState('0 9 * * 1-5')
  useShareLink({ expr: [expr, setExpr] })
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    if (payload.text && payload.text.trim().split(/\s+/).length === 5) setExpr(payload.text.trim())
  })

  const parsed = useMemo(() => {
    try {
      return { parts: parseCron(expr), description: describeCron(expr), error: null as string | null }
    } catch (err) {
      return {
        parts: null,
        description: '',
        error: err instanceof Error ? err.message : 'Could not read that expression.',
      }
    }
  }, [expr])

  const runs = useMemo(() => {
    if (parsed.error) return []
    try {
      return nextRuns(expr, 6)
    } catch {
      return []
    }
  }, [expr, parsed.error])

  const setField = (index: number, value: string) => {
    const parts = expr.trim().split(/\s+/)
    while (parts.length < 5) parts.push('*')
    parts[index] = value.trim() || '*'
    setExpr(parts.slice(0, 5).join(' '))
  }

  const fields = expr.trim().split(/\s+/)

  return (
    <ToolLayout title="Cron builder" lede="Write a schedule, read it back in plain English, and check the next runs.">
      <div className="split dev-split">
        <section className="panel">
          <label className="field">
            <span>Expression</span>
            <input
              className="text-input cron-expr"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={parsed.error ? true : undefined}
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
            />
          </label>

          <p className={parsed.error ? 'cron-reading banner warn' : 'cron-reading banner'} aria-live="polite">
            {parsed.error ?? parsed.description}
          </p>

          <div className="cron-grid">
            {CRON_FIELDS.map((field, i) => (
              <label key={field.key} className="field">
                <span>
                  {field.label}{' '}
                  <span className="cron-range">
                    {field.min}–{field.max}
                  </span>
                </span>
                <input
                  className="text-input cron-part"
                  spellCheck={false}
                  autoComplete="off"
                  value={fields[i] ?? '*'}
                  onChange={(e) => setField(i, e.target.value)}
                />
              </label>
            ))}
          </div>

          <p className="field-label">Common schedules</p>
          <div className="chip-row">
            {PRESETS.map((preset) => (
              <button
                key={preset.expr}
                type="button"
                className={expr === preset.expr ? 'chip chip-on' : 'chip'}
                aria-pressed={expr === preset.expr}
                onClick={() => setExpr(preset.expr)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <p className="hint cron-note">
            Five fields: minute, hour, day of month, month, weekday. When both day-of-month and weekday are restricted,
            cron runs when <em>either</em> matches — that is standard behaviour, not a bug.
          </p>
        </section>

        <aside className="panel">
          <h3>Next runs</h3>
          <p className="hint cron-zone">Your local time</p>
          {runs.length ? (
            <ol className="cron-runs">
              {runs.map((run) => (
                <li key={run.toISOString()}>
                  {run.toLocaleString(dateLocale(), {
                    weekday: 'short',
                    year: 'numeric',
                    month: 'short',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">
              {parsed.error ? 'Fix the expression to see runs.' : 'No runs in the next few years.'}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={Boolean(parsed.error)}
            onClick={() => void copy(expr, 'expr')}
          >
            {copied === 'expr' ? 'Copied ✓' : 'Copy expression'}
          </button>
          <SendTo from="cron" text={expr} />
        </aside>
      </div>
    </ToolLayout>
  )
}
