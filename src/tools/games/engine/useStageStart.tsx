import { useEffect, useState, type ReactNode } from 'react'
import { Segmented } from '../../../components/Segmented'
import { useI18n } from '../../../lib/i18n'
import type { Phase } from './GameShell'
import { useSetting } from './store'

export type StageStart = {
  /** The stage the next run begins on, counted from 0. */
  from: number
  /** Call as a run begins; it decides whether the run may set a best. */
  begin: () => void
  /** For GameShell's `practice`: set when this run skipped stages. */
  practice: string | undefined
  /** For GameShell's `toolbar`: nothing until a second stage has been reached. */
  picker: ReactNode
}

/**
 * Remembers the furthest stage reached in a game and lets the next run begin
 * on any stage up to it. A run that skips stages never sets a best.
 */
export function useStageStart(
  id: string,
  phase: Phase,
  /** The stage being played, counted from 0. */
  stage: number,
  count: number,
  /** Shows the picked stage behind the start screen. */
  show: (stage: number) => void,
): StageStart {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [kept, setKept] = useSetting<number>(id, 'farthest', 0)
  const farthest = Number.isInteger(kept) ? Math.min(count - 1, Math.max(0, kept)) : 0
  const [from, setFrom] = useState(0)
  const [began, setBegan] = useState(0)

  useEffect(() => {
    if (phase === 'playing' && stage > farthest) setKept(stage)
  }, [phase, stage, farthest, setKept])

  const running = phase === 'playing' || phase === 'paused'
  return {
    from,
    begin: () => setBegan(from),
    practice: began
      ? L(
          `Started on stage ${began + 1}, so it does not count as a best.`,
          `स्टेज ${began + 1} से शुरू किया, इसलिए यह रिकॉर्ड में नहीं गिना जाता।`,
        )
      : undefined,
    picker: farthest ? (
      <fieldset className="stage-start" disabled={running}>
        <Segmented
          label={L('Start on stage', 'किस स्टेज से शुरू करें')}
          value={String(from)}
          onChange={(value) => {
            if (running) return
            setFrom(Number(value))
            if (phase === 'ready') show(Number(value))
          }}
          options={Array.from({ length: farthest + 1 }, (_, index) => ({
            value: String(index),
            label: String(index + 1),
          }))}
        />
        {from ? (
          <p className="hint">
            {L('Practice: a run from here does not set a best.', 'अभ्यास: यहाँ से खेलने पर रिकॉर्ड नहीं बनता।')}
          </p>
        ) : null}
      </fieldset>
    ) : null,
  }
}
