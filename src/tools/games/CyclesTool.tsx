import { useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  aiDirection,
  CYC_H,
  CYC_W,
  freshCycles,
  opposite,
  STEP,
  stepCycles,
  type Cell,
  type Cycles,
  type Dir,
  type Skill,
} from '../../lib/games/cycles'
import {
  askFirst,
  DPad,
  GameShell,
  PAL,
  Particles,
  Shake,
  sfx,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useKeys,
  useLoop,
  useRecord,
  useSetting,
  useSwipe,
  type Phase,
  usePrompt,
  useSafeColours,
} from './engine'
import { gamePrefs } from './engine/gamePrefs'

const CELL = 10
const W = CYC_W * CELL
const H = CYC_H * CELL
const TO_WIN = 3
const COUNT = 150

type Mode = 'duel' | 'pack' | 'friend'
type Speed = 'slow' | 'normal' | 'fast'
const FRAMES: Record<Speed, number> = { slow: 6, normal: 4, fast: 3 }

const P1: Record<string, Dir> = { w: 'up', W: 'up', s: 'down', S: 'down', a: 'left', A: 'left', d: 'right', D: 'right' }
const P2: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }

type Stage = { kind: 'count' | 'ride' | 'end'; left: number }
type Ghost = { pts: Cell[]; color: string; life: number }

/** Blue, orange, pink and yellow stay apart for colour-blind players. */
const SAFE = ['#56b4e9', '#e69f00', '#e38fbf', '#f0e442']

function colourOf(id: number, mode: Mode) {
  if (gamePrefs().colours === 'safe') return SAFE[id % SAFE.length]
  if (id === 0) return PAL.lime
  if (id === 1) return mode === 'friend' ? PAL.cyan : PAL.red
  return id === 2 ? PAL.purple : PAL.orange
}

function nameOf(id: number, mode: Mode) {
  if (mode === 'friend') return id === 0 ? 'Player 1' : 'Player 2'
  return id === 0 ? 'You' : 'CPU'
}

export default function CyclesTool() {
  const say = usePrompt()
  const safe = useSafeColours()
  const [mode, setMode] = useSetting<Mode>('cycles', 'mode', 'duel')
  const [skill, setSkill] = useSetting<Skill>('cycles', 'skill', 'normal')
  const [speed, setSpeed] = useSetting<Speed>('cycles', 'speed', 'normal')
  const [phase, setPhase] = useState<Phase>('ready')
  const [wins, setWins] = useState<[number, number]>([0, 0])
  const [round, setRound] = useState(1)
  const [result, setResult] = useState('')
  const { record, add } = useRecord(`cycles.${mode}`)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const bikes = mode === 'pack' ? 4 : 2
  const humans = mode === 'friend' ? 2 : 1
  const game = useRef<Cycles>(freshCycles(bikes, humans))
  const stage = useRef<Stage>({ kind: 'count', left: COUNT })
  const queues = useRef<Dir[][]>([[], []])
  const tally = useRef<[number, number]>([0, 0])
  const fx = useRef({
    particles: new Particles(),
    shake: new Shake(),
    frame: 0,
    since: 0,
    ghosts: [] as Ghost[],
    note: '',
  })
  const { ref, get } = useCanvas(W, H)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const queue = (who: number, dir: Dir) => {
    if (phaseRef.current !== 'playing') return
    const q = queues.current[who]
    const bike = game.current.bikes[who]
    if (!bike) return
    const last = q[q.length - 1] ?? bike.dir
    if (dir === last || opposite(last, dir) || q.length >= 2) return
    q.push(dir)
  }

  useKeys((key) => {
    if (mode === 'friend') {
      if (P1[key]) queue(0, P1[key])
      else if (P2[key]) queue(1, P2[key])
      else return false
      return true
    }
    const dir = P1[key] ?? P2[key]
    if (!dir) return false
    queue(0, dir)
    return true
  }, phase === 'playing')

  useSwipe(canvasRef, (dir) => queue(0, dir), undefined, phase === 'playing')

  const newRound = () => {
    game.current = freshCycles(bikes, humans)
    stage.current = { kind: 'count', left: COUNT }
    queues.current = [[], []]
    fx.current.ghosts = []
    fx.current.since = 0
    fx.current.note = ''
  }

  const update = () => {
    const f = fx.current
    f.frame += 1
    f.particles.step()
    f.shake.step()
    for (const g of f.ghosts) g.life -= 1
    f.ghosts = f.ghosts.filter((g) => g.life > 0)
    if (phaseRef.current !== 'playing') return
    const st = stage.current
    if (st.kind === 'count') {
      st.left -= 1
      if (st.left > 0 && st.left % 50 === 0) sfx('tick')
      if (st.left <= 0) {
        st.kind = 'ride'
        f.since = 0
        sfx('start')
      }
      return
    }
    if (st.kind === 'end') {
      st.left -= 1
      if (st.left <= 0) {
        const [a, b] = tally.current
        if (a >= TO_WIN || b >= TO_WIN) {
          const youWon = a >= TO_WIN
          if (mode !== 'friend') add(youWon ? 'win' : 'loss')
          setResult(
            mode === 'friend'
              ? `${youWon ? 'Player 1' : 'Player 2'} takes the match ${Math.max(a, b)}–${Math.min(a, b)}.`
              : youWon
                ? `You took the match ${a}–${b}.`
                : `The computer took the match ${b}–${a}.`,
          )
          sfx(youWon || mode === 'friend' ? 'win' : 'lose')
          setPhase(youWon || mode === 'friend' ? 'won' : 'over')
        } else {
          setRound((r) => r + 1)
          newRound()
        }
      }
      return
    }
    f.since += 1
    if (f.since < FRAMES[speed]) return
    f.since = 0
    const g = game.current
    const rand = Math.random
    const turns = g.bikes.map((bike, i) => {
      if (!bike.alive) return null
      if (bike.human) return queues.current[i]?.shift() ?? null
      return aiDirection(g, i, skill, rand)
    })
    const next = stepCycles(g, turns)
    game.current = next
    for (const e of next.events) {
      if (e.type === 'turn' && next.bikes[e.id].human) sfx('move', 1.3)
      if (e.type === 'crash') {
        const before = g.bikes[e.id]
        const color = colourOf(e.id, mode)
        f.ghosts.push({ pts: [...before.path, { x: before.x, y: before.y }], color, life: 50 })
        const cx = (before.x + 0.5) * CELL
        const cy = (before.y + 0.5) * CELL
        f.particles.burst(cx, cy, { color: [color, PAL.white], count: 34, speed: 4, life: 36 })
        f.shake.add(next.bikes[e.id].human ? 10 : 5)
        sfx(next.bikes[e.id].human ? 'boom' : 'hit')
      }
    }
    if (next.over) {
      const w = next.winner
      const t = tally.current
      if (w === 0) t[0] += 1
      else if (w > 0) t[1] += 1
      setWins([t[0], t[1]])
      f.note =
        w < 0
          ? 'Draw'
          : mode === 'friend'
            ? `${nameOf(w, mode)} wins the round`
            : w === 0
              ? 'Round to you'
              : 'Round to the computer'
      if (w === 0 || mode === 'friend') sfx('score')
      stage.current = { kind: 'end', left: 110 }
    }
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const g = game.current
    const f = fx.current
    const st = stage.current
    f.shake.apply(ctx)
    ctx.fillStyle = '#0b0d0a'
    ctx.fillRect(-20, -20, W + 40, H + 40)
    ctx.strokeStyle = 'rgba(103,232,249,0.07)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 0; x <= CYC_W; x += 4) {
      ctx.moveTo(x * CELL + 0.5, 0)
      ctx.lineTo(x * CELL + 0.5, H)
    }
    for (let y = 0; y <= CYC_H; y += 4) {
      ctx.moveTo(0, y * CELL + 0.5)
      ctx.lineTo(W, y * CELL + 0.5)
    }
    ctx.stroke()
    ctx.strokeStyle = 'rgba(103,232,249,0.35)'
    ctx.lineWidth = 2
    ctx.strokeRect(1, 1, W - 2, H - 2)

    const frac = st.kind === 'ride' ? Math.min(1, (f.since + 1) / FRAMES[speed]) : 0
    const trail = (pts: Cell[], color: string, alpha: number) => {
      if (!pts.length) return
      ctx.globalAlpha = alpha
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      for (const [width, a] of [
        [CELL * 0.9, 0.18],
        [CELL * 0.42, 1],
      ] as const) {
        ctx.strokeStyle = color
        ctx.globalAlpha = alpha * a
        ctx.lineWidth = width
        ctx.beginPath()
        pts.forEach((p, i) => {
          const x = (p.x + 0.5) * CELL
          const y = (p.y + 0.5) * CELL
          if (i) ctx.lineTo(x, y)
          else ctx.moveTo(x, y)
        })
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
    for (const ghost of f.ghosts) trail(ghost.pts, ghost.color, ghost.life / 50)
    for (const bike of g.bikes) {
      if (!bike.alive) continue
      const color = colourOf(bike.id, mode)
      const head = { x: bike.x + STEP[bike.dir].x * frac, y: bike.y + STEP[bike.dir].y * frac }
      trail([...bike.path, head], color, 1)
      const hx = (head.x + 0.5) * CELL
      const hy = (head.y + 0.5) * CELL
      ctx.fillStyle = color
      ctx.globalAlpha = 0.25
      ctx.beginPath()
      ctx.arc(hx, hy, CELL * 1.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.save()
      ctx.translate(hx, hy)
      ctx.rotate({ right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[bike.dir])
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(CELL * 0.75, 0)
      ctx.lineTo(-CELL * 0.35, -CELL * 0.45)
      ctx.lineTo(-CELL * 0.35, CELL * 0.45)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = PAL.white
      ctx.fillRect(-1, -1.5, 4, 3)
      ctx.restore()
    }
    f.particles.draw(ctx)
    f.shake.restore(ctx)

    if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
      if (st.kind === 'count') {
        const n = Math.ceil(st.left / 50)
        ctx.fillStyle = 'rgba(11,13,10,0.55)'
        ctx.fillRect(W / 2 - 80, H / 2 - 56, 160, 112)
        text(ctx, String(n), W / 2, H / 2 - 10, { size: 64, weight: 800, color: 'rgba(244,241,228,0.9)' })
        text(ctx, `Round ${round}`, W / 2, H / 2 + 36, { size: 15, color: PAL.dim })
        for (const bike of g.bikes) {
          if (!bike.human) continue
          const label =
            mode !== 'friend'
              ? say(['You', 'आप'], ['You', 'आप'])
              : bike.id === 0
                ? say(['Player 1', 'खिलाड़ी 1'], ['P1 · WASD', 'P1 · WASD'])
                : say(['Player 2', 'खिलाड़ी 2'], ['P2 · arrows', 'P2 · तीर'])
          const lx = (bike.x + 0.5) * CELL
          // Labels grow when the arena is shown small on a phone.
          const k = Math.min(2, Math.max(1, (W * 0.9) / (canvasRef.current?.clientWidth || W)))
          text(ctx, label, Math.max(40 * k, Math.min(W - 40 * k, lx)), (bike.y + 0.5) * CELL - 12 - 6 * k, {
            size: 12 * k,
            color: colourOf(bike.id, mode),
          })
        }
      } else if (st.kind === 'end' && f.note) {
        ctx.fillStyle = 'rgba(11,13,10,0.72)'
        ctx.fillRect(0, H / 2 - 32, W, 88)
        text(ctx, f.note, W / 2, H / 2, { size: 28, weight: 800, color: PAL.ink })
        text(ctx, `${tally.current[0]} – ${tally.current[1]}`, W / 2, H / 2 + 34, {
          size: 16,
          color: PAL.dim,
          mono: true,
        })
      }
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    tally.current = [0, 0]
    setWins([0, 0])
    setRound(1)
    setResult('')
    newRound()
    fx.current.particles.clear()
    setPhase('playing')
  }

  const reset = () => {
    tally.current = [0, 0]
    setWins([0, 0])
    setRound(1)
    setPhase('ready')
  }

  const rivals = mode === 'friend' ? 'Player 2' : mode === 'pack' ? 'CPUs' : 'CPU'
  return (
    <GameShell
      id={`cycles.${mode}`}
      outcome={mode === 'friend' ? 'none' : undefined}
      title="Light Trails"
      lede="Ride a light cycle that leaves a solid wall behind it. Box your rivals in before they box you. First to three rounds wins."
      phase={phase}
      bestMode="none"
      hud={[
        { label: mode === 'friend' ? 'Player 1' : 'You', value: wins[0], tone: 'accent' },
        { label: rivals, value: wins[1] },
        { label: 'Round', value: round },
        ...(mode === 'friend'
          ? []
          : [{ label: 'Record', value: `${record.win}–${record.loss}`, tone: 'muted' as const }]),
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          You are the {safe ? 'blue' : 'lime'} cycle. You cannot stop or reverse, and any trail is a wall, including
          your own. A crashed rider’s trail vanishes.
        </p>
      }
      help={
        mode === 'friend'
          ? [
              ['W A S D', `player 1 (${safe ? 'blue' : 'lime'})`],
              ['← ↑ → ↓', `player 2 (${safe ? 'orange' : 'cyan'})`],
            ]
          : [
              ['← ↑ → ↓', 'steer (or WASD)'],
              ['Swipe', 'steer on a phone'],
            ]
      }
      overTitle="Match lost"
      wonTitle={mode === 'friend' ? 'Match over' : 'You win'}
      message={result}
      toolbar={
        <>
          <Segmented
            label="Mode"
            value={mode}
            onChange={(next) =>
              askFirst(() => {
                setMode(next)
                game.current = freshCycles(next === 'pack' ? 4 : 2, next === 'friend' ? 2 : 1)
                reset()
              })
            }
            options={[
              { value: 'duel', label: '1 rival' },
              { value: 'pack', label: '3 rivals' },
              { value: 'friend', label: '2 players' },
            ]}
          />
          {mode !== 'friend' ? (
            <Segmented
              label="Computer"
              value={skill}
              onChange={(next) =>
                askFirst(() => {
                  setSkill(next)
                  if (phaseRef.current !== 'ready') reset()
                })
              }
              options={[
                { value: 'easy', label: 'Easy' },
                { value: 'normal', label: 'Normal' },
                { value: 'hard', label: 'Hard' },
              ]}
            />
          ) : null}
          <Segmented
            label="Speed"
            value={speed}
            onChange={setSpeed}
            options={[
              { value: 'slow', label: 'Slow' },
              { value: 'normal', label: 'Normal' },
              { value: 'fast', label: 'Fast' },
            ]}
          />
        </>
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={760}
      pad={
        <TouchPad>
          <DPad onPress={(name) => queue(0, name as Dir)} />
        </TouchPad>
      }
    >
      <canvas
        ref={(el) => {
          ref.current = el
          canvasRef.current = el
        }}
        role="img"
        aria-label={`Light Trails arena. Round ${round}. ${nameOf(0, mode)} ${wins[0]}, ${rivals} ${wins[1]}.`}
      />
    </GameShell>
  )
}
