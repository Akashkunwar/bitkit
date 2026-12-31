import { useEffect, useRef, useState } from 'react'
import { EMPTY_TALLY, levelPercent, micVerdict, tallyLevel, type MicVerdict } from '../../lib/deviceTest'
import { measure } from '../../lib/noise'
import { DeviceControls, type Words } from './DeviceControls'
import { useDevice } from './useDevice'

export function MicCheck({ L }: { L: Words }) {
  const test = useDevice('microphone')
  const { track, status } = test
  const barRef = useRef<HTMLDivElement>(null)
  const peakRef = useRef<HTMLSpanElement>(null)
  const meterRef = useRef<HTMLDivElement>(null)
  const outRef = useRef<GainNode | null>(null)
  const [verdict, setVerdict] = useState<MicVerdict>('waiting')
  const [hear, setHear] = useState(false)
  const hearRef = useRef(hear)

  useEffect(() => {
    if (!track) return
    const ctx = new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
    const source = ctx.createMediaStreamSource(new MediaStream([track]))
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    source.connect(analyser)
    const out = ctx.createGain()
    out.gain.value = hearRef.current ? 1 : 0
    source.connect(out)
    out.connect(ctx.destination)
    outRef.current = out

    const samples = new Float32Array(analyser.fftSize)
    let tally = EMPTY_TALLY
    let held = 0
    let last = performance.now()
    let frame = 0
    const bar = barRef.current
    const marker = peakRef.current
    const meter = meterRef.current
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      // Nothing flows until the browser lets the sound start, and that is not the microphone's fault.
      if (ctx.state !== 'running') {
        last = now
        return
      }
      analyser.getFloatTimeDomainData(samples)
      const level = measure(samples)
      const percent = levelPercent(level.peakDb)
      held = Math.max(percent, held - (now - last) * 0.03)
      // Written straight to the page: sixty renders a second would be wasted on one bar.
      if (bar) bar.style.transform = `scaleX(${percent / 100})`
      if (marker) marker.style.left = `${held}%`
      meter?.setAttribute('aria-valuenow', String(Math.round(percent)))
      tally = tallyLevel(tally, level.peakDb, level.peak === 0, Math.min(250, now - last))
      last = now
      setVerdict(micVerdict(tally))
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      outRef.current = null
      void ctx.close()
      if (bar) bar.style.transform = 'scaleX(0)'
      if (marker) marker.style.left = '0%'
      meter?.setAttribute('aria-valuenow', '0')
      setVerdict('waiting')
    }
  }, [track])

  const toggleHear = (on: boolean) => {
    setHear(on)
    hearRef.current = on
    if (outRef.current) outRef.current.gain.value = on ? 1 : 0
  }

  const VERDICTS: Record<MicVerdict, string> = {
    waiting: L('Say something and watch the bar move.', 'कुछ बोलें और पट्टी को हिलते देखें।'),
    heard: L('It works. Sound is coming through.', 'यह काम कर रहा है। आवाज़ आ रही है।'),
    loud: L(
      'That was too loud and will sound harsh. Move back, or lower the input level.',
      'यह बहुत तेज़ था और आवाज़ फटेगी। थोड़ा दूर हों या इनपुट स्तर कम करें।',
    ),
    dead: L(
      'The microphone is on but sends only silence. Look for a mute switch or key, and check the input level in your sound settings.',
      'माइक्रोफ़ोन चालू है पर सिर्फ़ सन्नाटा भेज रहा है। म्यूट बटन देखें और साउंड सेटिंग में इनपुट स्तर जाँचें।',
    ),
    quiet: L(
      'Only very faint sound so far. Speak closer, raise the input level, or pick another microphone.',
      'अब तक बहुत धीमी आवाज़ आई है। पास से बोलें, इनपुट स्तर बढ़ाएँ, या दूसरा माइक्रोफ़ोन चुनें।',
    ),
  }

  const settings = track?.getSettings()

  return (
    <section className="panel" aria-label={L('Microphone test', 'माइक्रोफ़ोन जाँच')}>
      <DeviceControls device="microphone" test={test} L={L} />
      <div
        ref={meterRef}
        className="sensors-level"
        role="meter"
        aria-label={L('Microphone level', 'माइक्रोफ़ोन का स्तर')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        data-live={track ? '' : undefined}
      >
        <div className="sensors-level-bar" ref={barRef} />
        <span className="sensors-level-peak" ref={peakRef} />
      </div>
      <div className="sensors-level-scale" aria-hidden="true">
        <span>{L('Quiet', 'धीमा')}</span>
        <span>{L('Good', 'ठीक')}</span>
        <span>{L('Too loud', 'बहुत तेज़')}</span>
      </div>
      <p className="sensors-verdict" data-verdict={track ? verdict : undefined} role="status">
        {track
          ? VERDICTS[verdict]
          : status === 'starting'
            ? L(
                'Choose Allow when the browser asks for the microphone.',
                'ब्राउज़र पूछे तो माइक्रोफ़ोन के लिए Allow चुनें।',
              )
            : L(
                'The microphone is off. Start it to see the level here.',
                'माइक्रोफ़ोन बंद है। स्तर देखने के लिए शुरू करें।',
              )}
      </p>
      {track ? (
        <dl className="sensors-readout sensors-details">
          <div>
            <dt>{L('Name', 'नाम')}</dt>
            <dd className="sensors-name">{track.label || L('Not given', 'नहीं बताया')}</dd>
          </div>
          {settings?.sampleRate ? (
            <div>
              <dt>{L('Sample rate', 'सैंपल रेट')}</dt>
              <dd>{(settings.sampleRate / 1000).toFixed(1).replace(/\.0$/, '')} kHz</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <label className="switch sensors-hear">
        <input type="checkbox" checked={hear} onChange={(event) => toggleHear(event.target.checked)} />
        {L('Play my voice back to me', 'मेरी आवाज़ मुझे सुनाएँ')}
      </label>
      <p className="hint">
        {L(
          'Use headphones for this. Speakers near the microphone will howl. Only the microphone is asked for, and nothing is recorded.',
          'इसके लिए हेडफ़ोन लगाएँ। माइक के पास स्पीकर होने पर तेज़ सीटी बजेगी। सिर्फ़ माइक्रोफ़ोन की अनुमति माँगी जाती है और कुछ रिकॉर्ड नहीं होता।',
        )}
      </p>
    </section>
  )
}
