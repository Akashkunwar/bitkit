import { useEffect, useId, useMemo, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { Signed } from '../../components/SignButton'
import { useCopied } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { showExact, toMoney, type Exact } from '../../lib/exact'
import { dateLocale, showDate, showNumber, useNumberStyle } from '../../lib/numberStyle'
import {
  COMMON_ZONES,
  formatInZone,
  readMoment,
  usualOrder,
  zoneOffset,
  type DateOrder,
  type UnixUnit,
} from '../../lib/time'
import { readTyped, unreadWords } from '../../lib/typedNumber'
import { percentChange, percentOf, splitBill, whatPercent } from '../../lib/units'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { modernZone } from '../../lib/zones'
import { GstPanel } from './GstPanel'
import { ReadingNote } from './ReadingNote'
import './convert.css'

const MODE_IDS = ['time', 'percent', 'gst'] as const
type Mode = (typeof MODE_IDS)[number]

function zoneCity(zone: string): string {
  if (zone === 'UTC') return 'UTC'
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ')
}

function zoneParts(date: Date, timeZone: string, language: string): { time: string; date: string } {
  try {
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).format(date)
    const day = showDate(
      date,
      { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
      language,
    )
    return { time, date: day }
  } catch {
    return { time: '—', date: timeZone }
  }
}

/** An empty box counts as 0, as the labels under each sum say. */
const typed = (text: string) => readTyped(text.trim() || '0')

/** 18% is how a share is often written. */
const withoutSign = (text: string) => text.replace(/\s*%\s*$/, '')

/** Runs a sum once every box holds a number. A sum with no answer, such as a share of 0, gives null. */
function solve<T>(boxes: string[], sum: (...values: Exact[]) => T): T | null {
  const values: Exact[] = []
  for (const box of boxes) {
    const value = typed(box)
    if (!value) return null
    values.push(value)
  }
  try {
    return sum(...values)
  } catch {
    return null
  }
}

/** 264000.00 as 2,64,000.00, in the visitor's own style, without a digit lost. */
function grouped(text: string): string {
  const [, sign, whole, rest] = /^([-−]?)(\d+)(.*)$/s.exec(text) ?? []
  return whole ? `${sign}${showNumber(BigInt(whole))}${rest}` : text
}

/** A rounded answer carries ≈ on screen; copying gives the bare number. */
function answer(value: Exact | null, unit = '', sign = ''): { text: string; plain: string; rounded: boolean } {
  if (!value) return { text: '—', plain: '', rounded: false }
  const { text, rounded } = showExact(value)
  return { text: `${rounded ? '≈\u00a0' : ''}${sign}${grouped(text)}${unit}`, plain: `${text}${unit}`, rounded }
}

export default function ConvertTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'time')
  const { copied, copy } = useCopied()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)

  const [timeInput, setTimeInput] = useState('')
  const [homeZone, setHomeZone] = useState(() => modernZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'))
  // How to read the text, once the visitor has said so. A new text starts afresh.
  const [unit, setUnit] = useState<UnixUnit>()
  const [order, setOrder] = useState<DateOrder>()
  useNumberStyle()

  const type = (text: string) => {
    setTimeInput(text)
    setUnit(undefined)
  }

  // A date or a Unix time pasted on the home page.
  useHandoff((payload) => {
    if (!payload.text) return
    setMode('time')
    type(payload.text.trim())
  })

  const live = timeInput.trim() === ''
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!live || mode !== 'time') return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [live, mode])
  const usual = usualOrder(dateLocale(language))
  const moment = useMemo(
    () => readMoment(timeInput, { now: new Date(now), zone: homeZone, order: order ?? usual, unit }),
    [timeInput, now, homeZone, order, usual, unit],
  )
  const { instant } = moment

  const [pct, setPct] = useState('18')
  const [of, setOf] = useState('1000')
  const [part, setPart] = useState('180')
  const [whole, setWhole] = useState('1000')
  const [fromAmt, setFromAmt] = useState('80')
  const [toAmt, setToAmt] = useState('100')
  const [bill, setBill] = useState('2400')
  const [people, setPeople] = useState('4')
  const [tip, setTip] = useState('10')

  const money = useMemo(
    () => ({
      of: solve([withoutSign(pct), of], percentOf),
      what: solve([part, whole], whatPercent),
      change: solve([fromAmt, toAmt], percentChange),
      split: solve([bill, people, withoutSign(tip)], splitBill),
    }),
    [pct, of, part, whole, fromAmt, toAmt, bill, people, tip],
  )
  const ofAnswer = answer(money.of)
  const whatAnswer = answer(money.what, '%')
  const changeAnswer = answer(money.change, '%', money.change && money.change.n > 0n ? '+' : '')

  // Units had a tab here before they had a tool.
  const [params] = useSearchParams()
  if (params.get('mode') === 'units') return <Navigate to="/unit-converter" replace />

  return (
    <ToolLayout
      title="Time, percent & GST"
      lede="Read a Unix time in any time zone, work out a percentage or GST, and split a bill."
    >
      <Segmented
        label={L('What to work out', 'क्या निकालना है')}
        value={mode}
        options={[
          { value: 'time', label: L('Time', 'समय') },
          { value: 'percent', label: L('Percent', 'प्रतिशत') },
          { value: 'gst', label: 'GST' },
        ]}
        onChange={setMode}
      />
      <p className="hint">
        {L('For kilos, miles, litres and more, open the ', 'किलो, मील, लीटर वग़ैरह के लिए ')}
        <Link to="/unit-converter">{L('Unit converter', 'इकाई परिवर्तक')}</Link>
        {L('.', ' खोलें।')}
      </p>

      {mode === 'time' ? (
        <div className="split">
          <section className="panel">
            <label className="field">
              <span>{L('A date or a Unix time', 'कोई तारीख़ या Unix समय')}</span>
              <input
                className="text-input"
                value={timeInput}
                onChange={(e) => type(e.target.value)}
                placeholder={L('1710000000 or 9 March 2026, 5:30 pm', '1710000000 या 9 मार्च 2026, 17:30')}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            {moment.problem === null ? (
              <ReadingNote
                instant={moment.instant}
                reading={moment.reading}
                zoneName={zoneCity(homeZone)}
                onUnit={setUnit}
                onOrder={setOrder}
                onDate={type}
              />
            ) : null}
            <div className="row" style={{ marginBottom: '1rem' }}>
              <button type="button" className="btn conv-live" aria-pressed={live} onClick={() => type('')}>
                <span className="conv-live-dot" data-on={live} aria-hidden="true" />
                {L('Live now', 'अभी का समय')}
              </button>
              <button type="button" className="btn" onClick={() => type(String(Math.floor(Date.now() / 1000)))}>
                {L('Freeze (seconds)', 'रोकें (सेकंड)')}
              </button>
              <button type="button" className="btn" onClick={() => type(String(Date.now()))}>
                {L('Freeze (ms)', 'रोकें (ms)')}
              </button>
            </div>
            {instant ? (
              <div className="stat-pills">
                <button type="button" className="stat-pill" onClick={() => void copy(String(instant.unixSec), 'sec')}>
                  <span>
                    {L('Unix seconds', 'Unix सेकंड')} {copied === 'sec' ? L('· Copied', '· कॉपी हुआ') : ''}
                  </span>
                  <strong>{instant.unixSec}</strong>
                </button>
                <button type="button" className="stat-pill" onClick={() => void copy(String(instant.unixMs), 'ms')}>
                  <span>
                    {L('Unix milliseconds', 'Unix मिलीसेकंड')} {copied === 'ms' ? L('· Copied', '· कॉपी हुआ') : ''}
                  </span>
                  <strong>{instant.unixMs}</strong>
                </button>
                <button type="button" className="stat-pill" onClick={() => void copy(instant.iso, 'iso')}>
                  <span>
                    {L('ISO 8601, UTC', 'ISO 8601, UTC')} {copied === 'iso' ? L('· Copied', '· कॉपी हुआ') : ''}
                  </span>
                  <strong>{instant.iso}</strong>
                </button>
              </div>
            ) : (
              <ErrorText>
                {moment.problem === 'impossible'
                  ? L(
                      'There is no such day or time. Check the day, month and hour.',
                      'ऐसा कोई दिन या समय नहीं होता। दिन, महीना और घंटा जाँचें।',
                    )
                  : moment.problem === 'range'
                    ? L(
                        'This number is too large to be a date. Check it for extra digits.',
                        'यह संख्या तारीख़ के लिए बहुत बड़ी है। देखें कि कोई अंक ज़्यादा तो नहीं।',
                      )
                    : L(
                        'This does not read as a date. Try 1710000000, 2026-03-09 or 9 March 2026.',
                        'यह तारीख़ नहीं लगती। 1710000000, 2026-03-09 या 9 मार्च 2026 जैसा लिखें।',
                      )}
              </ErrorText>
            )}
            <p className="hint" style={{ marginTop: '0.75rem' }}>
              {live
                ? L('This is the time now, second by second.', 'यह अभी का समय है, हर सेकंड बदलता हुआ।')
                : L('Choose any value to copy it.', 'कॉपी करने के लिए कोई भी मान चुनें।')}
            </p>
            <SendTo from="convert" text={instant ? `${instant.iso} · ${instant.unixSec}` : undefined} />
          </section>
          <aside className="panel">
            <label className="field">
              <span>{L('Your time zone', 'आपका समय क्षेत्र')}</span>
              <select value={homeZone} onChange={(e) => setHomeZone(e.target.value)}>
                {[homeZone, ...COMMON_ZONES.filter((z) => z !== homeZone)].map((z) => (
                  <option key={z} value={z}>
                    {z.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </label>
            {instant ? (
              <ul className="conv-zones">
                {[homeZone, ...COMMON_ZONES.filter((z) => z !== homeZone)].map((z) => {
                  const parts = zoneParts(instant.date, z, language)
                  return (
                    <li key={z}>
                      <button
                        type="button"
                        className="conv-zone"
                        data-home={z === homeZone}
                        onClick={() => void copy(formatInZone(instant.date, z), z)}
                        title={L('Copy this local time', 'यह स्थानीय समय कॉपी करें')}
                      >
                        <span className="conv-zone-name">
                          <strong>{zoneCity(z)}</strong>
                          <small>{copied === z ? L('Copied', 'कॉपी हुआ') : parts.date}</small>
                        </span>
                        <span className="conv-zone-time">
                          <strong>{parts.time}</strong>
                          <small>{zoneOffset(instant.date, z)}</small>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </aside>
        </div>
      ) : null}

      {mode === 'gst' ? <GstPanel /> : null}

      {mode === 'percent' ? (
        <div className="split">
          <section className="panel">
            <div className="panel-section">
              <h3>{L('Percent of', 'किसी राशि का प्रतिशत')}</h3>
              <div className="conv-pair">
                <TypedField label={L('Percent', 'प्रतिशत')} value={pct} onChange={setPct} signed percent />
                <TypedField label={L('Of amount', 'किस राशि का')} value={of} onChange={setOf} signed />
              </div>
              <ConvResult
                label={L(`${withoutSign(pct) || '0'}% of ${of || '0'}`, `${of || '0'} का ${withoutSign(pct) || '0'}%`)}
                answer={ofAnswer}
                onCopy={copy}
                copied={copied}
                id="of"
              />
            </div>
            <div className="panel-section">
              <h3>{L('What percent', 'कितने प्रतिशत')}</h3>
              <div className="conv-pair">
                <TypedField label={L('Part', 'हिस्सा')} value={part} onChange={setPart} />
                <TypedField label={L('Whole', 'कुल')} value={whole} onChange={setWhole} />
              </div>
              <ConvResult
                label={L(
                  `${part || '0'} is this share of ${whole || '0'}`,
                  `${whole || '0'} में ${part || '0'} का हिस्सा`,
                )}
                answer={whatAnswer}
                onCopy={copy}
                copied={copied}
                id="what"
              />
              {typed(whole)?.n === 0n ? (
                <p className="hint conv-left" role="status">
                  {L(
                    'Nothing is a share of zero. Type a whole above it.',
                    'शून्य का कोई हिस्सा नहीं होता। कुल राशि भरें।',
                  )}
                </p>
              ) : null}
            </div>
            <div className="panel-section">
              <h3>{L('Change', 'बदलाव')}</h3>
              <div className="conv-pair">
                <TypedField label={L('From', 'पहले')} value={fromAmt} onChange={setFromAmt} signed />
                <TypedField label={L('To', 'अब')} value={toAmt} onChange={setToAmt} signed />
              </div>
              <ConvResult
                label={
                  !money.change || money.change.n === 0n
                    ? L('Change', 'बदलाव')
                    : money.change.n < 0n
                      ? L('Decrease', 'कमी')
                      : L('Increase', 'बढ़ोतरी')
                }
                answer={changeAnswer}
                onCopy={copy}
                copied={copied}
                id="change"
              />
              {typed(fromAmt)?.n === 0n ? (
                <p className="hint conv-left" role="status">
                  {L('A change from zero has no percentage.', 'शून्य से हुए बदलाव का प्रतिशत नहीं निकलता।')}
                </p>
              ) : null}
              {ofAnswer.rounded || whatAnswer.rounded || changeAnswer.rounded ? <RoundedNote /> : null}
            </div>
          </section>
          <aside className="panel">
            <div className="panel-section">
              <h3>{L('Split a bill', 'बिल बाँटें')}</h3>
              <TypedField label={L('Total', 'कुल राशि')} value={bill} onChange={setBill} />
              <div className="conv-pair">
                <TypedField label={L('People', 'लोग')} value={people} onChange={setPeople} mode="numeric" />
                <TypedField label={L('Tip %', 'टिप %')} value={tip} onChange={setTip} percent />
              </div>
              {
                money.split ? (
                  <div className="conv-stats">
                    <div className="stat">
                      <span className="stat-label">{L('Tip', 'टिप')}</span>
                      <span className="stat-value">{grouped(toMoney(money.split.tip))}</span>
                    </div>
                    <div className="stat">
                      <span className="stat-label">{L('Grand total', 'कुल योग')}</span>
                      <span className="stat-value">{grouped(toMoney(money.split.grand))}</span>
                    </div>
                    <div className="stat" data-tone="accent">
                      <span className="stat-label">{L('Each', 'हर एक')}</span>
                      <span className="stat-value">{grouped(toMoney(money.split.each))}</span>
                    </div>
                  </div>
                ) : typed(bill) && typed(withoutSign(tip)) && typed(people) ? (
                  <ErrorText report={false}>{L('Need at least one person.', 'कम से कम एक व्यक्ति चाहिए।')}</ErrorText>
                ) : null /* The box that cannot be read says so itself. */
              }
              {money.split && money.split.left.n !== 0n ? (
                <p className="hint conv-left">
                  {money.split.left.n > 0n
                    ? L(
                        `Rounded shares leave ${showExact(money.split.left).text} to pay.`,
                        `बराबर हिस्सों के बाद ${showExact(money.split.left).text} और देना बाकी रहता है।`,
                      )
                    : L(
                        `Rounded shares come to ${showExact(money.split.left).text.slice(1)} more than the total.`,
                        `बराबर हिस्से कुल से ${showExact(money.split.left).text.slice(1)} ज़्यादा हैं।`,
                      )}
                </p>
              ) : null}
            </div>
          </aside>
        </div>
      ) : null}
    </ToolLayout>
  )
}

function TypedField({
  label,
  value,
  onChange,
  mode = 'decimal',
  signed,
  percent,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  mode?: 'decimal' | 'numeric'
  /** May be below zero, so a phone needs a way to type a minus. */
  signed?: boolean
  /** A share, so a % after the number is fine. */
  percent?: boolean
}) {
  const { language } = useI18n()
  const id = useId()
  const unread = typed(percent ? withoutSign(value) : value) === null
  const input = (
    <input
      id={id}
      className="text-input"
      inputMode={mode}
      value={value}
      aria-invalid={unread || undefined}
      aria-describedby={unread ? `${id}-wrong` : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  )
  return (
    <div className="field conv-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {signed ? (
        <Signed label={label} value={value} onChange={onChange}>
          {input}
        </Signed>
      ) : (
        input
      )}
      {unread ? (
        <ErrorText id={`${id}-wrong`} className="conv-wrong" report={false}>
          {unreadWords(value, language)}
        </ErrorText>
      ) : null}
    </div>
  )
}

function RoundedNote() {
  const { language } = useI18n()
  return (
    <p className="hint conv-rounded">
      {language === 'hi'
        ? '≈ का मतलब है कि पूरा जवाब यहाँ दिखे अंकों से लंबा है।'
        : '≈ means the full answer has more digits than shown here.'}
    </p>
  )
}

function ConvResult({
  label,
  answer: { text, plain },
  id,
  copied,
  onCopy,
}: {
  label: string
  answer: { text: string; plain: string }
  id: string
  copied: string | null
  onCopy: (text: string, key: string) => Promise<unknown>
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <button
      type="button"
      className="conv-result"
      disabled={!plain}
      onClick={() => void onCopy(plain, id)}
      title={L('Copy', 'कॉपी करें')}
    >
      <span>{copied === id ? L('Copied', 'कॉपी हुआ') : label}</span>
      <strong>{text}</strong>
    </button>
  )
}
