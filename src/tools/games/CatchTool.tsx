import { useRef, useState, type PointerEvent } from 'react'
import {
  basketWidth,
  CATCH_H,
  CATCH_MAX_LIVES,
  CATCH_RIM,
  CATCH_W,
  freshCatch,
  multiplier,
  stepCatch,
  type CatchGame,
  type CatchItem,
} from '../../lib/games/catch'
import { eye, heart, limb, vgrad } from './actionArt'
import {
  circle,
  DPad,
  fillRound,
  GameShell,
  PAL,
  Particles,
  pointerAt,
  Popups,
  Shake,
  StageFlash,
  sfx,
  stars,
  text,
  TouchPad,
  useAfterglow,
  useCanvas,
  useInput,
  useLoop,
  type Phase,
} from './engine'

const W = CATCH_W
const H = CATCH_H

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spin: number) {
  ctx.beginPath()
  for (let i = 0; i < 10; i += 1) {
    const a = spin + (i * Math.PI) / 5 - Math.PI / 2
    const rr = i % 2 ? r * 0.45 : r
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
}

function drawItem(ctx: CanvasRenderingContext2D, item: CatchItem, tick: number) {
  const { x, y } = item
  const sway = Math.sin(item.spin) * 0.25
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(sway)
  switch (item.kind) {
    case 'apple':
      circle(ctx, -4, 1, 11, '#e0453a')
      circle(ctx, 4, 1, 11, '#e0453a')
      circle(ctx, -5, -3, 4, 'rgba(255,255,255,0.35)')
      limb(ctx, 0, -9, 2, -15, 2.5, '#6b4423')
      ctx.fillStyle = PAL.green
      ctx.beginPath()
      ctx.ellipse(7, -13, 6, 3, -0.5, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'pear':
      ctx.fillStyle = '#c8d84a'
      ctx.beginPath()
      ctx.arc(0, 5, 11, 0, Math.PI * 2)
      ctx.arc(0, -5, 7, 0, Math.PI * 2)
      ctx.fill()
      circle(ctx, -4, 2, 3.5, 'rgba(255,255,255,0.3)')
      limb(ctx, 0, -11, -2, -17, 2.5, '#6b4423')
      break
    case 'cherry':
      limb(ctx, -6, 4, 1, -14, 2, '#5d8a2a')
      limb(ctx, 7, 6, 1, -14, 2, '#5d8a2a')
      circle(ctx, -6, 6, 8, '#c9183c')
      circle(ctx, 7, 8, 8, '#d81f45')
      circle(ctx, -8, 3, 2.5, 'rgba(255,255,255,0.45)')
      circle(ctx, 5, 5, 2.5, 'rgba(255,255,255,0.45)')
      break
    case 'star':
      circle(ctx, 0, 0, 20, `rgba(255,213,74,${0.15 + Math.sin(tick / 5) * 0.06})`)
      ctx.fillStyle = PAL.yellow
      star(ctx, 0, 0, 14, item.spin)
      break
    case 'heart':
      circle(ctx, 0, 0, 18, 'rgba(244,114,182,0.15)')
      heart(ctx, 0, 1, 22, PAL.pink)
      break
    case 'wide':
      fillRound(ctx, -16, -10, 32, 20, 10, PAL.lime)
      limb(ctx, -9, 0, 9, 0, 2.5, PAL.bg)
      limb(ctx, -9, 0, -5, -4, 2.5, PAL.bg)
      limb(ctx, -9, 0, -5, 4, 2.5, PAL.bg)
      limb(ctx, 9, 0, 5, -4, 2.5, PAL.bg)
      limb(ctx, 9, 0, 5, 4, 2.5, PAL.bg)
      break
    case 'bomb': {
      circle(ctx, 0, 2, 12, '#2a2d33')
      circle(ctx, -4, -2, 3.5, 'rgba(255,255,255,0.22)')
      fillRound(ctx, -4, -13, 8, 5, 1, '#55595f')
      limb(ctx, 0, -12, 5, -18, 2, '#c9b89a')
      const spark = 3 + Math.sin(tick / 2) * 1.5
      circle(ctx, 6, -19, spark + 2, 'rgba(255,159,67,0.5)')
      circle(ctx, 6, -19, spark, PAL.yellow)
      break
    }
  }
  ctx.restore()
}

function drawBasket(ctx: CanvasRenderingContext2D, s: CatchGame, flash: number) {
  const w = basketWidth(s)
  const x = s.x
  const top = CATCH_RIM
  const h = 36
  const tilt = Math.max(-0.12, Math.min(0.12, s.vx * 0.012))
  ctx.save()
  ctx.translate(x, top)
  ctx.rotate(tilt)
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  ctx.beginPath()
  ctx.ellipse(0, H - CATCH_RIM - 12, w * 0.42, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  // Woven body.
  ctx.fillStyle = flash > 0 ? PAL.red : '#a8733a'
  ctx.beginPath()
  ctx.moveTo(-w / 2, 0)
  ctx.lineTo(w / 2, 0)
  ctx.lineTo(w * 0.38, h)
  ctx.lineTo(-w * 0.38, h)
  ctx.closePath()
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.strokeStyle = 'rgba(70,40,15,0.55)'
  ctx.lineWidth = 2
  for (let i = 1; i < 4; i += 1) {
    ctx.beginPath()
    ctx.moveTo(-w / 2, (i * h) / 4)
    ctx.lineTo(w / 2, (i * h) / 4)
    ctx.stroke()
  }
  for (let i = -w / 2; i < w / 2; i += 10) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i * 0.78, h)
    ctx.stroke()
  }
  ctx.restore()
  fillRound(ctx, -w / 2 - 4, -5, w + 8, 10, 5, s.wide > 0 ? PAL.lime : '#d29a55')
  if (s.wide > 0) {
    const left = s.wide / (60 * 8)
    fillRound(ctx, -w / 2, h + 6, w * left, 4, 2, PAL.lime)
  }
  // Little face so the basket has some personality.
  eye(ctx, -9, 15, 4, 0, -0.6, s.tick % 200 < 6)
  eye(ctx, 9, 15, 4, 0, -0.6, s.tick % 200 < 6)
  ctx.restore()
}

export default function CatchTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, lives: 3, combo: 0, level: 1, best: 0 })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const game = useRef<CatchGame>(freshCatch())
  const target = useRef<number | null>(null)
  const fx = useRef({
    particles: new Particles(),
    popups: new Popups(),
    shake: new Shake(),
    hurt: 0,
    flash: new StageFlash(),
    banner: 0,
  })
  const { ref, get } = useCanvas(W, H)
  const input = useInput(undefined, phase === 'playing')

  const update = () => {
    const f = fx.current
    f.particles.step()
    f.popups.step()
    f.shake.step()
    if (f.hurt > 0) f.hurt -= 1
    f.flash.step()
    if (f.banner > 0) f.banner -= 1
    if (phaseRef.current !== 'playing') return
    const keys = input.current.latest(['left', 'right'])
    if (keys) target.current = null
    const dir = keys === 'left' ? -1 : keys === 'right' ? 1 : 0
    const s = stepCatch(game.current, { dir, target: target.current })
    game.current = s
    for (const e of s.events) {
      if (e.type === 'catch') {
        const colors: Record<string, string[]> = {
          apple: [PAL.red, PAL.white],
          pear: ['#c8d84a', PAL.white],
          cherry: ['#d81f45', PAL.pink],
          star: [PAL.yellow, PAL.white],
          heart: [PAL.pink, PAL.white],
          wide: [PAL.lime, PAL.white],
        }
        f.particles.burst(e.x, e.y, { color: colors[e.kind] ?? [PAL.lime], count: 12, speed: 2.6, life: 26 })
        if (e.kind === 'heart') {
          sfx('power')
          f.popups.add(e.x, e.y - 24, '+1 life', PAL.pink, 15)
        } else if (e.kind === 'wide') {
          sfx('power')
          f.popups.add(e.x, e.y - 24, 'Wide basket', PAL.lime, 15)
        } else {
          sfx(e.kind === 'star' ? 'score' : 'coin', 1 + Math.min(0.6, s.combo * 0.02))
          f.popups.add(
            e.x,
            e.y - 24,
            `+${e.points}`,
            e.kind === 'star' ? PAL.yellow : PAL.ink,
            e.points >= 50 ? 18 : 14,
          )
        }
      } else if (e.type === 'bomb') {
        sfx('boom')
        f.shake.add(10)
        f.hurt = 24
        f.flash.add(24)
        f.particles.burst(e.x, e.y, { color: [PAL.orange, PAL.yellow, '#555'], count: 34, speed: 4.5 })
      } else if (e.type === 'miss') {
        sfx('hurt')
        f.hurt = 16
        f.flash.add(16)
        f.shake.add(3)
        f.particles.burst(e.x, H - 26, { color: ['#7a5a3a', PAL.red], count: 10, speed: 2, gravity: 0.15 })
        f.popups.add(e.x, H - 48, 'Missed', PAL.red, 13)
      } else if (e.type === 'level') {
        sfx('level')
        f.banner = 90
      }
    }
    if (s.dead) {
      sfx('lose')
      setPhase('over')
    }
    setHud((h) =>
      h.score === s.score && h.lives === s.lives && h.combo === s.combo && h.level === s.level
        ? h
        : { score: s.score, lives: s.lives, combo: s.combo, level: s.level, best: s.bestCombo },
    )
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    const s = game.current
    const f = fx.current
    f.shake.apply(ctx)
    vgrad(ctx, -20, -20, W + 40, H + 40, '#101a20', '#1f2c22')
    // Stars, moon and distant hills; the moon sits below the combo readout.
    stars(ctx, W, H * 0.6, 46)
    circle(ctx, W - 96, 190, 30, 'rgba(244,241,228,0.07)')
    circle(ctx, W - 96, 190, 17, '#e9e4cf')
    circle(ctx, W - 90, 185, 4, 'rgba(0,0,0,0.08)')
    circle(ctx, W - 101, 196, 3, 'rgba(0,0,0,0.08)')
    ctx.fillStyle = '#18261d'
    ctx.beginPath()
    ctx.moveTo(0, H)
    for (let x = 0; x <= W; x += 10) ctx.lineTo(x, H - 150 - Math.sin(x / 70) * 22 - Math.sin(x / 23) * 6)
    ctx.lineTo(W, H)
    ctx.fill()
    // Canopy the fruit falls from.
    for (let i = 0; i < 9; i += 1) {
      const x = i * 52 - 10
      circle(ctx, x, 6 + (i % 2) * 10, 44, i % 2 ? '#1d3a24' : '#22432a')
    }
    for (let i = 0; i < 12; i += 1) circle(ctx, 18 + i * 36, 34 + (i % 3) * 6, 3, 'rgba(224,69,58,0.5)')
    // Grass.
    ctx.fillStyle = '#2d4a25'
    ctx.fillRect(0, H - 26, W, 26)
    ctx.fillStyle = '#3c6330'
    for (let x = 0; x < W; x += 7) ctx.fillRect(x, H - 30 + (x % 3), 3, 6)

    for (const item of s.items) drawItem(ctx, item, s.tick)
    drawBasket(ctx, s, f.hurt)
    f.particles.draw(ctx)
    f.popups.draw(ctx)
    f.shake.restore(ctx)

    for (let i = 0; i < CATCH_MAX_LIVES; i += 1) {
      const on = i < s.lives
      if (!on && i >= 3) continue
      heart(ctx, 22 + i * 24, 98, 18, on ? PAL.pink : 'rgba(244,241,228,0.16)')
    }
    const mult = multiplier(s.combo)
    if (s.combo > 1) {
      text(ctx, `${s.combo} in a row`, W - 16, 90, { size: 13, align: 'right', color: 'rgba(244,241,228,0.75)' })
      if (mult > 1) text(ctx, `×${mult}`, W - 16, 112, { size: 20, align: 'right', color: PAL.lime, weight: 800 })
    }
    if (f.banner > 0) {
      ctx.globalAlpha = Math.min(1, f.banner / 20)
      text(ctx, `Level ${s.level}`, W / 2, H / 2 - 40, { size: 30, weight: 800, color: PAL.lime })
      text(ctx, 'Faster fruit, more bombs', W / 2, H / 2 - 10, { size: 13, color: PAL.dim })
      ctx.globalAlpha = 1
    }
    f.flash.draw(ctx, W, H, '255,107,91', 0.16)
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const begin = () => {
    game.current = freshCatch((Date.now() % 100000) + 1)
    target.current = null
    fx.current.particles.clear()
    fx.current.popups.clear()
    fx.current.banner = 0
    setHud({ score: 0, lives: 3, combo: 0, level: 1, best: 0 })
    setPhase('playing')
  }

  const aim = (event: PointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== 'playing') return
    if (event.pointerType !== 'mouse' && event.buttons === 0 && event.type === 'pointermove') return
    target.current = pointerAt(event, event.currentTarget, W, H).x
  }

  return (
    <GameShell
      id="catch"
      title="Catch"
      lede="Slide the basket to catch falling fruit. Dodge the bombs, and chain catches for a bigger multiplier."
      phase={phase}
      score={hud.score}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Lives', value: hud.lives, tone: hud.lives <= 1 ? 'danger' : undefined },
        { label: 'Level', value: hud.level },
      ]}
      onStart={begin}
      onRestart={begin}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Every fruit you drop costs a life, and so does a bomb in the basket. Five catches in a row raise the
          multiplier. Hearts restore a life; the arrows widen the basket.
        </p>
      }
      help={[
        ['← → A D', 'slide the basket'],
        ['Mouse / drag', 'basket follows'],
      ]}
      overTitle="Out of lives"
      message={`Longest chain: ${hud.best} in a row. Reached level ${hud.level}.`}
      stageWidth={W}
      stageHeight={H}
      maxWidth={440}
      pad={
        <TouchPad>
          <DPad input={input} dirs={['left', 'right']} />
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Catch. Score ${hud.score}, ${hud.lives} lives.`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          aim(event)
        }}
        onPointerMove={aim}
      />
    </GameShell>
  )
}
