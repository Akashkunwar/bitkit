import { useState } from 'react'
import { ArrowLeftRight, Globe } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { startCurrency } from '../../lib/currency'
import { toInput } from '../../lib/dates'
import {
  EXCHANGE_CODES,
  RATES_KEY,
  convertAmount,
  formatAmount,
  inverseRate,
  keepRate,
  readRates,
  savedRate,
  swappedRate,
} from '../../lib/exchange'
import { useI18n } from '../../lib/i18n'
import { RATE_SOURCE, fetchRate } from '../../lib/liveRate'
import { MoneyError, attempt, problemText } from '../../lib/moneyError'
import { moneyLocale, showDate, useNumberStyle } from '../../lib/numberStyle'
import { useShareLink } from '../../lib/shareLink'
import { typedNumber, unreadWords } from '../../lib/typedNumber'
import { useUndo } from '../../lib/undo'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import { useSaved } from '../../lib/useSaved'
import { CurrencyPicker } from './CurrencyPicker'
import './exchange.css'

const MANY_DAYS = 7
const DAY = 86_400_000

export default function ExchangeTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  useNumberStyle()
  const { push } = useUndo()
  const { copied, copy } = useCopied()
  const [amount, setAmount] = useState('1000')
  const [home] = useState(() => startCurrency(EXCHANGE_CODES))
  const [from, setFrom] = useQueryMode(EXCHANGE_CODES, home, 'from')
  const [to, setTo] = useQueryMode(EXCHANGE_CODES, home === 'USD' ? 'INR' : 'USD', 'to')
  const saved = useSaved(RATES_KEY, readRates)
  // What is in the box while it differs from the rate kept for this pair: half typed, or from a shared link.
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<MoneyError | null>(null)

  const kept = savedRate(saved.value, from, to)
  const rate = draft ?? (kept ? String(kept.rate) : '')
  // The pair goes along too: the other person may start in another currency.
  useShareLink({
    amount: [amount, setAmount],
    rate: [rate, setDraft],
    from: [from, setFrom, EXCHANGE_CODES],
    to: [to, setTo, EXCHANGE_CODES],
  })

  const same = from === to
  const value = typedNumber(rate)
  const unread = [amount, same ? '1' : rate].find((text) => text.trim() && Number.isNaN(typedNumber(text)))
  const { value: result, problem: wrong } = attempt(() =>
    unread !== undefined || (!same && !rate.trim()) ? null : convertAmount(typedNumber(amount), same ? 1 : value),
  )
  const trouble = unread !== undefined ? unreadWords(unread, language) : wrong ? problemText(wrong, language) : null
  const inverse = !same && value > 0 ? inverseRate(value) : null
  const showsKept = kept !== null && value === kept.rate

  const money = (sum: number, code: string) => formatAmount(sum, code, moneyLocale(code === 'INR' ? 'en-IN' : 'en-US'))
  const day = (iso: string) =>
    showDate(new Date(`${iso}T00:00:00`), { day: 'numeric', month: 'long', year: 'numeric' }, language)

  const choose = (nextFrom: string, nextTo: string) => {
    setFrom(nextFrom)
    setTo(nextTo)
    setDraft(null)
    setProblem(null)
  }

  const typeRate = (text: string) => {
    setDraft(text)
    setProblem(null)
    const typed = typedNumber(text)
    if (typed > 0 && Number.isFinite(typed)) {
      saved.change((rates) => keepRate(rates, from, to, { rate: typed, day: toInput(new Date()), from: 'typed' }))
    } else if (!text.trim()) {
      saved.change((rates) => keepRate(rates, from, to, null))
    }
  }

  const getRate = async () => {
    const before = kept
    setBusy(true)
    setProblem(null)
    try {
      const live = await fetchRate(from, to)
      saved.change((rates) => keepRate(rates, from, to, { ...live, from: 'fetched' }))
      setDraft(null)
      if (before?.from === 'typed' && before.rate !== live.rate) {
        push({
          label: L(
            `Your rate of ${before.rate} was replaced with ${live.rate}`,
            `आपकी दर ${before.rate} की जगह ${live.rate} आई`,
          ),
          undo: () => {
            setDraft(null)
            saved.change((rates) => keepRate(rates, from, to, before))
          },
        })
      }
    } catch (err) {
      if (!(err instanceof MoneyError)) throw err
      setProblem(err)
    } finally {
      setBusy(false)
    }
  }

  const old = kept !== null && Date.now() - new Date(`${kept.day}T00:00:00`).getTime() > MANY_DAYS * DAY
  const line = result === null ? '' : `${money(typedNumber(amount), from)} = ${money(result, to)}`

  return (
    <ToolLayout
      title="Exchange rate"
      lede="Convert an amount with your bank’s rate, or press a button to fetch today’s reference rate."
    >
      <div className="split">
        <section className="panel">
          <label className="field">
            <span>{L('Amount', 'राशि')}</span>
            <input
              className="text-input"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <div className="exchange-pair">
            <CurrencyPicker
              label={L('From', 'किससे')}
              value={from}
              onChange={(code) => choose(code, code === to ? from : to)}
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={L('Swap currencies', 'मुद्राएँ आपस में बदलें')}
              title={L('Swap currencies', 'मुद्राएँ आपस में बदलें')}
              onClick={() => {
                // A rate that is not kept, as from a link, has to be turned round here.
                const turned = draft !== null && value > 0 && !showsKept ? String(swappedRate(value)) : null
                choose(to, from)
                setDraft(turned)
              }}
            >
              <ArrowLeftRight size={16} aria-hidden="true" />
            </button>
            <CurrencyPicker
              label={L('To', 'किसमें')}
              value={to}
              onChange={(code) => choose(code === from ? to : from, code)}
            />
          </div>
          <label className="field">
            <span>{L(`1 ${from} is how many ${to}?`, `1 ${from} में कितने ${to}?`)}</span>
            <input
              className="text-input"
              inputMode="decimal"
              autoComplete="off"
              value={same ? '1' : rate}
              disabled={same}
              placeholder={L('The rate from your bank or card', 'बैंक या कार्ड की दर')}
              onChange={(e) => typeRate(e.target.value)}
            />
          </label>
          {showsKept && !same ? (
            <p className="hint" role="status">
              {kept.from === 'fetched'
                ? L(
                    `${RATE_SOURCE}, reference rate for ${day(kept.day)}. Banks and cards usually give you less.`,
                    `${RATE_SOURCE}, ${day(kept.day)} की संदर्भ दर। बैंक और कार्ड आम तौर पर इससे कम देते हैं।`,
                  )
                : L(`You typed this rate on ${day(kept.day)}.`, `यह दर आपने ${day(kept.day)} को लिखी थी।`)}
              {old ? ` ${L('It may have changed since.', 'तब से यह बदल गई होगी।')}` : null}
            </p>
          ) : null}
          {!same ? (
            <div className="exchange-live">
              <button type="button" className="btn" aria-disabled={busy} onClick={() => (busy ? null : void getRate())}>
                <Globe size={16} aria-hidden="true" />
                {busy ? L('Fetching…', 'ला रहे हैं…') : L('Fetch the latest rate', 'ताज़ा दर लाएँ')}
              </button>
              <p className="hint">
                {L(
                  `Pressing this sends only “${from}” and “${to}” to ${RATE_SOURCE}, a free rate service. Your amount stays here.`,
                  `इसे दबाने पर सिर्फ़ “${from}” और “${to}” ${RATE_SOURCE} नाम की मुफ़्त सेवा को जाते हैं। आपकी राशि यहीं रहती है।`,
                )}
              </p>
            </div>
          ) : null}
          <ErrorText report={false}>{problem ? problemText(problem, language) : null}</ErrorText>
          {saved.failed ? (
            <p className="hint">
              {L(
                'This browser could not keep the rate for next time. The result is still right.',
                'यह ब्राउज़र अगली बार के लिए दर नहीं रख सका। नतीजा फिर भी सही है।',
              )}
            </p>
          ) : null}
        </section>
        <aside className="panel">
          <ErrorText report={false}>{trouble}</ErrorText>
          <div role="status">
            {result !== null ? (
              <div className="stat exchange-answer" data-tone="accent">
                <span className="stat-label">
                  {money(typedNumber(amount), from)} {L('is', 'बराबर')}
                </span>
                <span className="stat-value">{money(result, to)}</span>
                {inverse !== null ? (
                  <span className="hint">
                    1 {to} {Number(inverse.toPrecision(6)) === Number(inverse.toPrecision(12)) ? '=' : '≈'}{' '}
                    {Number(inverse.toPrecision(6))} {from}
                  </span>
                ) : null}
              </div>
            ) : trouble ? null : (
              <div className="stat exchange-answer">
                <span className="stat-label">{L('Result', 'नतीजा')}</span>
                <span className="stat-value exchange-none">— {to}</span>
                <span className="hint">
                  {L('Type a rate, or fetch the latest one.', 'दर लिखें, या ताज़ा दर लाएँ।')}
                </span>
              </div>
            )}
          </div>
          {line ? (
            <button type="button" className="btn exchange-copy" onClick={() => void copy(line)}>
              {copied ? L('Copied', 'कॉपी हुआ') : L('Copy the result', 'नतीजा कॉपी करें')}
            </button>
          ) : null}
          <SendTo from="exchange" text={line || undefined} />
        </aside>
      </div>
    </ToolLayout>
  )
}
