import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  buttonActive,
  buttonFill,
  notePadActivity,
  padLabel,
  padMemoryKey,
  padSignature,
  readingFromPad,
  STANDARD_PAD,
  stickPercent,
  type PadMemory,
  type PadReading,
} from '../../lib/diagnose'
import type { Words } from './words'

/** Hindi names for the buttons whose English name is a description. Letters printed on the pad stay. */
const PAD_HI: Record<number, string> = {
  4: 'बायाँ बंपर',
  5: 'दायाँ बंपर',
  6: 'बायाँ ट्रिगर',
  7: 'दायाँ ट्रिगर',
  10: 'बाईं स्टिक',
  11: 'दाईं स्टिक',
  12: 'डी-पैड ऊपर',
  13: 'डी-पैड नीचे',
  14: 'डी-पैड बाएँ',
  15: 'डी-पैड दाएँ',
}

function livePads(): PadReading[] {
  const pads = navigator.getGamepads?.() ?? []
  return [...pads].flatMap((pad) => (pad ? [readingFromPad(pad)] : []))
}

function PadKey({ label, held, seen }: { label: string; held: boolean; seen: boolean }) {
  return (
    <span className="diag-padkey" data-held={held ? '' : undefined} data-seen={!held && seen ? '' : undefined}>
      {label}
    </span>
  )
}

function Stick({
  x,
  y,
  clicked,
  seen,
  label,
}: {
  x: number
  y: number
  clicked: boolean
  seen: boolean
  label: string
}) {
  return (
    <div className="diag-stick-wrap">
      <div
        className="diag-stick-well"
        data-held={clicked ? '' : undefined}
        data-seen={seen ? '' : undefined}
        aria-hidden="true"
      >
        <span className="diag-stick-knob" style={{ left: `${stickPercent(x)}%`, top: `${stickPercent(y)}%` }} />
      </div>
      <span className="diag-kicker">{label}</span>
    </div>
  )
}

function Meter({ label, value, held, seen }: { label: string; value: number; held: boolean; seen: boolean }) {
  return (
    <div className="diag-meter" data-held={held ? '' : undefined} data-seen={!held && seen ? '' : undefined}>
      <span>{label}</span>
      <div className="diag-axis-track" aria-hidden="true">
        <span className="diag-axis-fill" style={{ left: 0, width: `${Math.round(value * 100)}%` }} />
      </div>
    </div>
  )
}

function Cluster({ children }: { children: ReactNode }) {
  return <div className="diag-cluster">{children}</div>
}

export function PadCheck({ L }: { L: Words }) {
  const [pads, setPads] = useState<PadReading[]>([])
  const [memory, setMemory] = useState<PadMemory>({})
  const [rumbleNote, setRumbleNote] = useState<string | null>(null)
  const signature = useRef('')

  useEffect(() => {
    let frame = 0
    const tick = () => {
      const readings = livePads()
      const next = padSignature(readings)
      if (next !== signature.current) {
        signature.current = next
        setPads(readings)
      }
      setMemory((current) => notePadActivity(current, readings))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  const rumble = (index: number) => {
    const pad = navigator.getGamepads?.()[index]
    const actuator = pad?.vibrationActuator
    if (!actuator) {
      setRumbleNote(L('This controller offers no rumble to web pages.', 'यह कंट्रोलर वेब पेज को कंपन नहीं देता।'))
      return
    }
    void actuator
      .playEffect('dual-rumble', { duration: 280, startDelay: 0, strongMagnitude: 0.7, weakMagnitude: 0.45 })
      .then((result) => {
        setRumbleNote(
          result === 'complete'
            ? L('Rumble played.', 'कंपन चला।')
            : L('The controller did not play it.', 'कंट्रोलर ने कंपन नहीं चलाया।'),
        )
      })
      .catch(() => setRumbleNote(L('The controller did not play it.', 'कंट्रोलर ने कंपन नहीं चलाया।')))
  }

  return (
    <section className="panel" aria-labelledby="diag-pad-title">
      <div className="diag-head">
        <h2 id="diag-pad-title">{L('Controller', 'कंट्रोलर')}</h2>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setMemory({})
            setRumbleNote(null)
          }}
        >
          {L('Reset', 'रीसेट करें')}
        </button>
      </div>
      <p className="hint">
        {L(
          'Press a button on the controller to make it appear. One with its own layout still lists every button and axis below. Sticks count as moved once they leave the centre.',
          'कंट्रोलर दिखाने के लिए उसका कोई बटन दबाएँ। अलग बनावट वाले कंट्रोलर के भी सभी बटन और एक्सिस नीचे दिखते हैं। बीच से हटते ही स्टिक चली मानी जाती है।',
        )}
      </p>
      {pads.length === 0 ? <p className="diag-readout">{L('No controller yet.', 'अभी कोई कंट्रोलर नहीं।')}</p> : null}
      {rumbleNote ? (
        <p className="hint" role="status">
          {rumbleNote}
        </p>
      ) : null}
      {pads.map((pad) => {
        const remembered = memory[padMemoryKey(pad)] ?? { buttons: [], axes: [] }
        const standard = pad.mapping === 'standard'
        const pressed = (index: number) => buttonActive(pad.buttons[index])
        const seen = (index: number) => remembered.buttons.includes(index)
        const axis = (index: number) => pad.axes[index] ?? 0
        return (
          <article key={`${pad.index}-${pad.id}`} className="diag-pad">
            <h3>{pad.id || L(`Controller ${pad.index + 1}`, `कंट्रोलर ${pad.index + 1}`)}</h3>
            <p className="diag-pad-id">
              {standard
                ? L('Standard layout.', 'सामान्य बनावट।')
                : L(
                    'This pad uses its own layout, so the names below may not match the printed buttons.',
                    'इस पैड की अपनी बनावट है, इसलिए नीचे के नाम बटन पर छपे नामों से अलग हो सकते हैं।',
                  )}{' '}
              {L(
                `Buttons that responded: ${remembered.buttons.length} of ${pad.buttons.length}. Axes: ${remembered.axes.length} of ${pad.axes.length}.`,
                `चले हुए बटन: ${pad.buttons.length} में से ${remembered.buttons.length}। एक्सिस: ${pad.axes.length} में से ${remembered.axes.length}।`,
              )}
            </p>
            {standard ? (
              <div className="diag-schematic">
                <Stick
                  x={axis(0)}
                  y={axis(1)}
                  clicked={pressed(10)}
                  seen={seen(10)}
                  label={L('Left stick', 'बाईं स्टिक')}
                />
                <div className="diag-pad-mid">
                  <Cluster>
                    <span className="diag-hole" />
                    <PadKey label={L('Up', 'ऊपर')} held={pressed(12)} seen={seen(12)} />
                    <span className="diag-hole" />
                    <PadKey label={L('Left', 'बाएँ')} held={pressed(14)} seen={seen(14)} />
                    <span className="diag-hole" />
                    <PadKey label={L('Right', 'दाएँ')} held={pressed(15)} seen={seen(15)} />
                    <span className="diag-hole" />
                    <PadKey label={L('Down', 'नीचे')} held={pressed(13)} seen={seen(13)} />
                    <span className="diag-hole" />
                  </Cluster>
                  <div className="diag-menus">
                    <PadKey label="Back" held={pressed(8)} seen={seen(8)} />
                    <PadKey label="Guide" held={pressed(16)} seen={seen(16)} />
                    <PadKey label="Start" held={pressed(9)} seen={seen(9)} />
                  </div>
                  <Cluster>
                    <span className="diag-hole" />
                    <PadKey label="Y" held={pressed(3)} seen={seen(3)} />
                    <span className="diag-hole" />
                    <PadKey label="X" held={pressed(2)} seen={seen(2)} />
                    <span className="diag-hole" />
                    <PadKey label="B" held={pressed(1)} seen={seen(1)} />
                    <span className="diag-hole" />
                    <PadKey label="A" held={pressed(0)} seen={seen(0)} />
                    <span className="diag-hole" />
                  </Cluster>
                </div>
                <Stick
                  x={axis(2)}
                  y={axis(3)}
                  clicked={pressed(11)}
                  seen={seen(11)}
                  label={L('Right stick', 'दाईं स्टिक')}
                />
              </div>
            ) : null}
            {standard ? (
              <div className="diag-meters">
                {([4, 5, 6, 7] as const).map((index) => (
                  <Meter
                    key={index}
                    label={STANDARD_PAD.find((button) => button.index === index)?.short ?? padLabel(index)}
                    value={buttonFill(pad.buttons[index])}
                    held={pressed(index)}
                    seen={seen(index)}
                  />
                ))}
              </div>
            ) : null}
            <div className="diag-axes">
              {pad.axes.map((value, index) => {
                const fromCentre = stickPercent(value) - 50
                return (
                  <div className="diag-axis" key={index} data-seen={remembered.axes.includes(index) ? '' : undefined}>
                    <span>{L(`Axis ${index}`, `एक्सिस ${index}`)}</span>
                    <div className="diag-axis-track" aria-hidden="true">
                      <span className="diag-axis-zero" />
                      <span
                        className="diag-axis-fill"
                        style={
                          fromCentre >= 0
                            ? { left: '50%', width: `${fromCentre}%` }
                            : { left: `${50 + fromCentre}%`, width: `${-fromCentre}%` }
                        }
                      />
                    </div>
                    <span>{value.toFixed(2)}</span>
                  </div>
                )
              })}
            </div>
            <div className="diag-chips" role="group" aria-label={L('All buttons', 'सभी बटन')}>
              {pad.buttons.map((button, index) => (
                <span
                  key={index}
                  className="diag-chip"
                  data-held={buttonActive(button) ? '' : undefined}
                  data-seen={!buttonActive(button) && seen(index) ? '' : undefined}
                >
                  {L(padLabel(index), PAD_HI[index] ?? padLabel(index).replace('Button', 'बटन'))}
                  {button.value > 0 && button.value < 1 ? ` ${Math.round(button.value * 100)}%` : ''}
                </span>
              ))}
            </div>
            <div className="row">
              <button type="button" className="btn" onClick={() => rumble(pad.index)}>
                {L('Test rumble', 'कंपन जाँचें')}
              </button>
            </div>
          </article>
        )
      })}
    </section>
  )
}
