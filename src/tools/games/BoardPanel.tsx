import { useEffect, useId, useRef, useState } from 'react'
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
  QrCode,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { copyText } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { canShare, shareOut } from '../../lib/share'
import { replay, type BoardSpec } from '../../lib/games/boardSpecs'
import type { Match } from '../../lib/games/boardLink'
import { LINK_PANEL_ID } from './BoardBar'
import { LivePanel } from './LivePanel'
import { QrImage } from './QrImage'
import type { BoardTable } from './boardTable'
import { dateLocale } from '../../lib/numberStyle'

/** Goes under a board: the game by link while one is on, and the look back once a game has ended. */
export function BoardPanel({ table }: { table: BoardTable }) {
  return (
    <>
      {table.linked ? <LinkPanel table={table} /> : null}
      <ReviewPanel table={table} />
    </>
  )
}

function ReviewPanel({ table }: { table: BoardTable }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { review, names, spec } = table
  const state = review.state
  const panel = useRef<HTMLDivElement>(null)
  const ready = state?.at === 'ready'
  useEffect(() => {
    if (ready) panel.current?.focus({ preventScroll: true })
  }, [ready])

  if (!review.offered) return null
  if (!state) {
    return (
      <div className="board-panel is-slim">
        <button type="button" className="btn" onClick={review.start}>
          <Search size={16} aria-hidden="true" /> {L('Review the moves', 'चालें देखें')}
        </button>
      </div>
    )
  }
  if (state.at === 'working') {
    return (
      <div className="board-panel" role="status">
        <p className="board-panel-line">
          {L('Looking back over the game…', 'खेल को दोबारा देखा जा रहा है…')} {Math.round(state.share * 100)}%
        </p>
        <button type="button" className="btn btn-sm" onClick={review.stop}>
          {L('Stop', 'रोकें')}
        </button>
      </div>
    )
  }
  const { judged, worst, step } = state
  const item = judged[step]
  const lost = step === worst
  const verdict = lost
    ? L('This move lost the game.', 'इसी चाल से खेल हाथ से गया।')
    : item.verdict === 'mistake'
      ? L('A mistake.', 'गलती।')
      : item.verdict === 'slip'
        ? L('Not the best move.', 'सबसे अच्छी चाल नहीं।')
        : L('A good move.', 'अच्छी चाल।')
  const summary =
    worst >= 0
      ? L(
          `${names[judged[worst].by]} lost the game on move ${worst + 1}.`,
          `${names[judged[worst].by]} ने चाल ${worst + 1} पर खेल गँवाया।`,
        )
      : table.end === 2
        ? L('Neither side made a losing move.', 'किसी ने हारने वाली चाल नहीं चली।')
        : L('No single move lost this game.', 'यह खेल किसी एक चाल से नहीं हारा गया।')
  // A button that has nowhere further to go switches off and would take the focus with it.
  const go = (to: number) => {
    review.goTo(to)
    if (to <= 0 || to >= judged.length - 1 || to === worst) panel.current?.focus({ preventScroll: true })
  }
  const steps = [
    { icon: ChevronFirst, label: L('First move', 'पहली चाल'), to: 0 },
    { icon: ChevronLeft, label: L('Move before', 'पिछली चाल'), to: step - 1 },
    { icon: ChevronRight, label: L('Next move', 'अगली चाल'), to: step + 1 },
    { icon: ChevronLast, label: L('Last move', 'आखिरी चाल'), to: judged.length - 1 },
  ]
  return (
    <div
      ref={panel}
      className="board-panel"
      tabIndex={-1}
      role="group"
      aria-label={L('Move review', 'चालों की समीक्षा')}
      onKeyDown={(event) => {
        const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
        if (!by || (event.target as HTMLElement).tagName === 'INPUT') return
        event.preventDefault()
        event.stopPropagation()
        review.goTo(step + by)
      }}
    >
      <p className="board-panel-line">{summary}</p>
      <div className="board-steps">
        {steps.map(({ icon: Icon, label, to }) => (
          <button
            key={label}
            type="button"
            className="btn board-step"
            aria-label={label}
            title={label}
            disabled={to < 0 || to >= judged.length || to === step}
            onClick={() => go(to)}
          >
            <Icon size={18} aria-hidden="true" />
          </button>
        ))}
        {worst >= 0 && !lost ? (
          <button type="button" className="btn btn-sm" onClick={() => go(worst)}>
            {L('Losing move', 'हार की चाल')}
          </button>
        ) : null}
        <button type="button" className="btn btn-sm" onClick={review.stop}>
          <X size={14} aria-hidden="true" /> {L('Close', 'बंद करें')}
        </button>
      </div>
      <input
        type="range"
        min={1}
        max={judged.length}
        value={step + 1}
        aria-label={L('Move', 'चाल')}
        onChange={(event) => review.goTo(Number(event.target.value) - 1)}
      />
      <p className="board-panel-line" role="status" data-verdict={lost ? 'lost' : item.verdict}>
        <b>
          {L(`Move ${step + 1} of ${judged.length}`, `चाल ${step + 1} / ${judged.length}`)}, {names[item.by]}:{' '}
          {spec.name(item.move, L)}.
        </b>{' '}
        {verdict} {item.better !== null ? L('Better: ', 'बेहतर: ') + spec.name(item.better, L) + '.' : ''}
      </p>
      <p className="board-key" aria-hidden="true">
        <i data-mark="played" /> {L('Played', 'चली गई')}
        {item.better !== null ? (
          <>
            <i data-mark="better" /> {L('Better', 'बेहतर')}
          </>
        ) : null}
      </p>
    </div>
  )
}

function when(at: number, language: string) {
  return new Date(at).toLocaleDateString(dateLocale(language), { day: 'numeric', month: 'short' })
}

function LinkPanel({ table }: { table: BoardTable }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { link, moves } = table
  const { current } = link
  const fieldId = useId()
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [joined, setJoined] = useState(false)
  const url = link.url()

  // The next move has its own link.
  useEffect(() => {
    setCopied(false)
    setFailed(false)
    setShowQr(false)
  }, [link.hash])

  const again = !link.mustSend && !!current?.sent && moves.length > 0
  const offer = !joined && (link.mustSend || (!!current?.sent && !table.yours))
  const share = async () => {
    const done = await shareOut({ text: `${L('Your move', 'आपकी चाल')}: ${url}` })
    if (done === 'shared') link.sent()
    else if (done !== 'cancelled') await copy()
  }
  const copy = async () => {
    const ok = await copyText(url)
    setCopied(ok)
    setFailed(!ok)
    if (ok) link.sent()
  }

  return (
    <section className="board-panel" id={LINK_PANEL_ID} aria-label={L('Game by link', 'लिंक से खेल')}>
      {link.notice?.tone === 'error' ? (
        <ErrorText>{link.notice.text}</ErrorText>
      ) : link.notice ? (
        <p className="board-panel-line" role="status">
          {link.notice.text}
        </p>
      ) : null}
      {link.clash ? (
        <button type="button" className="btn btn-sm" onClick={link.useTheirs}>
          {L('Use the game in the link instead', 'लिंक वाला खेल अपनाएँ')}
        </button>
      ) : null}
      {offer ? (
        <>
          <p className="board-panel-line">
            {again
              ? L(
                  'Sent. Your friend opens the link, plays, and sends one back.',
                  'भेज दिया। दोस्त लिंक खोलकर खेलेगा और जवाब भेजेगा।',
                )
              : L(
                  'Send this link in any chat. It holds the whole game.',
                  'यह लिंक किसी भी चैट में भेजें। पूरा खेल इसी में है।',
                )}
          </p>
          <div className="board-steps">
            {canShare({ text: url }) ? (
              <button type="button" className={again ? 'btn' : 'btn btn-primary'} onClick={() => void share()}>
                <Share2 size={16} aria-hidden="true" />{' '}
                {again ? L('Send again', 'फिर भेजें') : L('Send to your friend', 'दोस्त को भेजें')}
              </button>
            ) : null}
            <button
              type="button"
              className={again || canShare({ text: url }) ? 'btn' : 'btn btn-primary'}
              onClick={() => void copy()}
            >
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{' '}
              {copied ? L('Link copied', 'लिंक कॉपी हुआ') : L('Copy link', 'लिंक कॉपी करें')}
            </button>
            <button
              type="button"
              className="btn"
              aria-expanded={showQr}
              onClick={() => {
                setShowQr(!showQr)
                if (!showQr) link.sent()
              }}
            >
              <QrCode size={16} aria-hidden="true" /> {L('QR code', 'QR कोड')}
            </button>
          </div>
          {failed ? (
            <>
              <ErrorText>
                {L(
                  'Could not copy. Select the link below and copy it.',
                  'कॉपी नहीं हुआ। नीचे का लिंक चुनकर कॉपी करें।',
                )}
              </ErrorText>
              <input
                className="board-link-text"
                readOnly
                value={url}
                aria-label={L('Link', 'लिंक')}
                onFocus={(event) => event.target.select()}
              />
            </>
          ) : null}
          {showQr ? <QrImage text={url} label={L('QR code for this game', 'इस खेल का QR कोड')} /> : null}
        </>
      ) : null}

      {table.end === null && !table.yours && !joined ? (
        <form
          className="field board-paste"
          onSubmit={(event) => {
            event.preventDefault()
            if (text.trim() && link.take(text)) setText('')
          }}
        >
          <label htmlFor={fieldId}>{L("Your friend's link", 'दोस्त का लिंक')}</label>
          <div className="board-steps">
            <input
              id={fieldId}
              value={text}
              autoComplete="off"
              spellCheck={false}
              placeholder={L('Open it, or paste it here', 'इसे खोलें या यहाँ चिपकाएँ')}
              onChange={(event) => setText(event.target.value)}
            />
            <button type="submit" className="btn" disabled={!text.trim()}>
              {L('Open', 'खोलें')}
            </button>
          </div>
        </form>
      ) : null}

      <LivePanel table={table} onJoined={setJoined} />
      <MatchList table={table} />
    </section>
  )
}

function MatchList({ table }: { table: BoardTable }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { link } = table
  const spec = table.spec as unknown as BoardSpec<unknown>
  const others = link.matches.filter((match) => match.match !== link.current?.match)
  if (!others.length) return null
  const state = (match: Match) => {
    const last = replay(spec, match.opts, match.moves)?.at(-1)
    const end = last === undefined ? null : spec.end(last)
    if (end === null) {
      return spec.turn(last) === match.seat ? L('Your move', 'आपकी चाल') : L("Friend's move", 'दोस्त की चाल')
    }
    return end === 2 ? L('Draw', 'बराबरी') : end === match.seat ? L('You won', 'आप जीते') : L('You lost', 'आप हारे')
  }
  return (
    <details className="board-more">
      <summary>
        {L('Other games by link', 'लिंक से बाकी खेल')} ({others.length})
      </summary>
      <ul>
        {others.map((match) => (
          <li key={match.match}>
            <button type="button" className="btn btn-sm" onClick={() => link.open(match)}>
              {state(match)}, {L(`${match.moves.length} moves`, `${match.moves.length} चालें`)},{' '}
              {when(match.at, language)}
            </button>
            <button
              type="button"
              className="btn board-step"
              aria-label={L('Remove this game', 'यह खेल हटाएँ')}
              title={L('Remove this game', 'यह खेल हटाएँ')}
              onClick={() => link.forget(match.match)}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
