import { useRef, useState } from 'react'
import {
  ALIEN_W,
  freshInvaders,
  INV_H,
  INV_W,
  PLAYER_Y,
  SHIELD_CELL,
  SHIELD_COLS,
  stepInvaders,
  type Invaders,
} from '../../lib/games/invaders'
import {
  clear,
  DPad,
  GameShell,
  PadActions,
  PadButton,
  PAL,
  Particles,
  Popups,
  sfx,
  Shake,
  stars,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  type Phase,
} from './engine'
import { showNumber } from '../../lib/numberStyle'

const W = INV_W
const H = INV_H
const PX = 2

/** Three kinds of alien, two poses each: one-eyed drifters, moths, and walking pods. */
const SPRITES: string[][][] = [
  [
    ['...11...', '..1111..', '.11..11.', '.1.11.1.', '.11..11.', '..1111..', '.1.11.1.', '1..11..1'],
    ['...11...', '..1111..', '.11..11.', '.1.11.1.', '.11..11.', '..1111..', '..1111..', '.1.11.1.'],
  ],
  [
    [
      '1....1....1',
      '11..111..11',
      '111.1.1.111',
      '11111111111',
      '.111.1.111.',
      '..1.111.1..',
      '.....1.....',
      '....1.1....',
    ],
    [
      '.....1.....',
      '....111....',
      '..1.1.1.1..',
      '.111111111.',
      '11111.11111',
      '111.111.111',
      '11...1...11',
      '1...1.1...1',
    ],
  ],
  [
    [
      '..11111111..',
      '.1111111111.',
      '.1........1.',
      '.1.11..11.1.',
      '.1111111111.',
      '..11111111..',
      '..1..11..1..',
      '.11..11..11.',
    ],
    [
      '..11111111..',
      '.1111111111.',
      '.1........1.',
      '.1..11..111.',
      '.1111111111.',
      '..11111111..',
      '...1.11.1...',
      '..11.11.11..',
    ],
  ],
]
const CANNON = [
  '......1......',
  '......1......',
  '.....111.....',
  '...1111111...',
  '..111111111..',
  '1111111111111',
  '11.11.1.11.11',
  '.11.11.11.11.',
]
const SAUCER = [
  '......1111......',
  '....11....11....',
  '....1......1....',
  '..111111111111..',
  '1111111111111111',
  '..1..11..11..1..',
  '.....1....1.....',
]
const SPLAT = ['1...1..1', '.1..1.1.', '..1...1.', '11......', '......11', '.1...1..', '.1.1..1.', '1..1...1']
const ALIEN_COLORS = [PAL.purple, PAL.cyan, PAL.green]

function sprite(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, color: string, px = PX) {
  ctx.fillStyle = color
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx += 1) if (row[rx] === '1') ctx.fillRect(x + rx * px, y + ry * px, px, px)
  })
}

export default function InvadersTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1 })
  const [landed, setLanded] = useState(false)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<Invaders>(freshInvaders())
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    splats: [] as { x: number; y: number; life: number; color: string }[],
    frame: 0,
    banner: 0,
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(undefined, phase === 'playing')

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    fx.current.frame += 1
    if (fx.current.banner > 0) fx.current.banner -= 1
    fx.current.splats = fx.current.splats.filter((s) => (s.life -= 1) > 0)
    if (phaseRef.current !== 'playing') return
    const keys = input.current
    const held = keys.latest(['left', 'right'])
    const before = game.current
    const state = stepInvaders(
      before,
      held === 'left' ? -1 : held === 'right' ? 1 : 0,
      keys.down('action') || keys.down('up'),
    )
    game.current = state
    if (state.ufo && fx.current.frame % 14 === 0) sfx('blip', fx.current.frame % 28 === 0 ? 0.5 : 0.6)
    for (const event of state.events) {
      if (event.type === 'march') sfx('move', [0.62, 0.56, 0.5, 0.45][event.note])
      else if (event.type === 'fire') sfx('shoot', 1.1)
      else if (event.type === 'alien') {
        const color = ALIEN_COLORS[event.kind]
        fx.current.splats.push({ x: event.x, y: event.y, life: 14, color })
        particles.burst(event.x, event.y, { color: [color, PAL.white], count: 12, speed: 2.4, gravity: 0.04 })
        popups.add(event.x, event.y - 8, `${event.points}`, color, 11)
        sfx('hit', 1 + event.kind * 0.1)
      } else if (event.type === 'ufo-down') {
        particles.burst(event.x, event.y, { color: [PAL.red, PAL.yellow, PAL.white], count: 30, speed: 3.4 })
        popups.add(event.x, event.y + 16, `${event.points}`, PAL.red, 16)
        shake.add(4)
        sfx('coin')
      } else if (event.type === 'shield')
        particles.burst(event.x, event.y, { color: [PAL.lime, PAL.limeDeep], count: 4, speed: 1.2, life: 14 })
      else if (event.type === 'hit') {
        shake.add(11)
        particles.burst(event.x, event.y, { color: [PAL.lime, PAL.orange, PAL.white], count: 40, speed: 3.6 })
        sfx('boom', 0.7)
        sfx('hurt')
      } else if (event.type === 'wave') {
        fx.current.banner = 110
        sfx('level')
      } else if (event.type === 'life') {
        popups.add(W / 2, H / 2, 'Extra cannon', PAL.lime, 16)
        sfx('power')
      } else if (event.type === 'ufo') sfx('whoosh')
      else if (event.type === 'landed') setLanded(true)
    }
    if (before.between === 0 && state.between > 0) {
      sfx('win')
      popups.add(W / 2, H / 2 - 20, 'Wave cleared', PAL.lime, 20)
    }
    if (state.dead) {
      sfx('lose')
      setPhase('over')
    }
    if (state.score !== hud.score || state.lives !== hud.lives || state.wave !== hud.wave)
      setHud({ score: state.score, lives: state.lives, wave: state.wave })
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const state = game.current
    const { particles, popups, shake, splats, frame, banner } = fx.current
    shake.apply(ctx)
    clear(ctx, W, H, 0, '#0d0f0a')
    stars(ctx, W, H - 40, 70)

    // Mystery ship.
    if (state.ufo) sprite(ctx, SAUCER, state.ufo.x - 16, 36, PAL.red)

    // Formation.
    for (const alien of state.aliens) {
      if (!alien.alive) continue
      const rows = SPRITES[alien.kind][state.pose]
      const w = rows[0].length * PX
      sprite(ctx, rows, alien.x + (ALIEN_W - w) / 2, alien.y, ALIEN_COLORS[alien.kind])
    }
    for (const s of splats) sprite(ctx, SPLAT, s.x - 8, s.y - 8, s.color)

    // Shields.
    ctx.fillStyle = PAL.lime
    for (const shield of state.shields) {
      shield.cells.forEach((cell, i) => {
        if (!cell) return
        ctx.fillRect(
          shield.x + (i % SHIELD_COLS) * SHIELD_CELL,
          shield.y + Math.floor(i / SHIELD_COLS) * SHIELD_CELL,
          SHIELD_CELL,
          SHIELD_CELL,
        )
      })
    }

    // Shots and bombs.
    if (state.shot) {
      ctx.save()
      ctx.shadowColor = PAL.white
      ctx.shadowBlur = 6
      ctx.fillStyle = PAL.white
      ctx.fillRect(state.shot.x - 1, state.shot.y - 8, 2, 10)
      ctx.restore()
    }
    ctx.fillStyle = PAL.ink
    for (const bomb of state.bombs) {
      const wiggle = (Math.floor(bomb.y / 6) + frame) % 2 ? 1 : -1
      if (bomb.kind === 0) {
        for (let i = 0; i < 4; i += 1)
          ctx.fillRect(bomb.x + (i % 2 ? wiggle : -wiggle) * 1.5 - 1, bomb.y - 10 + i * 3, 2, 3)
      } else if (bomb.kind === 1) {
        ctx.fillRect(bomb.x - 1, bomb.y - 10, 2, 11)
        ctx.fillRect(bomb.x - 3, bomb.y - 10 + ((frame >> 2) % 3) * 4, 6, 2)
      } else {
        ctx.fillStyle = PAL.orange
        ctx.fillRect(bomb.x - 1, bomb.y - 10, 2, 11)
        ctx.fillRect(bomb.x - 2 + wiggle, bomb.y - 2, 4, 2)
        ctx.fillStyle = PAL.ink
      }
    }

    // Cannon.
    if (state.dying > 0) {
      if (Math.floor(frame / 6) % 2) sprite(ctx, SPLAT, state.player - 8, PLAYER_Y - 2, PAL.lime)
    } else if (!state.dead) {
      ctx.save()
      ctx.shadowColor = PAL.lime
      ctx.shadowBlur = 8
      sprite(ctx, CANNON, state.player - 13, PLAYER_Y - 8, PAL.lime)
      ctx.restore()
    }

    // Ground and spare cannons.
    ctx.fillStyle = PAL.limeDeep
    ctx.fillRect(0, H - 22, W, 2)
    for (let i = 0; i < Math.min(6, state.lives - 1); i += 1)
      sprite(ctx, CANNON, 12 + i * 32, H - 15, PAL.limeDeep, 1.6)
    text(ctx, `Wave ${state.wave}`, W - 12, H - 10, { size: 11, color: PAL.faint, align: 'right' })

    particles.draw(ctx)
    popups.draw(ctx)
    if (banner > 0) {
      ctx.globalAlpha = Math.min(1, banner / 30)
      text(ctx, `Wave ${state.wave}`, W / 2, H / 2 + 20, { size: 30, color: PAL.lime, weight: 800 })
      ctx.globalAlpha = 1
    }
    if (state.dying > 0 && state.lives > 0 && phaseRef.current === 'playing')
      text(ctx, `${state.lives} ${state.lives === 1 ? 'cannon' : 'cannons'} left`, W / 2, H / 2 + 20, {
        size: 16,
        color: PAL.ink,
      })
    shake.restore(ctx)
  }

  const glow = useAfterglow(phase, 1400)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshInvaders()
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.splats = []
    fx.current.banner = 90
    setHud({ score: 0, lives: 3, wave: 1 })
    setLanded(false)
    setPhase('playing')
  }

  return (
    <GameShell
      id="invaders"
      title="Alien Rows"
      lede="Hold off the marching formation. It speeds up as it thins out, so the last few invaders are the hardest to hit."
      phase={phase}
      score={hud.score}
      formatScore={(value) => showNumber(value)}
      hud={[
        { label: 'Score', value: showNumber(hud.score), tone: 'accent' },
        { label: 'Wave', value: hud.wave },
        { label: 'Cannons', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          You get one shot on screen at a time, so make it count. Shields soak up fire from both sides and wear away.
          Hit the red saucer for a mystery bonus. An extra cannon at 1,500 points.
        </p>
      }
      help={[
        ['← →', 'move (or A D)'],
        ['Space', 'fire (hold to keep firing)'],
      ]}
      message={landed ? `The invaders landed on wave ${hud.wave}.` : `You reached wave ${hud.wave}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={620}
      pad={
        <TouchPad>
          <DPad input={input} dirs={['left', 'right']} />
          <PadActions>
            <PadButton name="action" label="Fire" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Alien Rows. Score ${hud.score}, wave ${hud.wave}, ${hud.lives} cannons.`}
      />
    </GameShell>
  )
}
