import { useEffect, useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { mulberry32 } from '../../lib/games/random'
import {
  answerMatches,
  CLUE_LIMIT_MS,
  CLUES,
  clueHint,
  clueScore,
  freshLives,
  orderPrompts,
  QUESTIONS,
  rivalCorrect,
  stepLives,
  type Lives,
  type Picture,
  type Prompt,
} from '../../lib/games/show'
import { askFirst, buzz, GameShell, sfx, useRecord, useSetting, type Phase } from './engine'

type Mode = 'clues' | 'rival'
type Reveal = { right: boolean; points: number; rival?: boolean; passed?: boolean }

const ROUND = 10
const REVEAL_MS = 2600

export default function ShowTool() {
  const [mode, setMode] = useSetting<Mode>('show', 'mode', 'clues')
  const [phase, setPhase] = useState<Phase>('ready')
  const [deck, setDeck] = useState<Prompt[]>(() => orderPrompts(CLUES, 1).slice(0, ROUND))
  const [index, setIndex] = useState(0)
  const [score, setScore] = useState(0)
  const [rights, setRights] = useState(0)
  const [lives, setLives] = useState<Lives>(freshLives)
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(0)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [rivalAt, setRivalAt] = useState(0)
  const { record, add } = useRecord('show')
  const rand = useRef(mulberry32(1))
  const clock = useRef({ start: 0, banked: 0 })
  const input = useRef<HTMLInputElement>(null)
  const nextBtn = useRef<HTMLButtonElement>(null)
  const clue = deck[index]
  const limit = CLUE_LIMIT_MS
  const asking = phase === 'playing' && !reveal

  const now = () => clock.current.banked + (clock.current.start ? performance.now() - clock.current.start : 0)

  const ask = (at: number, list: Prompt[]) => {
    setIndex(at)
    setText('')
    setWrong(0)
    setReveal(null)
    setElapsed(0)
    clock.current = { start: performance.now(), banked: 0 }
    setRivalAt(2500 + rand.current() * 9000)
    if (list[at]) window.setTimeout(() => input.current?.focus(), 20)
  }

  const start = () => {
    const seed = (Date.now() % 1_000_000) + 1
    rand.current = mulberry32(seed)
    const list = mode === 'clues' ? orderPrompts(CLUES, seed).slice(0, ROUND) : orderPrompts(QUESTIONS, seed)
    setDeck(list)
    setScore(0)
    setRights(0)
    setLives(freshLives())
    setPhase('playing')
    ask(0, list)
  }

  const settle = (right: boolean, passed = false) => {
    const ms = now()
    clock.current = { start: 0, banked: ms }
    setElapsed(ms)
    if (mode === 'clues') {
      const points = right ? clueScore(ms, limit) : 0
      setScore((value) => value + points)
      if (right) setRights((value) => value + 1)
      setReveal({ right, points, passed })
    } else {
      const rival = rivalCorrect(rand.current)
      const next = stepLives(lives, right, rival, deck.length)
      setLives(next)
      if (right) setRights((value) => value + 1)
      setReveal({ right, points: 0, rival, passed })
    }
    if (right) {
      sfx('coin')
    } else {
      sfx('error')
      buzz(90)
    }
  }

  const advance = () => {
    if (phase !== 'playing' || !reveal) return
    if (mode === 'rival' && lives.over) {
      add(lives.over === 'you' ? 'win' : lives.over === 'rival' ? 'loss' : 'draw')
      sfx(lives.over === 'you' ? 'win' : 'lose')
      setPhase(lives.over === 'you' ? 'won' : 'over')
      return
    }
    if (mode === 'clues' && index + 1 >= deck.length) {
      sfx('win')
      setPhase('won')
      return
    }
    ask(index + 1, deck)
  }

  // The clock, the rival's buzz, and the automatic step to the next clue.
  useEffect(() => {
    if (phase !== 'playing') return
    const id = window.setInterval(() => {
      if (reveal) return
      const ms = now()
      setElapsed(ms)
      if (ms >= limit) settle(false)
    }, 80)
    return () => window.clearInterval(id)
  })

  const advanceRef = useRef(advance)
  advanceRef.current = advance
  useEffect(() => {
    if (phase !== 'playing' || !reveal) return
    nextBtn.current?.focus()
    const id = window.setTimeout(
      () => advanceRef.current(),
      reveal.right && mode === 'clues' ? REVEAL_MS - 600 : REVEAL_MS,
    )
    return () => window.clearTimeout(id)
  }, [phase, reveal, mode])

  const rivalBuzzed = mode === 'rival' && asking && elapsed >= rivalAt
  const prevBuzz = useRef(false)
  useEffect(() => {
    if (rivalBuzzed && !prevBuzz.current) sfx('blip', 1.4)
    prevBuzz.current = rivalBuzzed
  }, [rivalBuzzed])

  const submit = () => {
    if (!asking || !clue || !text.trim()) return
    if (answerMatches(text, clue.answers)) {
      settle(true)
      return
    }
    sfx('error')
    setWrong((value) => value + 1)
    setText('')
  }

  const ratio = Math.min(1, elapsed / limit)
  const left = Math.max(0, Math.ceil((limit - elapsed) / 1000))
  const potential = clueScore(elapsed, limit)

  return (
    <GameShell
      id={mode === 'clues' ? 'show' : 'show.rival'}
      outcome={mode === 'clues' ? 'done' : lives.over === 'you' ? 'win' : lives.over === 'draw' ? 'draw' : 'loss'}
      title="Quick Clues"
      lede="Name the picture or answer the clue before the clock runs out. Keep guessing as often as you like; faster answers score more."
      phase={phase}
      score={mode === 'clues' ? score : undefined}
      bestMode={mode === 'clues' ? 'high' : 'none'}
      hud={
        mode === 'clues'
          ? [
              { label: 'Score', value: score, tone: 'accent' },
              { label: 'Clue', value: `${Math.min(index + 1, deck.length)}/${deck.length}` },
            ]
          : [
              { label: 'You', value: <Pips n={lives.you} />, tone: 'accent' },
              { label: 'Rival', value: <Pips n={lives.rival} /> },
              { label: 'Record', value: `${record.win}–${record.loss}` },
            ]
      }
      onStart={start}
      onRestart={start}
      onPause={() => {
        clock.current = { start: 0, banked: now() }
        setPhase('paused')
      }}
      onResume={() => {
        clock.current = { start: performance.now(), banked: clock.current.banked }
        setPhase('playing')
        window.setTimeout(() => input.current?.focus(), 20)
      }}
      intro={
        mode === 'clues' ? (
          <p>
            Ten clues, fifteen seconds each. Up to 10 points for an instant answer. Letters of the answer appear as time
            runs.
          </p>
        ) : (
          <p>You and a rival each have three lives. Miss a question and lose one. Last one with a life wins.</p>
        )
      }
      help={[['Enter', 'answer, or next clue']]}
      wonTitle={mode === 'clues' ? `${score} points` : 'You win'}
      overTitle={lives.over === 'draw' ? 'Draw' : 'The rival wins'}
      message={
        mode === 'clues'
          ? `${rights} of ${deck.length} right.`
          : `You answered ${lives.youRight}, the rival ${lives.rivalRight}.`
      }
      toolbar={
        <Segmented
          label="Round"
          value={mode}
          onChange={(value) =>
            askFirst(() => {
              setMode(value)
              setPhase('ready')
              setReveal(null)
            })
          }
          options={[
            { value: 'clues', label: 'Ten clues' },
            { value: 'rival', label: 'Versus rival' },
          ]}
        />
      }
      maxWidth={560}
    >
      <div className="party-stage show-stage">
        <div className="show-clock" aria-hidden="true">
          <span
            style={{ transform: `scaleX(${phase === 'ready' ? 1 : 1 - ratio})` }}
            data-low={ratio > 0.7 || undefined}
          />
        </div>
        <div className="show-top">
          <span className="show-time" data-low={ratio > 0.7 || undefined}>
            {phase === 'ready' ? '15' : left}s
          </span>
          {mode === 'clues' ? (
            <span className="party-dim">{asking ? `${potential} pts` : '\u00a0'}</span>
          ) : (
            <span className="show-rival" data-on={rivalBuzzed || undefined}>
              {rivalBuzzed ? 'Rival has answered' : 'Rival is thinking'}
            </span>
          )}
        </div>
        {phase === 'ready' || !clue ? (
          <div className="show-card">
            <PictureMark id="star" />
          </div>
        ) : (
          <div className="show-card" key={index}>
            {clue.picture ? <PictureMark id={clue.picture} /> : null}
            <p className={clue.picture ? 'show-prompt is-small' : 'show-prompt'}>{clue.prompt}</p>
          </div>
        )}
        {reveal && clue ? (
          <div className="show-reveal" data-right={reveal.right || undefined} role="status">
            <strong>{clue.answers[0]}</strong>
            <span>
              {mode === 'clues'
                ? reveal.right
                  ? `+${reveal.points} points`
                  : reveal.passed
                    ? 'Passed'
                    : 'Time'
                : `${reveal.right ? 'You got it' : 'You missed'} · ${reveal.rival ? 'rival got it' : 'rival missed'}`}
            </span>
            <button ref={nextBtn} type="button" className="btn btn-sm" onClick={advance}>
              Next
            </button>
            <i
              className="show-next"
              style={{ animationDuration: `${reveal.right && mode === 'clues' ? REVEAL_MS - 600 : REVEAL_MS}ms` }}
            />
          </div>
        ) : (
          <>
            <p className="show-hint" aria-label="Hint">
              {asking && clue ? clueHint(clue.answers[0], ratio) : '\u00a0'}
            </p>
            <form
              className="show-form"
              onSubmit={(event) => {
                event.preventDefault()
                submit()
              }}
            >
              <input
                ref={input}
                className="text-input"
                data-shake={wrong ? (wrong % 2 ? 'a' : 'b') : undefined}
                value={text}
                disabled={!asking}
                placeholder={asking ? 'Your answer' : ''}
                aria-label="Answer"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && phase === 'playing') {
                    event.preventDefault()
                    clock.current = { start: 0, banked: now() }
                    setPhase('paused')
                  }
                }}
              />
              <button type="submit" className="btn btn-primary" disabled={!asking}>
                Answer
              </button>
              <button type="button" className="btn" disabled={!asking} onClick={() => settle(false, true)}>
                Pass
              </button>
            </form>
            <p className="show-note" aria-live="polite">
              {wrong && asking ? 'Not quite — keep guessing' : '\u00a0'}
            </p>
          </>
        )}
      </div>
    </GameShell>
  )
}

function Pips({ n }: { n: number }) {
  return (
    <span className="bomb-hearts" aria-label={`${n} ${n === 1 ? 'life' : 'lives'}`}>
      {Array.from({ length: 3 }, (_, index) => (
        <span key={index} data-on={index < n || undefined} />
      ))}
    </span>
  )
}

function PictureMark({ id }: { id: Picture }) {
  return (
    <svg className="show-picture" viewBox="0 0 140 140" role="img" aria-label="Picture clue">
      <defs>
        <radialGradient id="show-bg" cx="50%" cy="40%" r="70%">
          <stop offset="0" stopColor="#2a2f20" />
          <stop offset="1" stopColor="#181a12" />
        </radialGradient>
      </defs>
      <rect width="140" height="140" rx="20" fill="url(#show-bg)" />
      <PictureShape id={id} />
    </svg>
  )
}

const INK = '#12140e'

function PictureShape({ id }: { id: Picture }) {
  switch (id) {
    case 'sun':
      return (
        <g>
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i * Math.PI) / 6
            return (
              <line
                key={i}
                x1={70 + Math.cos(a) * 34}
                y1={70 + Math.sin(a) * 34}
                x2={70 + Math.cos(a) * 48}
                y2={70 + Math.sin(a) * 48}
                stroke="#ffd54a"
                strokeWidth="6"
                strokeLinecap="round"
              />
            )
          })}
          <circle cx="70" cy="70" r="26" fill="#ffd54a" />
          <circle cx="62" cy="64" r="8" fill="#fff3b0" opacity="0.7" />
        </g>
      )
    case 'house':
      return (
        <g>
          <rect x="36" y="62" width="68" height="48" rx="3" fill="#f4f1e4" />
          <path d="M28 66 L70 30 L112 66 Z" fill="#ff6b5b" strokeLinejoin="round" />
          <rect x="62" y="80" width="18" height="30" rx="2" fill="#8a5a3b" />
          <rect x="44" y="72" width="14" height="14" rx="2" fill="#67e8f9" />
          <rect x="88" y="34" width="10" height="20" fill="#c74b3f" />
        </g>
      )
    case 'boat':
      return (
        <g>
          <path
            d="M20 112 Q45 104 70 112 T120 112"
            stroke="#60a5fa"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M28 86 L112 86 L98 106 L42 106 Z" fill="#ff9f43" />
          <rect x="68" y="30" width="4" height="56" fill="#f4f1e4" />
          <path d="M74 32 L104 80 L74 80 Z" fill="#f4f1e4" />
          <path d="M66 40 L42 80 L66 80 Z" fill="#c9f150" />
        </g>
      )
    case 'tree':
      return (
        <g>
          <rect x="62" y="82" width="16" height="34" rx="3" fill="#8a5a3b" />
          <circle cx="70" cy="58" r="30" fill="#4ade80" />
          <circle cx="50" cy="72" r="18" fill="#3bbf6b" />
          <circle cx="90" cy="72" r="18" fill="#3bbf6b" />
          <circle cx="60" cy="50" r="9" fill="#86efac" opacity="0.6" />
        </g>
      )
    case 'moon':
      return (
        <g>
          <circle cx="36" cy="34" r="2" fill="#f4f1e4" />
          <circle cx="108" cy="104" r="2.5" fill="#f4f1e4" />
          <circle cx="110" cy="40" r="1.5" fill="#f4f1e4" />
          <path d="M84 26 A44 44 0 1 0 84 114 A34 34 0 1 1 84 26 Z" fill="#ffe9a3" />
          <circle cx="56" cy="88" r="5" fill="#e8cf7c" />
          <circle cx="48" cy="60" r="3.5" fill="#e8cf7c" />
        </g>
      )
    case 'key':
      return (
        <g fill="#ffd54a">
          <circle cx="46" cy="58" r="22" />
          <circle cx="46" cy="58" r="9" fill="url(#show-bg)" />
          <rect x="62" y="52" width="52" height="12" rx="4" transform="rotate(35 62 58)" />
          <rect x="92" y="78" width="8" height="16" rx="2" transform="rotate(35 92 78)" />
          <rect x="102" y="86" width="8" height="12" rx="2" transform="rotate(35 102 86)" />
        </g>
      )
    case 'star':
      return (
        <g>
          <polygon
            points="70,20 83,53 118,55 90,77 100,112 70,92 40,112 50,77 22,55 57,53"
            fill="#ffd54a"
            stroke="#ffb020"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <circle cx="62" cy="62" r="3.5" fill={INK} />
          <circle cx="78" cy="62" r="3.5" fill={INK} />
          <path d="M62 74 Q70 81 78 74" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      )
    case 'cloud':
      return (
        <g>
          <g fill="#f4f1e4">
            <circle cx="52" cy="74" r="20" />
            <circle cx="78" cy="64" r="26" />
            <circle cx="98" cy="80" r="16" />
            <rect x="40" y="76" width="64" height="20" rx="10" />
          </g>
          <g stroke="#60a5fa" strokeWidth="4" strokeLinecap="round">
            <line x1="54" y1="104" x2="50" y2="114" />
            <line x1="72" y1="104" x2="68" y2="116" />
            <line x1="90" y1="104" x2="86" y2="114" />
          </g>
        </g>
      )
    case 'cup':
      return (
        <g>
          <path
            d="M58 30 Q52 38 58 46 M72 26 Q66 36 72 46"
            stroke="#9a9c8a"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M96 64 H104 A14 14 0 0 1 104 92 H94" stroke="#f472b6" strokeWidth="7" fill="none" />
          <path d="M36 54 H100 L94 104 Q93 112 85 112 H51 Q43 112 42 104 Z" fill="#f472b6" />
          <rect x="36" y="52" width="64" height="8" rx="4" fill="#f9a8d4" />
        </g>
      )
    case 'fish':
      return (
        <g>
          <path d="M98 70 L124 50 L120 70 L124 90 Z" fill="#ff9f43" />
          <ellipse cx="66" cy="70" rx="40" ry="26" fill="#ff9f43" />
          <path d="M60 46 Q74 36 84 48" fill="#ffb366" />
          <path d="M78 52 Q86 70 78 88" stroke="#e07f24" strokeWidth="3" fill="none" />
          <circle cx="44" cy="64" r="6" fill="#fff" />
          <circle cx="43" cy="64" r="3" fill={INK} />
        </g>
      )
    case 'apple':
      return (
        <g>
          <path d="M70 46 Q72 30 84 24" stroke="#8a5a3b" strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M74 36 Q92 24 100 36 Q88 46 74 36 Z" fill="#4ade80" />
          <path
            d="M70 50 C56 38 28 44 30 74 C32 100 52 118 70 108 C88 118 108 100 110 74 C112 44 84 38 70 50 Z"
            fill="#ff6b5b"
          />
          <ellipse cx="50" cy="66" rx="6" ry="10" fill="#ffb0a6" opacity="0.6" />
        </g>
      )
    case 'umbrella':
      return (
        <g>
          <path
            d="M70 60 V104 Q70 114 80 114 Q88 114 88 106"
            stroke="#f4f1e4"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M20 66 Q70 6 120 66 Q109 58 95 66 Q82 58 70 66 Q58 58 45 66 Q31 58 20 66 Z" fill="#b794f6" />
          <path d="M70 22 Q58 40 45 66 M70 22 Q82 40 95 66" stroke="#8f6bd6" strokeWidth="3" fill="none" />
        </g>
      )
    case 'rocket':
      return (
        <g>
          <path d="M60 96 Q70 126 80 96 Z" fill="#ff9f43" />
          <path d="M64 96 Q70 114 76 96 Z" fill="#ffd54a" />
          <path d="M52 78 L38 100 L56 94 Z M88 78 L102 100 L84 94 Z" fill="#ff6b5b" />
          <path d="M70 18 Q96 44 88 96 H52 Q44 44 70 18 Z" fill="#f4f1e4" />
          <circle cx="70" cy="58" r="10" fill="#60a5fa" stroke="#9a9c8a" strokeWidth="3" />
        </g>
      )
    case 'anchor':
      return (
        <g stroke="#67e8f9" strokeWidth="8" fill="none" strokeLinecap="round">
          <circle cx="70" cy="32" r="9" />
          <line x1="70" y1="42" x2="70" y2="112" />
          <line x1="52" y1="56" x2="88" y2="56" />
          <path d="M30 84 Q38 112 70 112 Q102 112 110 84" />
          <path d="M24 92 L30 82 L40 88 M116 92 L110 82 L100 88" strokeWidth="6" />
        </g>
      )
    case 'mushroom':
      return (
        <g>
          <path d="M58 74 H82 L86 112 Q70 118 54 112 Z" fill="#f4f1e4" />
          <path d="M22 76 Q22 30 70 28 Q118 30 118 76 Z" fill="#ff6b5b" />
          <circle cx="50" cy="52" r="8" fill="#fff" />
          <circle cx="78" cy="42" r="6" fill="#fff" />
          <circle cx="96" cy="62" r="7" fill="#fff" />
          <circle cx="66" cy="64" r="4" fill="#fff" />
        </g>
      )
    case 'bell':
    default:
      return (
        <g>
          <path d="M70 22 V30" stroke="#ffd54a" strokeWidth="6" strokeLinecap="round" />
          <path d="M70 30 Q44 30 42 64 Q40 90 28 98 H112 Q100 90 98 64 Q96 30 70 30 Z" fill="#ffd54a" />
          <rect x="24" y="96" width="92" height="10" rx="5" fill="#f0b429" />
          <circle cx="70" cy="114" r="8" fill="#f0b429" />
          <path
            d="M54 46 Q50 60 52 76"
            stroke="#fff3b0"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
            opacity="0.7"
          />
        </g>
      )
  }
}
