import { useEffect, useState } from 'react'
import type { Words } from './DeviceControls'

/** Resting distance above which a stick counts as drifting. */
const DRIFT_LIMIT = 0.15

export function StickCheck({ L }: { L: Words }) {
  const [stick, setStick] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    let frame = 0
    const tick = () => {
      const pad = [...(navigator.getGamepads?.() ?? [])].find((item) => item)
      const next = pad ? { x: pad.axes[0] ?? 0, y: pad.axes[1] ?? 0 } : null
      setStick((now) => (now?.x === next?.x && now?.y === next?.y ? now : next))
      frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [])

  const drift = stick ? Math.hypot(stick.x, stick.y) : 0
  const drifting = drift > DRIFT_LIMIT

  return (
    <section className="panel sensors-stick">
      <svg
        className="sensors-pad"
        viewBox="-110 -110 220 220"
        role="img"
        aria-label={L('Stick position', 'स्टिक की जगह')}
      >
        <circle r="100" className="sensors-pad-edge" />
        <circle r={DRIFT_LIMIT * 100} className="sensors-pad-zone" />
        <line x1="-100" x2="100" y1="0" y2="0" className="sensors-pad-axis" />
        <line y1="-100" y2="100" x1="0" x2="0" className="sensors-pad-axis" />
        {stick ? (
          <circle
            cx={Math.max(-1, Math.min(1, stick.x)) * 100}
            cy={Math.max(-1, Math.min(1, stick.y)) * 100}
            r="7"
            className="sensors-pad-dot"
            data-drift={drifting}
          />
        ) : null}
      </svg>
      <div>
        {stick ? (
          <>
            <p className={drifting ? 'status-bad' : 'status-ok'} role="status">
              {drifting
                ? L('Looks like drift.', 'स्टिक खिसक रही लगती है।')
                : L('Resting near the centre.', 'बीच के पास टिकी है।')}
            </p>
            <dl className="sensors-readout">
              <div>
                <dt>x</dt>
                <dd>{stick.x.toFixed(3)}</dd>
              </div>
              <div>
                <dt>y</dt>
                <dd>{stick.y.toFixed(3)}</dd>
              </div>
              <div>
                <dt>{L('Distance', 'दूरी')}</dt>
                <dd>{drift.toFixed(3)}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="lede" role="status">
            {L('Connect a controller and press any button on it.', 'कंट्रोलर जोड़ें और उसका कोई बटन दबाएँ।')}
          </p>
        )}
        <p className="hint">
          {L(
            `Leave the left stick alone. At rest it should sit inside the inner ring. A distance that stays above about ${DRIFT_LIMIT} is drift.`,
            `बाईं स्टिक को न छुएँ। छोड़ने पर वह अंदर वाले घेरे में रहनी चाहिए। करीब ${DRIFT_LIMIT} से ज़्यादा टिकी दूरी का मतलब है स्टिक खिसक रही है।`,
          )}
        </p>
      </div>
    </section>
  )
}
