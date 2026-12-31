import { useEffect, useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  BONUS_LETTERS,
  freshFuse,
  FUSE_WORDS,
  fuseWinner,
  levelPools,
  smallPool,
  stepFuse,
  submitFuse,
  unpackWords,
  type Fuse,
  type FuseLevel,
} from '../../lib/games/fuse'
import {
  askFirst,
  circle,
  GameShell,
  PAL,
  Particles,
  Popups,
  roundRect,
  sfx,
  buzz,
  Shake,
  StageFlash,
  text,
  useAfterglow,
  useCanvas,
  useLoop,
  useSetting,
  type Phase,
} from './engine'

const W = 520
const H = 300
const BX = 260
const BY = 140
const BR = 58

type Dict = { has: (word: string) => boolean; words: string[]; pools: Record<FuseLevel, string[]> }
type Players = '1' | '2' | '3' | '4'

let dictPromise: Promise<Dict> | null = null

/** The full word list is a separate chunk, fetched the first time the game opens. */
function loadDict(): Promise<Dict> {
  dictPromise ??= import('../../lib/games/fuseDict').then((mod) => {
    const words = unpackWords(mod.default)
    const set = new Set(words)
    for (const word of FUSE_WORDS) set.add(word)
    return { has: (word: string) => set.has(word), words, pools: levelPools(words) }
  })
  return dictPromise
}

const NAMES = ['Player 1', 'Player 2', 'Player 3', 'Player 4']
const SEATS = [PAL.lime, PAL.cyan, PAL.orange, PAL.pink]

export default function FuseTool() {
  const [level, setLevel] = useSetting<FuseLevel>('fuse', 'level', 'normal')
  const [count, setCount] = useSetting<Players>('fuse', 'players', '1')
  const players = Number(count)
  const [dict, setDict] = useState<Dict | null>(null)
  const [failed, setFailed] = useState(false)
  const [phase, setPhase] = useState<Phase>('ready')
  const [view, setView] = useState<Fuse>(() => freshFuse(1, { level }))
  const [typed, setTyped] = useState('')
  const [shake, setShakeKey] = useState(0)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Fuse>(view)
  const typedRef = useRef('')
  typedRef.current = typed
  const hold = useRef(0)
  const lastTick = useRef(0)
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    flash: new StageFlash(),
    t: 0,
  })
  const input = useRef<HTMLInputElement>(null)
  const { ref, get } = useCanvas(W, H)

  useEffect(() => {
    let live = true
    loadDict()
      .then((value) => live && setDict(value))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [])

  const fresh = () => {
    const seed = (Date.now() % 1_000_000) + 1
    const pool = dict?.pools[level] ?? smallPool(level)
    return freshFuse(seed, { level, pool, players: NAMES.slice(0, players) })
  }

  const sync = (next: Fuse) => {
    game.current = next
    setView(next)
  }

  const begin = () => {
    const next = fresh()
    fx.current.particles.clear()
    fx.current.popups.clear()
    hold.current = 0
    sync(next)
    setTyped('')
    setPhase('playing')
    window.setTimeout(() => input.current?.focus(), 30)
  }

  const finish = (next: Fuse) => {
    if (players > 1 && fuseWinner(next) >= 0) {
      sfx('win')
      setPhase('won')
    } else {
      sfx('lose')
      setPhase('over')
    }
  }

  const update = () => {
    const f = fx.current
    f.particles.step()
    f.popups.step()
    f.shake.step()
    f.t += 1
    f.flash.step()
    if (phaseRef.current !== 'playing') return
    if (hold.current > 0) {
      hold.current -= 1
      if (hold.current === 0) input.current?.focus()
      return
    }
    const state = game.current
    // Sparks fly off the burning end of the fuse.
    const tip = fuseTip(state.time / state.fuse)
    if (f.t % 2 === 0)
      f.particles.burst(tip.x, tip.y, {
        color: [PAL.yellow, PAL.orange, PAL.white],
        count: 2,
        speed: 1.6,
        life: 18,
        size: 2.4,
        gravity: 0.05,
      })
    const next = stepFuse(state, 1000 / 60, dict?.words)
    const secs = Math.ceil(next.time / 1000)
    const fast = next.time < 3000
    const beat = fast ? Math.floor(next.time / 250) : secs
    if (beat !== lastTick.current && next.time > 0) {
      lastTick.current = beat
      sfx('tick', fast ? 1.4 : 1)
    }
    if (next.last !== state.last && next.last?.kind === 'miss') {
      f.particles.burst(BX, BY, {
        color: [PAL.orange, PAL.yellow, PAL.red, PAL.ink],
        count: 60,
        speed: 6,
        life: 46,
        size: 4,
      })
      f.shake.add(14)
      f.flash.add(14)
      sfx('boom')
      buzz(120)
      setTyped('')
      if (next.dead) {
        sync(next)
        finish(next)
        return
      }
      hold.current = 70
    }
    game.current = next
    if (next.turn !== view.turn || next.prompt !== view.prompt || next.players !== view.players) setView(next)
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const f = fx.current
    f.shake.apply(ctx)
    const glow = ctx.createRadialGradient(BX, BY, 10, BX, BY, 300)
    glow.addColorStop(0, '#262b1b')
    glow.addColorStop(1, PAL.bg)
    ctx.fillStyle = glow
    ctx.fillRect(-20, -20, W + 40, H + 40)

    // Bonus letters for the player on turn.
    const seat = state.players[state.turn]
    const tile = 20
    const gap = 3
    const row = BONUS_LETTERS.length * (tile + gap) - gap
    BONUS_LETTERS.forEach((letter, index) => {
      const x = (W - row) / 2 + index * (tile + gap)
      const got = seat?.letters.includes(letter)
      roundRect(ctx, x, 12, tile, tile, 5)
      ctx.fillStyle = got ? 'rgba(201,241,80,0.22)' : 'rgba(255,255,255,0.04)'
      ctx.fill()
      text(ctx, letter.toUpperCase(), x + tile / 2, 22.5, { size: 11, color: got ? PAL.lime : PAL.faint, weight: 800 })
    })

    const exploding = hold.current > 0 || (phaseRef.current !== 'playing' && state.last?.kind === 'miss' && state.dead)
    const ratio = exploding ? 0 : Math.max(0, state.time / state.fuse)
    if (!exploding) drawBomb(ctx, ratio, f.t)
    else {
      circle(ctx, BX, BY, BR * 0.9, 'rgba(255,159,67,0.08)')
      const miss = state.last?.kind === 'miss' ? state.last : null
      if (miss) {
        text(ctx, miss.prompt.toUpperCase(), BX, BY - 14, { size: 30, color: PAL.red, weight: 900 })
        text(ctx, miss.example ? `e.g. ${miss.example}` : 'Boom', BX, BY + 22, {
          size: 15,
          color: PAL.dim,
          weight: 650,
        })
      }
    }
    if (!exploding) text(ctx, state.prompt.toUpperCase(), BX, BY + 6, { size: 34, color: PAL.white, weight: 900 })

    // The word being typed, with the syllable picked out.
    const word = typedRef.current.toLowerCase()
    const at = word.indexOf(state.prompt)
    if (word && !exploding) {
      ctx.font = `800 26px 'Inter Variable', Inter, system-ui, sans-serif`
      const total = ctx.measureText(word.toUpperCase()).width
      let x = BX - total / 2
      for (let i = 0; i < word.length; i += 1) {
        const ch = word[i].toUpperCase()
        const inside = at >= 0 && i >= at && i < at + state.prompt.length
        const w = ctx.measureText(ch).width
        text(ctx, ch, x + w / 2, 236, { size: 26, color: inside ? PAL.lime : PAL.ink, weight: 800 })
        x += w
      }
    } else if (!exploding && phaseRef.current === 'playing') {
      text(ctx, `Type a word containing ${state.prompt.toUpperCase()}`, BX, 262, {
        size: 14,
        color: PAL.faint,
        weight: 650,
      })
    }

    // Seats for pass and play.
    if (state.players.length > 1) {
      const span = W / state.players.length
      state.players.forEach((player, index) => {
        const cx = span * index + span / 2
        const on = index === state.turn && phaseRef.current === 'playing'
        const out = player.lives <= 0
        if (on) {
          roundRect(ctx, cx - span / 2 + 8, 256, span - 16, 38, 10)
          ctx.fillStyle = 'rgba(255,255,255,0.06)'
          ctx.fill()
        }
        text(ctx, player.name, cx, 267, { size: 12, color: out ? PAL.faint : on ? SEATS[index] : PAL.dim, weight: 750 })
        const hearts = Math.max(player.lives, 3)
        for (let h = 0; h < hearts; h += 1) {
          heart(ctx, cx - (hearts - 1) * 7 + h * 14, 283, 5, h < player.lives ? PAL.red : 'rgba(255,255,255,0.12)')
        }
      })
    }

    f.particles.draw(ctx)
    f.popups.draw(ctx)
    f.shake.restore(ctx)
    f.flash.draw(ctx, W, H, '255,200,120', 0.35)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)
  useEffect(() => {
    render()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, view, dict])

  const send = () => {
    if (phaseRef.current !== 'playing' || hold.current > 0) return
    const state = game.current
    const word = typedRef.current
    if (!word.trim()) return
    const next = submitFuse(state, word, dict?.has)
    if (next.score === state.score) {
      sfx('error')
      setShakeKey((n) => n + 1)
      sync(next)
      return
    }
    const f = fx.current
    const hit = next.last?.kind === 'hit' ? next.last : null
    f.particles.burst(BX, 236, { color: [PAL.lime, PAL.yellow, PAL.green], count: 22, speed: 3 })
    f.popups.add(BX, 206, `+${hit?.word.length ?? 1}`, PAL.lime, 16)
    sfx(hit?.bonus ? 'power' : 'coin', 1 + Math.min(0.5, word.length / 30))
    if (hit?.bonus) f.popups.add(BX, BY - BR - 20, 'Extra life', PAL.pink, 18)
    lastTick.current = -1
    setTyped('')
    sync(next)
  }

  const solo = players === 1
  const me = view.players[0]
  const winner = fuseWinner(view)
  const turnName = view.players[view.turn]?.name ?? ''

  return (
    <GameShell
      id="fuse"
      title="Short Fuse"
      lede="Type a word that contains the letters on the bomb before the fuse burns down. Use every letter in the strip for an extra life."
      phase={phase}
      score={solo ? view.score : undefined}
      bestMode={solo ? 'high' : 'none'}
      hud={
        solo
          ? [
              { label: 'Words', value: view.score, tone: 'accent' },
              { label: 'Lives', value: <Hearts n={me?.lives ?? 0} /> },
            ]
          : [
              { label: 'Turn', value: phase === 'playing' ? turnName : '—', tone: 'accent' },
              { label: 'Words', value: view.score },
            ]
      }
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => {
        setPhase('playing')
        window.setTimeout(() => input.current?.focus(), 30)
      }}
      intro={
        <p>
          {solo
            ? 'Each word resets the fuse, and the fuse gets shorter as you go. Three lives.'
            : 'Pass the device. Each player types a word on their turn; the bomb moves on after a word or a blast. Last player standing wins.'}
          {!dict && !failed ? ' Loading the dictionary…' : ''}
        </p>
      }
      help={[['Enter', 'play the word']]}
      overTitle="Boom"
      wonTitle={winner >= 0 ? `${view.players[winner].name} wins` : 'Game over'}
      message={
        phase === 'won'
          ? `${view.players[winner]?.words ?? 0} words, with ${view.players[winner]?.lives ?? 0} ${view.players[winner]?.lives === 1 ? 'life' : 'lives'} left.`
          : view.last?.kind === 'miss'
            ? `Nothing for ${view.last.prompt.toUpperCase()} in time${view.last.example ? ` — ${view.last.example} would have worked` : ''}.`
            : 'The fuse ran out.'
      }
      toolbar={
        <>
          <Segmented
            label="Fuse"
            value={level}
            onChange={(value) =>
              askFirst(() => {
                setLevel(value)
                setPhase('ready')
              })
            }
            options={[
              { value: 'easy', label: 'Long' },
              { value: 'normal', label: 'Normal' },
              { value: 'hard', label: 'Short' },
            ]}
          />
          <Segmented
            label="Players"
            value={count}
            onChange={(value) =>
              askFirst(() => {
                setCount(value)
                setPhase('ready')
              })
            }
            options={[
              { value: '1', label: 'Solo' },
              { value: '2', label: '2' },
              { value: '3', label: '3' },
              { value: '4', label: '4' },
            ]}
          />
        </>
      }
      maxWidth={W}
    >
      <div className="bomb-stage">
        <canvas
          ref={ref}
          className="bomb-canvas"
          role="img"
          aria-label={`Bomb with the letters ${view.prompt.toUpperCase()}. ${Math.ceil(view.time / 1000)} seconds left.`}
        />
        <form
          className="bomb-form"
          onSubmit={(event) => {
            event.preventDefault()
            send()
          }}
        >
          <input
            ref={input}
            className="text-input bomb-input"
            data-shake={shake ? (shake % 2 ? 'a' : 'b') : undefined}
            value={typed}
            aria-label={solo ? 'Your word' : `${turnName}'s word`}
            placeholder={phase === 'playing' ? (solo ? 'Type a word' : `${turnName}, type a word`) : ''}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="send"
            disabled={phase !== 'playing'}
            onChange={(event) => setTyped(event.target.value.replace(/[^a-zA-Z]/g, '').slice(0, 24))}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && phaseRef.current === 'playing') {
                event.preventDefault()
                setPhase('paused')
              }
            }}
          />
          <button type="submit" className="btn btn-primary" disabled={phase !== 'playing'}>
            Play
          </button>
        </form>
        <p className="bomb-note" aria-live="polite">
          {view.note || (failed ? 'Using the short word list.' : dict ? '\u00a0' : 'Loading the dictionary…')}
        </p>
      </div>
    </GameShell>
  )
}

function Hearts({ n }: { n: number }) {
  return (
    <span className="bomb-hearts" aria-label={`${n} ${n === 1 ? 'life' : 'lives'}`}>
      {Array.from({ length: Math.max(3, n) }, (_, index) => (
        <span key={index} data-on={index < n || undefined} />
      ))}
    </span>
  )
}

function fuseTip(ratio: number) {
  // The fuse is a curve from the bomb's cap up and to the right; it burns from the tip.
  const t = Math.max(0, Math.min(1, ratio))
  const sx = BX + BR * 0.55
  const sy = BY - BR * 0.85
  return { x: sx + 70 * t + Math.sin(t * 3) * 6, y: sy - 46 * Math.sin(t * 2.2) + t * 8 }
}

function drawBomb(ctx: CanvasRenderingContext2D, ratio: number, t: number) {
  const urgent = ratio < 0.3
  const pulse = urgent ? 1 + Math.sin(t / (ratio < 0.12 ? 2 : 4)) * 0.035 : 1
  const r = BR * pulse
  // Fuse rope.
  ctx.strokeStyle = '#b89a6a'
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.beginPath()
  const steps = 24
  for (let i = 0; i <= steps; i += 1) {
    const p = fuseTip((i / steps) * ratio)
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()
  const tip = fuseTip(ratio)
  circle(ctx, tip.x, tip.y, 7 + Math.sin(t / 2) * 2, 'rgba(255,213,74,0.35)')
  circle(ctx, tip.x, tip.y, 3.5, PAL.white)
  // Cap.
  ctx.fillStyle = '#3a3f33'
  ctx.save()
  ctx.translate(BX + r * 0.5, BY - r * 0.78)
  ctx.rotate(0.6)
  roundRect(ctx, -11, -8, 22, 16, 3)
  ctx.fill()
  ctx.restore()
  // Body with a soft highlight; it warms up as time runs out.
  const heat = urgent ? (0.3 - ratio) / 0.3 : 0
  const body = ctx.createRadialGradient(BX - r * 0.35, BY - r * 0.4, r * 0.1, BX, BY, r)
  body.addColorStop(0, `rgb(${90 + heat * 120}, ${92 + heat * 10}, ${86})`)
  body.addColorStop(1, `rgb(${22 + heat * 60}, ${24}, ${20})`)
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(BX, BY, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = urgent ? `rgba(255,107,91,${0.4 + heat * 0.5})` : 'rgba(255,255,255,0.08)'
  ctx.lineWidth = 2
  ctx.stroke()
  // Time ring.
  ctx.strokeStyle = urgent ? PAL.red : PAL.lime
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(BX, BY, r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
  ctx.stroke()
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y + s)
  ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.7, y - s * 1.4, x, y - s * 0.45)
  ctx.bezierCurveTo(x + s * 0.7, y - s * 1.4, x + s * 1.6, y - s * 0.2, x, y + s)
  ctx.fill()
}
