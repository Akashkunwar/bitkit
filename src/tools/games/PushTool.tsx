import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronRight, RotateCcw, Undo2 } from 'lucide-react'
import { isPushKeep, PUSH_UNDO_KEPT } from '../../lib/games/keep/push'
import {
  findPlayer,
  freshPush,
  interior,
  LEVEL_NAMES,
  LEVELS,
  PAR,
  stepPush,
  stuckBoxes,
  type Push,
} from '../../lib/games/push'
import {
  askFirst,
  DPad,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  Popups,
  roundRect,
  sfx,
  text,
  TouchPad,
  useCanvas,
  useGameWords,
  useKeys,
  useLoop,
  useSavedGame,
  useSetting,
  useSwipe,
  type Phase,
} from './engine'

const W = 560
const H = 460
const SLIDE_MS = 95

type Dir = 'up' | 'down' | 'left' | 'right'
const STEP: Record<Dir, [number, number]> = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }
const KEY_DIR: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
}

type Anim = {
  from: { r: number; c: number }
  to: { r: number; c: number }
  box: { r: number; c: number; tr: number; tc: number } | null
  at: number
  bump: number
}

function layout(rows: string[]) {
  const cols = Math.max(...rows.map((row) => row.length))
  const tile = Math.floor(Math.min((W - 40) / cols, (H - 40) / rows.length, 64))
  return { tile, ox: Math.round((W - cols * tile) / 2), oy: Math.round((H - rows.length * tile) / 2) }
}

function drawCrate(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, placed: boolean, stuck: boolean) {
  const pad = s * 0.08
  const size = s - pad * 2
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  roundRect(ctx, x + pad + 2, y + pad + 4, size, size, s * 0.14)
  ctx.fill()
  const face = placed ? '#a8d63c' : stuck ? '#c8664f' : '#d0934e'
  const edge = placed ? '#6f9420' : stuck ? '#8a3b2c' : '#8f5a2b'
  ctx.fillStyle = edge
  roundRect(ctx, x + pad, y + pad, size, size, s * 0.14)
  ctx.fill()
  ctx.fillStyle = face
  const inner = s * 0.1
  roundRect(ctx, x + pad + inner, y + pad + inner, size - inner * 2, size - inner * 2, s * 0.06)
  ctx.fill()
  // Diagonal planks.
  ctx.save()
  ctx.beginPath()
  ctx.rect(x + pad + inner, y + pad + inner, size - inner * 2, size - inner * 2)
  ctx.clip()
  ctx.strokeStyle = edge
  ctx.lineWidth = s * 0.09
  ctx.beginPath()
  ctx.moveTo(x + pad, y + pad)
  ctx.lineTo(x + s - pad, y + s - pad)
  ctx.moveTo(x + s - pad, y + pad)
  ctx.lineTo(x + pad, y + s - pad)
  ctx.stroke()
  ctx.restore()
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(x + pad + inner, y + pad + inner, size - inner * 2, 2)
  if (placed) {
    ctx.fillStyle = 'rgba(201,241,80,0.25)'
    roundRect(ctx, x + pad - 3, y + pad - 3, size + 6, size + 6, s * 0.18)
    ctx.fill()
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, dir: Dir, walk: number) {
  const cx = x + s / 2
  const cy = y + s / 2
  const [dr, dc] = STEP[dir]
  const bob = Math.sin(walk * Math.PI) * s * 0.05
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(cx, cy + s * 0.34, s * 0.28, s * 0.08, 0, 0, Math.PI * 2)
  ctx.fill()
  // Feet.
  ctx.fillStyle = PAL.limeDeep
  const step = Math.sin(walk * Math.PI * 2) * s * 0.06
  ctx.beginPath()
  ctx.ellipse(cx - s * 0.14, cy + s * 0.3 + step, s * 0.09, s * 0.06, 0, 0, Math.PI * 2)
  ctx.ellipse(cx + s * 0.14, cy + s * 0.3 - step, s * 0.09, s * 0.06, 0, 0, Math.PI * 2)
  ctx.fill()
  // Body.
  const by = cy - bob
  const grad = ctx.createRadialGradient(cx - s * 0.1, by - s * 0.14, s * 0.05, cx, by, s * 0.36)
  grad.addColorStop(0, '#e4ff8a')
  grad.addColorStop(1, PAL.limeDeep)
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(cx, by, s * 0.32, 0, Math.PI * 2)
  ctx.fill()
  // Eyes look where it is heading; facing up shows no eyes.
  if (dir !== 'up') {
    const lx = dc * s * 0.1
    const ly = dr * s * 0.06
    for (const side of [-1, 1]) {
      const ex = cx + side * s * 0.11 + lx
      const ey = by - s * 0.04 + ly
      ctx.fillStyle = PAL.white
      ctx.beginPath()
      ctx.ellipse(ex, ey, s * 0.07, s * 0.09, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = PAL.bg
      ctx.beginPath()
      ctx.arc(ex + dc * s * 0.025, ey + dr * s * 0.025 + s * 0.01, s * 0.04, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.12)'
    ctx.beginPath()
    ctx.arc(cx, by + s * 0.05, s * 0.2, 0, Math.PI)
    ctx.fill()
  }
}

export default function PushTool() {
  const [atLevel, setAtLevel] = useSetting<number>('push', 'level', 0)
  const level = Math.max(0, Math.min(LEVELS.length - 1, atLevel))
  const [game, setGame] = useState<Push>(() => freshPush(level))
  const [history, setHistory] = useState<Push[]>([])
  const [facing, setFacing] = useState<Dir>('down')
  const [bests, setBests] = useSetting<Record<number, number>>('push', 'best', {})
  const [fresh, setFresh] = useState(false)
  const anim = useRef<Anim | null>(null)
  const fx = useRef({ particles: new Particles(), popups: new Popups() })
  const { ref, get } = useCanvas(W, H)
  const stageRef = useRef<HTMLCanvasElement>(null)

  const phase: Phase = game.won ? 'won' : 'playing'
  const words = useGameWords()
  const kept = (step: Push) => ({ rows: step.rows, moves: step.moves, pushes: step.pushes })
  const saved = useSavedGame({
    id: 'push',
    state:
      game.won || !game.moves
        ? null
        : { level: game.level, ...kept(game), history: history.slice(-PUSH_UNDO_KEPT).map(kept) },
    on: game,
    valid: isPushKeep(LEVELS),
    load: ({ level: at, history: steps, ...step }) => {
      setAtLevel(at)
      setGame({ ...step, level: at, won: false })
      setHistory(steps.map((past) => ({ ...past, level: at, won: false })))
      anim.current = null
    },
    detail: (at) => words.join(`${words.L('Level', 'लेवल')} ${at.level + 1}`, words.moves(at.moves)),
  })
  const inside = useMemo(() => interior(LEVELS[game.level]), [game.level])
  // On phones the level picker is one sideways-scrolling row; keep the current
  // level in view without scrolling the page.
  const levelsRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const row = levelsRef.current
    const current = row?.querySelector<HTMLElement>('[data-current]')
    if (!row || !current || row.scrollWidth <= row.clientWidth) return
    row.scrollLeft = current.offsetLeft - row.offsetLeft - (row.clientWidth - current.offsetWidth) / 2
  }, [game.level])
  const stuck = useMemo(() => stuckBoxes(game.rows), [game.rows])
  const view = useMemo(() => layout(game.rows), [game.rows])

  const load = (index: number) => {
    const next = Math.max(0, Math.min(LEVELS.length - 1, index))
    setAtLevel(next)
    setGame(freshPush(next))
    setHistory([])
    setFacing('down')
    setFresh(false)
    anim.current = null
    fx.current.particles.clear()
    fx.current.popups.clear()
  }

  const move = (dir: Dir) => {
    if (game.won) return
    const [dr, dc] = STEP[dir]
    const before = findPlayer(game.rows)
    const next = stepPush(game, dr, dc)
    setFacing(dir)
    if (!next.moved || !before) {
      anim.current = {
        from: before ?? { r: 0, c: 0 },
        to: before ?? { r: 0, c: 0 },
        box: null,
        at: performance.now(),
        bump: 1,
      }
      sfx('tick', 0.6)
      return
    }
    anim.current = {
      from: before,
      to: { r: before.r + dr, c: before.c + dc },
      box: next.pushed,
      at: performance.now(),
      bump: 0,
    }
    const { pushed } = next
    setHistory((list) => [...list.slice(-499), game])
    setGame({ rows: next.rows, level: next.level, won: next.won, moves: next.moves, pushes: next.pushes })
    const { tile, ox, oy } = view
    if (pushed) {
      const target = LEVELS[game.level][pushed.tr]?.[pushed.tc]
      const onGoal = next.rows[pushed.tr][pushed.tc] === '*'
      const wasOn = game.rows[pushed.r][pushed.c] === '*'
      if (onGoal && !wasOn) {
        sfx('coin')
        fx.current.particles.burst(ox + (pushed.tc + 0.5) * tile, oy + (pushed.tr + 0.5) * tile, {
          color: [PAL.lime, PAL.yellow],
          count: 14,
          speed: 2.4,
          gravity: 0,
        })
      } else sfx('place', target === '.' ? 1.1 : 0.9)
    } else sfx('move')
    if (next.won) {
      const prior = bests[next.level]
      setFresh(prior === undefined || next.moves < prior)
      if (prior === undefined || next.moves < prior) setBests({ ...bests, [next.level]: next.moves })
      window.setTimeout(() => sfx('win'), 120)
      const all: { r: number; c: number }[] = []
      next.rows.forEach((row, r) => [...row].forEach((ch, c) => ch === '*' && all.push({ r, c })))
      all.forEach(({ r, c }) =>
        fx.current.particles.burst(ox + (c + 0.5) * tile, oy + (r + 0.5) * tile, {
          color: [PAL.lime, PAL.yellow, PAL.white],
          count: 22,
          speed: 3.4,
        }),
      )
    }
  }

  const undo = () => {
    const prev = history[history.length - 1]
    if (!prev || game.won) return
    setHistory((list) => list.slice(0, -1))
    setGame(prev)
    anim.current = null
    sfx('flip')
  }

  const reset = () => {
    if (game.moves === 0) return
    setHistory((list) => [...list, game])
    setGame(freshPush(game.level))
    anim.current = null
    setFacing('down')
    sfx('whoosh')
  }

  const nextLevel = () => {
    if (game.level >= LEVELS.length - 1) return
    sfx('level')
    load(game.level + 1)
  }

  useKeys((key, event) => {
    // Arrow keys inside the settings radios belong to them.
    if ((event.target as HTMLElement | null)?.closest?.('[role="radiogroup"]')) return false
    const dir = KEY_DIR[key]
    if (dir) {
      move(dir)
      return true
    }
    if (key === 'z' || key === 'Z' || key === 'u' || key === 'U' || key === 'Backspace') {
      undo()
      return true
    }
    if ((key === 'r' || key === 'R') && !game.won) {
      reset()
      return true
    }
    if (game.won && (key === 'n' || key === 'N' || key === 'Enter')) {
      nextLevel()
      return true
    }
    return false
  })

  useSwipe(stageRef, (dir) => move(dir))

  const update = () => {
    fx.current.particles.step()
    fx.current.popups.step()
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const rows = game.rows
    const { tile: s, ox, oy } = view
    const now = performance.now()
    ctx.fillStyle = PAL.bg
    ctx.fillRect(0, 0, W, H)
    const glow = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7)
    glow.addColorStop(0, 'rgba(201,241,80,0.05)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, W, H)

    // Floor and goals.
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c += 1) {
        if (!inside[r]?.[c]) continue
        const x = ox + c * s
        const y = oy + r * s
        ctx.fillStyle = (r + c) % 2 ? '#1d2117' : '#20251a'
        ctx.fillRect(x, y, s, s)
        const base = LEVELS[game.level][r][c]
        if (base === '.' || base === '*' || base === '+') {
          const pulse = 0.5 + Math.sin(now / 380 + r + c) * 0.5
          ctx.strokeStyle = `rgba(201,241,80,${0.35 + pulse * 0.35})`
          ctx.lineWidth = 2
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.arc(x + s / 2, y + s / 2, s * 0.3, 0, Math.PI * 2)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.fillStyle = 'rgba(201,241,80,0.55)'
          ctx.beginPath()
          ctx.arc(x + s / 2, y + s / 2, s * 0.08, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    })
    // Walls: raised blocks with a lit top edge.
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c += 1) {
        if (row[c] !== '#') continue
        const x = ox + c * s
        const y = oy + r * s
        ctx.fillStyle = '#0c0e09'
        ctx.fillRect(x, y + 3, s, s)
        ctx.fillStyle = '#353b2a'
        roundRect(ctx, x + 1, y + 1, s - 2, s - 4, 5)
        ctx.fill()
        ctx.fillStyle = '#434a35'
        ctx.fillRect(x + 3, y + 2, s - 6, 2)
        ctx.strokeStyle = 'rgba(0,0,0,0.25)'
        ctx.lineWidth = 1
        ctx.beginPath()
        const mid = y + (s - 4) / 2
        ctx.moveTo(x + 2, mid + 0.5)
        ctx.lineTo(x + s - 2, mid + 0.5)
        const off = r % 2 ? s / 2 : s / 3
        ctx.moveTo(x + off + 0.5, y + 2)
        ctx.lineTo(x + off + 0.5, mid)
        ctx.moveTo(x + s - off + 0.5, mid)
        ctx.lineTo(x + s - off + 0.5, y + s - 4)
        ctx.stroke()
      }
    })

    const a = anim.current
    const t = a ? Math.min(1, (now - a.at) / SLIDE_MS) : 1
    const ease = 1 - (1 - t) * (1 - t)
    if (a && t >= 1 && !a.bump) anim.current = null
    // Boxes.
    const stuckSet = new Set(stuck.map((cell) => `${cell.r},${cell.c}`))
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c += 1) {
        const ch = row[c]
        if (ch !== '$' && ch !== '*') continue
        let x = ox + c * s
        let y = oy + r * s
        if (a?.box && a.box.tr === r && a.box.tc === c && t < 1) {
          x = ox + (a.box.c + (a.box.tc - a.box.c) * ease) * s
          y = oy + (a.box.r + (a.box.tr - a.box.r) * ease) * s
        }
        drawCrate(ctx, x, y, s, ch === '*' && t >= 1, stuckSet.has(`${r},${c}`))
      }
    })
    // Player.
    const at = findPlayer(rows)
    if (at) {
      let pr = at.r
      let pc = at.c
      if (a && t < 1 && !a.bump) {
        pr = a.from.r + (a.to.r - a.from.r) * ease
        pc = a.from.c + (a.to.c - a.from.c) * ease
      }
      if (a?.bump) {
        const k = Math.sin(Math.min(1, (now - a.at) / 140) * Math.PI) * 0.08
        const [dr, dc] = STEP[facing]
        pr += dr * k
        pc += dc * k
        if (now - a.at > 140) anim.current = null
      }
      drawPlayer(ctx, ox + pc * s, oy + pr * s, s, facing, a && !a.bump ? ease : 0)
    }
    fx.current.particles.draw(ctx)
    fx.current.popups.draw(ctx)
    if (stuck.length && !game.won) {
      text(ctx, 'A box is stuck in a corner. Undo to free it.', W / 2, H - 14, {
        size: 13,
        color: PAL.red,
        weight: 650,
      })
    }
  }

  useLoop(update, render, true)
  // Draw straight after each React update too, so the board shows before the first animation frame.
  useLayoutEffect(() => render())

  const best = bests[game.level] ?? null
  const last = game.level >= LEVELS.length - 1
  const par = PAR[game.level]

  return (
    <GameShell
      id="push"
      title="Crate Push"
      lede="Push every crate onto a target. You can push one crate at a time and never pull, so plan before you shove."
      phase={phase}
      bestMode="none"
      clearOwnBest={
        best === null
          ? null
          : () => {
              const before = bests
              const { [game.level]: _gone, ...rest } = bests
              setBests(rest)
              return () => setBests(before)
            }
      }
      saved={saved}
      // Starting a level over is part of solving it, not a loss.
      outcome={game.won ? 'win' : null}
      share={() => ({
        lines: [
          `${words.L('Level', 'लेवल')} ${game.level + 1}, ${LEVEL_NAMES[game.level]}`,
          `${words.moves(game.moves)}, ${words.L('par', 'लक्ष्य')} ${par}`,
        ],
      })}
      result="banner"
      wonTitle={last ? 'Every level solved' : `Level ${game.level + 1} solved`}
      message={`${game.moves <= par ? `${game.moves} moves, matching par.` : `${game.moves} moves. Par is ${par}, so there is a shorter way.`}${fresh ? ' New best for this level.' : ''}`}
      hud={[
        { label: 'Level', value: `${game.level + 1}/${LEVELS.length}`, tone: 'accent' },
        { label: 'Moves', value: game.moves },
        { label: 'Pushes', value: game.pushes },
        { label: 'Par', value: par, tone: 'muted' },
        { label: 'Best', value: best ?? '—', tone: 'muted' },
      ]}
      // Starting the level over can be taken back with Undo.
      restartKeeps
      onRestart={() => {
        if (game.won) load(game.level)
        else reset()
      }}
      help={[
        ['← ↑ → ↓', 'walk and push (or WASD)'],
        ['Z', 'undo'],
        ['R', 'reset level'],
        ['N', 'next level when solved'],
      ]}
      toolbar={
        <div className="push-toolbar">
          <div ref={levelsRef} className="push-levels" role="group" aria-label="Levels">
            {LEVELS.map((_, index) => {
              const done = bests[index] ?? null
              return (
                <button
                  key={index}
                  type="button"
                  className="push-level"
                  data-current={index === game.level || undefined}
                  data-done={done !== null || undefined}
                  aria-pressed={index === game.level}
                  aria-label={`Level ${index + 1}, ${LEVEL_NAMES[index]}${done !== null ? `, solved in ${done} moves` : ''}`}
                  title={`${LEVEL_NAMES[index]}${done !== null ? ` · best ${done}` : ''}`}
                  onClick={() =>
                    askFirst(
                      () => {
                        sfx('select')
                        saved.discard()
                        load(index)
                      },
                      { waiting: true },
                    )
                  }
                >
                  {done !== null ? <Check size={11} aria-hidden="true" className="push-level-check" /> : null}
                  {index + 1}
                </button>
              )
            })}
          </div>
          <div className="push-actions">
            <button type="button" className="btn btn-sm" onClick={undo} disabled={!history.length || game.won}>
              <Undo2 size={14} aria-hidden="true" /> Undo
            </button>
            <button type="button" className="btn btn-sm" onClick={reset} disabled={game.moves === 0 || game.won}>
              <RotateCcw size={14} aria-hidden="true" /> Reset
            </button>
          </div>
        </div>
      }
      footer={
        <p className="push-name">
          <strong>{LEVEL_NAMES[game.level]}</strong> · level {game.level + 1} of {LEVELS.length}. Solved levels are
          ticked.
        </p>
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={700}
      pad={
        <TouchPad>
          <DPad onPress={(name) => move(name as Dir)} repeat={170} />
          <PadActions>
            <PadButton name="undo" label="Undo" onPress={undo} />
            <PadButton name="reset" label="Reset" onPress={reset} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={(el) => {
          ref.current = el
          stageRef.current = el
        }}
        role="img"
        aria-label={`Crate Push level ${game.level + 1}, ${LEVEL_NAMES[game.level]}. ${game.moves} moves. ${
          game.won ? 'Solved.' : `${game.rows.join('').split('$').length - 1} crates still off target.`
        }`}
      />
      {game.won && !last ? (
        <button type="button" className="btn btn-primary push-next" onClick={nextLevel}>
          Next level <ChevronRight size={16} aria-hidden="true" />
        </button>
      ) : null}
    </GameShell>
  )
}
