import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { formatDisplay, refreshHertz, SCREEN_COLOURS, type DisplayInfo } from '../../lib/diagnose'
import { EVEN_LEVELS, levelColour, MOTION_SPEEDS } from '../../lib/screenTest'
import { canFillDisplay, fillDisplay, leaveFullDisplay, useCalmMotion, useFullDisplay } from './display'
import { Overlay } from './Overlay'
import { GammaPattern, MotionPattern, ShadesPattern, TextPattern } from './patterns'
import type { Words } from './words'

const COLOUR_HI: Record<string, string> = {
  black: 'काला',
  white: 'सफ़ेद',
  red: 'लाल',
  green: 'हरा',
  blue: 'नीला',
  gray: 'स्लेटी',
}

type PatternId = 'shades' | 'gamma' | 'even' | 'text' | 'motion'

const PATTERNS: { id: PatternId; name: [string, string]; short: [string, string]; hint: [string, string] }[] = [
  {
    id: 'shades',
    name: ['Smooth shades', 'रंगों का उतार-चढ़ाव'],
    short: ['Stripes where a colour should fade', 'जहाँ रंग धीरे बदलना चाहिए, वहाँ धारियाँ'],
    hint: [
      'Each strip should fade smoothly. Wide steps, or a tint in the grey one, mean the screen shows fewer shades. Very fine steps are normal on a large screen.',
      'हर पट्टी में रंग धीरे-धीरे बदलना चाहिए। चौड़ी सीढ़ियाँ दिखें या स्लेटी में रंग झलके, तो स्क्रीन कम शेड दिखाती है। बड़ी स्क्रीन पर बहुत बारीक सीढ़ियाँ सामान्य हैं।',
    ],
  },
  {
    id: 'gamma',
    name: ['Gamma', 'गामा'],
    short: ['Whether mid tones are too dark or pale', 'बीच के रंग ज़्यादा गहरे या फीके तो नहीं'],
    hint: [
      'Step back or half close your eyes. The square whose centre melts into its stripes is your gamma. 2.2 is usual. Keep the browser zoom at 100%.',
      'थोड़ा पीछे हटें या आँखें आधी बंद करें। जिस चौकोर का बीच धारियों में घुल जाए, वही आपका गामा है। 2.2 सामान्य है। ब्राउज़र ज़ूम 100% रखें।',
    ],
  },
  {
    id: 'even',
    name: ['Even light', 'एक जैसी रोशनी'],
    short: ['Glowing corners, dark patches, tint', 'चमकते कोने, गहरे धब्बे, रंगत'],
    hint: [
      'The whole screen should be one flat shade. Use the dark levels in a dark room to see glowing corners, and the light ones to see patches or a tint.',
      'पूरी स्क्रीन एक ही शेड की होनी चाहिए। चमकते कोने देखने के लिए अँधेरे कमरे में गहरे स्तर चुनें, और धब्बे या रंगत देखने के लिए हल्के।',
    ],
  },
  {
    id: 'text',
    name: ['Sharp text', 'साफ़ अक्षर'],
    short: ['Blurry letters and fine lines', 'धुंधले अक्षर और बारीक रेखाएँ'],
    hint: [
      'Letters should have clean edges without coloured fringes. The four patches should look even. Waves or blotches mean the screen is not at its own resolution.',
      'अक्षरों के किनारे साफ़ हों और रंगीन झालर न दिखे। चारों टुकड़े एक जैसे दिखें। लहरें या धब्बे दिखें तो स्क्रीन अपने असली रिज़ॉल्यूशन पर नहीं है।',
    ],
  },
  {
    id: 'motion',
    name: ['Moving bars', 'चलती पट्टियाँ'],
    short: ['Blur and trails behind moving things', 'चलती चीज़ों के पीछे धुंधलापन'],
    hint: [
      'Follow the top row with your eyes. Bars that run together show blur, and a shadow behind them is a slow screen. The lower rows show how lower frame rates look.',
      'ऊपर की कतार को आँखों से देखते चलें। पट्टियाँ आपस में मिलें तो धुंधलापन है, और पीछे परछाई दिखे तो स्क्रीन धीमी है। नीचे की कतारें कम फ़्रेम दर दिखाती हैं।',
    ],
  },
]

const COUNT = SCREEN_COLOURS.length + PATTERNS.length

function readDisplay(): DisplayInfo {
  return {
    screenWidth: window.screen?.width ?? 0,
    screenHeight: window.screen?.height ?? 0,
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
    pixelRatio: window.devicePixelRatio || 1,
  }
}

function PatternView({ start, onClose, L }: { start: number; onClose: () => void; L: Words }) {
  const calm = useCalmMotion()
  const [index, setIndex] = useState(start)
  const [bar, setBar] = useState(true)
  const [level, setLevel] = useState<(typeof EVEN_LEVELS)[number]>(5)
  const [speed, setSpeed] = useState<(typeof MOTION_SPEEDS)[number]>(480)
  const [running, setRunning] = useState(!calm)
  const [refused, setRefused] = useState(false)
  const full = useFullDisplay()
  const ref = useRef<HTMLDivElement>(null)

  const colour = SCREEN_COLOURS[index]
  const pattern = PATTERNS[index - SCREEN_COLOURS.length]
  const name = colour ? L(colour.label, COLOUR_HI[colour.id]) : L(...pattern.name)
  const move = (by: number) => setIndex((now) => (now + by + COUNT) % COUNT)
  const showBar = (on: boolean) => {
    setBar(on)
    if (!on) ref.current?.focus()
  }

  return (
    <Overlay
      label={L(`Screen test: ${name}`, `स्क्रीन जाँच: ${name}`)}
      nodeRef={ref}
      onClose={onClose}
      onKey={(event) => {
        // The choices in the bar use the arrow keys themselves.
        if ((event.target as HTMLElement).getAttribute('role') === 'radio') return
        if (event.key === 'ArrowRight') move(1)
        else if (event.key === 'ArrowLeft') move(-1)
        else if ((event.key === ' ' || event.key === 'Enter') && event.target === ref.current) showBar(!bar)
        else return
        event.preventDefault()
      }}
      style={{ background: colour?.fill ?? (pattern.id === 'even' ? levelColour(level) : '#000') }}
    >
      <div className="diag-picture" onClick={() => showBar(!bar)}>
        {pattern?.id === 'shades' ? <ShadesPattern L={L} /> : null}
        {pattern?.id === 'gamma' ? <GammaPattern L={L} /> : null}
        {pattern?.id === 'text' ? <TextPattern L={L} /> : null}
        {pattern?.id === 'motion' ? <MotionPattern speed={speed} running={running} L={L} /> : null}
      </div>
      {bar ? (
        <div className="diag-bar">
          <div className="diag-bar-top">
            <p>
              <strong>{name}</strong>{' '}
              <span className="diag-bar-count">
                {index + 1}/{COUNT}
              </span>
            </p>
            <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label={L('Previous', 'पिछला')}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn" onClick={() => move(1)} aria-label={L('Next', 'अगला')}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label={L('Close', 'बंद करें')}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="diag-bar-hint">
            {pattern
              ? L(...pattern.hint)
              : L(
                  'Hide this bar and look for a dot that does not match. Check every colour.',
                  'यह पट्टी छिपाएँ और ऐसा बिंदु ढूँढें जो अलग दिखे। हर रंग जाँचें।',
                )}
          </p>
          {pattern?.id === 'even' ? (
            <Segmented
              label={L('Brightness', 'चमक')}
              hideLabel
              block
              className="diag-levels"
              value={String(level)}
              options={EVEN_LEVELS.map((value) => ({ value: String(value), label: `${value}%` }))}
              onChange={(value) => setLevel(Number(value) as typeof level)}
            />
          ) : null}
          {pattern?.id === 'motion' ? (
            <Segmented
              label={L('Speed', 'गति')}
              hideLabel
              block
              value={String(speed)}
              options={MOTION_SPEEDS.map((value, at) => ({
                value: String(value),
                label: [L('Slow', 'धीमी'), L('Medium', 'मध्यम'), L('Fast', 'तेज़')][at],
              }))}
              onChange={(value) => setSpeed(Number(value) as typeof speed)}
            />
          ) : null}
          <div className="diag-bar-actions">
            {pattern?.id === 'motion' ? (
              <button type="button" className="btn" onClick={() => setRunning((on) => !on)}>
                {running ? L('Pause', 'रोकें') : L('Play', 'चलाएँ')}
              </button>
            ) : null}
            {canFillDisplay() ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (full) leaveFullDisplay()
                  else void fillDisplay().then((ok) => setRefused(!ok))
                }}
              >
                {full ? L('Leave full screen', 'पूरी स्क्रीन से निकलें') : L('Fill the display', 'पूरी स्क्रीन पर')}
              </button>
            ) : null}
            <button type="button" className="btn btn-primary" onClick={() => showBar(false)}>
              {L('Hide this bar', 'यह पट्टी छिपाएँ')}
            </button>
          </div>
          <p className="diag-bar-hint">
            {refused
              ? L(
                  'The browser refused full screen. The test still covers this page.',
                  'ब्राउज़र ने पूरी स्क्रीन की अनुमति नहीं दी। जाँच इस पेज पर चलती रहेगी।',
                )
              : L('Tap the picture to bring it back.', 'वापस लाने के लिए तस्वीर पर टैप करें।')}
          </p>
        </div>
      ) : null}
    </Overlay>
  )
}

export function ScreenCheck({ L }: { L: Words }) {
  const [info, setInfo] = useState<DisplayInfo>(() => readDisplay())
  const [open, setOpen] = useState<number | null>(null)
  const [hz, setHz] = useState<number | null | undefined>(undefined)
  const [measuring, setMeasuring] = useState(false)
  const measureRef = useRef(0)

  useEffect(() => {
    const read = () => setInfo(readDisplay())
    window.addEventListener('resize', read)
    return () => {
      window.removeEventListener('resize', read)
      cancelAnimationFrame(measureRef.current)
    }
  }, [])

  const measure = () => {
    cancelAnimationFrame(measureRef.current)
    setMeasuring(true)
    setHz(undefined)
    const deltas: number[] = []
    let last = 0
    let frames = 0
    const step = (now: number) => {
      if (last) deltas.push(now - last)
      last = now
      frames += 1
      if (frames < 90) measureRef.current = requestAnimationFrame(step)
      else {
        setHz(refreshHertz(deltas))
        setMeasuring(false)
      }
    }
    measureRef.current = requestAnimationFrame(step)
  }

  const shown = formatDisplay(info)

  return (
    <section className="panel" aria-labelledby="diag-screen-title">
      <h2 id="diag-screen-title">{L('Screen', 'स्क्रीन')}</h2>
      <h3 className="diag-sub">{L('Dead or stuck dots', 'ख़राब या अटके बिंदु')}</h3>
      <p className="hint">
        {L(
          'Fill the screen with one colour at a time. A dot that stays black is dead, and one that stays coloured is stuck.',
          'स्क्रीन को एक-एक रंग से भरें। जो बिंदु काला रहे वह ख़राब है, और जो किसी रंग पर रुका रहे वह अटका है।',
        )}
      </p>
      <div className="diag-swatches">
        {SCREEN_COLOURS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className="diag-swatch"
            style={{ background: item.fill, color: item.ink }}
            onClick={() => setOpen(index)}
          >
            {L(item.label, COLOUR_HI[item.id])}
          </button>
        ))}
      </div>
      <h3 className="diag-sub">{L('Picture quality', 'तस्वीर की गुणवत्ता')}</h3>
      <div className="diag-tests">
        {PATTERNS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className="diag-test"
            onClick={() => setOpen(SCREEN_COLOURS.length + index)}
          >
            <strong>{L(...item.name)}</strong>
            <span>{L(...item.short)}</span>
          </button>
        ))}
      </div>
      <h3 className="diag-sub">{L('What the browser reports', 'ब्राउज़र क्या बताता है')}</h3>
      <dl className="diag-facts">
        <div>
          <dt>{L('Screen', 'स्क्रीन')}</dt>
          <dd>{shown.screen}</dd>
        </div>
        <div>
          <dt>{L('Window', 'विंडो')}</dt>
          <dd>{shown.window}</dd>
        </div>
        <div>
          <dt>{L('Pixel ratio', 'पिक्सेल अनुपात')}</dt>
          <dd>{shown.ratio}</dd>
        </div>
        <div>
          <dt>{L('Refresh rate', 'रिफ़्रेश दर')}</dt>
          <dd>
            {measuring
              ? L('Measuring…', 'माप रहे हैं…')
              : hz === undefined
                ? L('Not measured', 'मापी नहीं गई')
                : hz === null
                  ? L('No steady rate', 'दर स्थिर नहीं')
                  : L(`About ${hz} Hz`, `करीब ${hz} Hz`)}
          </dd>
        </div>
      </dl>
      <div className="row">
        <button type="button" className="btn" onClick={measure} disabled={measuring}>
          {L('Measure the refresh rate', 'रिफ़्रेश दर मापें')}
        </button>
      </div>
      <p className="hint">
        {L(
          'Sizes are in the browser’s own points, so a sharp screen has more real dots: multiply by the pixel ratio.',
          'नाप ब्राउज़र की इकाई में है। तेज़ स्क्रीन पर असली बिंदु ज़्यादा होते हैं: पिक्सेल अनुपात से गुणा करें।',
        )}
      </p>
      {open === null ? null : <PatternView start={open} onClose={() => setOpen(null)} L={L} />}
    </section>
  )
}
