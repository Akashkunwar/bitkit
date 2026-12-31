import { useRef, useState } from 'react'
import {
  freshLedge,
  LEDGE_BODY,
  LEDGE_H,
  LEDGE_LEVELS,
  LEDGE_NAMES,
  LEDGE_W,
  ledgeBarPoints,
  poleOf,
  POLE_TILES,
  stepLedge,
  TILE,
  type Ledge,
  type LedgeEvent,
} from '../../lib/games/ledge'
import {
  circle,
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
  useStageStart,
  type Phase,
} from './engine'
import { banner, cloud, drawSprite, gradient, hash, keyMap, ridge, sheet, useHud, ZOOM, type Palette } from './retroArt'

const W = LEDGE_W
const H = LEDGE_H
const KEYS = keyMap({
  jump: [' ', 'z', 'Z', 'k', 'K', 'ArrowUp', 'w', 'W'],
  run: ['Shift', 'x', 'X', 'j', 'J'],
})

/* ---------- Sprites (16 x 16, facing right) ---------- */

const HEAD = [
  '......ccc.......',
  '....ccccccc.....',
  '...ccccccccc....',
  '...CCCCCCCCCC...',
  '...kkssssesss...',
  '...ksssssesss...',
  '....sssssssss...',
]
const HERO_STAND = sheet(
  ...HEAD,
  '....rrrrrrr.....',
  '...oorrrrrooo...',
  '..ssooooooooss..',
  '..ss.oooooo.ss..',
  '.....obbbbo.....',
  '.....dd..dd.....',
  '.....dd..dd.....',
  '....hhh..hhh....',
  '....hhhh.hhhh...',
)
const HERO_RUN = [
  sheet(
    ...HEAD,
    '....rrrrrrr.....',
    '...oorrrrrooss..',
    '..sooooooooss...',
    '..s..oooooo.....',
    '.....obbbbo.....',
    '....ddd..ddd....',
    '...dd.....dd....',
    '..hhh......hhh..',
    '..hh........hh..',
  ),
  sheet(
    ...HEAD,
    '....rrrrrrr.....',
    '....orrrrro.....',
    '....ooooooo.....',
    '....sooooos.....',
    '.....obbbbo.....',
    '.....dd.dd......',
    '.....dd.dd......',
    '....hhh.hhh.....',
    '....hhhhhhhh....',
  ),
  sheet(
    ...HEAD,
    '....rrrrrrr.....',
    '..ssorrrrroo....',
    '...sooooooooss..',
    '.....oooooo.ss..',
    '.....obbbbo.....',
    '.....ddd.ddd....',
    '....ddd...dd....',
    '...hhh.....hhh..',
    '...........hh...',
  ),
]
const HERO_JUMP = sheet(
  '......ccc.......',
  '....ccccccc.....',
  '...ccccccccc....',
  '...CCCCCCCCCC...',
  '...kkssssesss...',
  '...ksssssesss...',
  '....sssssssss...',
  '..rrrrrrrr......',
  '.ssooooooooss...',
  '.s.oooooooo.ss..',
  '....oooooooo....',
  '.....obbbbo.....',
  '....dddd.dddhhh.',
  '...ddd....ddhh..',
  '..hhh...........',
  '..hh............',
)
const HERO_DEAD = sheet(
  '......cccc......',
  '....cccccccc....',
  '...CCCCCCCCCC...',
  '...kseesseesk...',
  '...kssssssssk...',
  '....sssseesss...',
  '.....ssssss.....',
  'ss..rrrrrrrr..ss',
  '.ss.oooooooo.ss.',
  '..ssoooooooos...',
  '....oooooooo....',
  '.....obbbbo.....',
  '....dd....dd....',
  '...hhh....hhh...',
  '...hhh....hhh...',
  '................',
)
const HERO_PAL: Palette = {
  c: PAL.lime,
  C: PAL.limeDeep,
  k: '#3a2a1a',
  s: '#f2c79a',
  e: '#1a1712',
  r: PAL.orange,
  o: '#3f78c8',
  b: '#6b3f1f',
  d: '#2a2f45',
  h: '#6b3f1f',
}
const POWER_PAL: Palette = { ...HERO_PAL, c: PAL.yellow, C: '#c99a1c', r: PAL.lime, o: '#2f8f84' }

// A round beetle with feelers.
const WALKER = [
  sheet(
    '................',
    '................',
    '................',
    '.........a..a...',
    '..........aa....',
    '....mmmmm.HHH...',
    '..mmSSmmmmHHHH..',
    '.mmSmmmmmmHwwH..',
    '.mmmmmmmmmHweH..',
    'mmmmmmmmmmHHHH..',
    'mmmmmmmmmmmHHH..',
    'MMMMMMMMMMMMH...',
    '.llllllllll.....',
    '..f..f..f..f....',
    '.f..f..f..f.....',
    '................',
  ),
  sheet(
    '................',
    '................',
    '................',
    '.........a..a...',
    '..........aa....',
    '....mmmmm.HHH...',
    '..mmSSmmmmHHHH..',
    '.mmSmmmmmmHwwH..',
    '.mmmmmmmmmHweH..',
    'mmmmmmmmmmHHHH..',
    'mmmmmmmmmmmHHH..',
    'MMMMMMMMMMMMH...',
    '.llllllllll.....',
    '.f..f..f..f.....',
    '..f..f..f..f....',
    '................',
  ),
]
const WALKER_FLAT = sheet(
  '....mmmmmmm.....',
  '..mmSSmmmmmHHH..',
  '.mmmmmmmmmmHeH..',
  'MMMMMMMMMMMMMH..',
  '.llllllllllll...',
  '.f.f.f.f.f.f....',
)
const WALKER_PAL: Palette = {
  m: '#8a5ac8',
  M: '#553088',
  S: '#c8a8f4',
  H: '#2e1c40',
  a: '#2e1c40',
  w: '#fff6e0',
  e: '#1a1210',
  l: '#d8c0f0',
  f: '#2e1c40',
}

// A snail whose spiral shell can be kicked once it hides inside.
const SHELLBACK = [
  sheet(
    '................',
    '................',
    '................',
    '...........e.e..',
    '...........y.y..',
    '....gggggg.yyy..',
    '...gGGGGGGgyyyy.',
    '..gGggggggGgyyy.',
    '..gGgGGGGgGgyyy.',
    '..gGgGggGgGgyy..',
    '..gGgGgGGgGgyy..',
    '..gGgGggggGgyy..',
    '...gGGGGGGgyyy..',
    '....gggggg.yyy..',
    'wwwwwwwwwwwwwyy.',
    '.wwwwwwwwwwwww..',
  ),
  sheet(
    '................',
    '................',
    '................',
    '............e.e.',
    '............y.y.',
    '....gggggg..yyy.',
    '...gGGGGGGgyyyy.',
    '..gGggggggGgyyy.',
    '..gGgGGGGgGgyyy.',
    '..gGgGggGgGgyy..',
    '..gGgGgGGgGgyy..',
    '..gGgGggggGgyy..',
    '...gGGGGGGgyyy..',
    '....gggggg.yyy..',
    '.wwwwwwwwwwwwwyy',
    '..wwwwwwwwwwwww.',
  ),
]
const SHELL = sheet(
  '.....gggggg.....',
  '...ggGGGGGGgg...',
  '..gGgggggggGg...',
  '.gGgGGGGGGgGgg..',
  '.gGgGgggGgGgGg..',
  '.gGgGgGGgGgGgg..',
  '.gGgGggggGgGg...',
  '..gGgGGGGGgg....',
  '..wwwwwwwwwww...',
)
const SHELL_PAL: Palette = { g: PAL.teal, G: '#138f80', w: '#e8d8b0', y: '#f0c890', e: '#1a1210' }

const SPINY = [
  sheet(
    '..p...p...p.....',
    '..rp..rp..rp....',
    '.rrrrrrrrrrr....',
    'rrRrrrRrrrRrr...',
    'rRrrrRrrrRrrrr..',
    'rrrrrrrrrrrrrhh.',
    'rrrrrrrrrrrrhhhh',
    'wwwwwwwwwwwwhehh',
    '.wwwwwwwwwwwhhh.',
    '..hh....hh......',
    '..hhh...hhh.....',
  ),
  sheet(
    '..p...p...p.....',
    '..rp..rp..rp....',
    '.rrrrrrrrrrr....',
    'rrRrrrRrrrRrr...',
    'rRrrrRrrrRrrrr..',
    'rrrrrrrrrrrrrhh.',
    'rrrrrrrrrrrrhhhh',
    'wwwwwwwwwwwwhehh',
    '.wwwwwwwwwwwhhh.',
    '...hh....hh.....',
    '...hhh...hhh....',
  ),
]
// A hedgehog: never stomp its spines.
const SPINY_PAL: Palette = { r: '#7a4a2a', R: '#5a321a', p: '#e8d0a8', w: '#e8c8a0', h: '#f0a898', e: '#1a1210' }

/* ---------- Stage themes ---------- */

type Theme = {
  sky: string[]
  far: string
  near: string
  ground: string
  groundDark: string
  grass: string
  brick: string
  brickDark: string
  stone: string
  stoneLight: string
  stoneDark: string
  starry: boolean
  clouds: string | null
  moon: string | null
}

const THEMES: Theme[] = [
  {
    sky: ['#0d1626', '#1c2a3a', '#33404a'],
    far: '#1d2c33',
    near: '#22382c',
    ground: '#7a5434',
    groundDark: '#5a3c24',
    grass: '#8fcf3f',
    brick: '#b8603a',
    brickDark: '#6e3420',
    stone: '#8a7a6a',
    stoneLight: '#b8a890',
    stoneDark: '#5a4a3c',
    starry: true,
    clouds: 'rgba(200,210,230,0.10)',
    moon: '#f4ecc8',
  },
  {
    sky: ['#07080c', '#0d1018', '#121622'],
    far: '#121828',
    near: '#161d30',
    ground: '#3c4c70',
    groundDark: '#283454',
    grass: '#5a6e9a',
    brick: '#3f6aa8',
    brickDark: '#1f3560',
    stone: '#4a5a80',
    stoneLight: '#7484aa',
    stoneDark: '#2a3454',
    starry: false,
    clouds: null,
    moon: null,
  },
  {
    sky: ['#1c1230', '#4a2440', '#8a4a40'],
    far: '#3a2038',
    near: '#2a1a2c',
    ground: '#7a5434',
    groundDark: '#5a3c24',
    grass: '#8fcf3f',
    brick: '#b8603a',
    brickDark: '#6e3420',
    stone: '#8a7a6a',
    stoneLight: '#b8a890',
    stoneDark: '#5a4a3c',
    starry: true,
    clouds: 'rgba(255,190,160,0.14)',
    moon: '#ffb36b',
  },
  {
    sky: ['#0c0708', '#180c0c', '#2a1210'],
    far: '#1c1010',
    near: '#221414',
    ground: '#5a5662',
    groundDark: '#3a3842',
    grass: '#7a7684',
    brick: '#6a5a62',
    brickDark: '#3a2e34',
    stone: '#5e5a68',
    stoneLight: '#86828e',
    stoneDark: '#34323c',
    starry: false,
    clouds: null,
    moon: null,
  },
]

const INTRO = 90

type Fx = { particles: Particles; popups: Popups; shake: Shake }

export default function LedgeTool() {
  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const run = useRef<Ledge>(freshLedge())
  const cam = useRef(0)
  const intro = useRef(INTRO)
  const frame = useRef(0)
  const fx = useRef<Fx>({ particles: new Particles(), popups: new Popups(), shake: new Shake() })
  const { ref, get } = useCanvas(W * ZOOM, H * ZOOM)
  const input = useInput(KEYS, phase === 'playing')
  const [hud, pushHud] = useHud({ score: 0, coins: 0, lives: 3, time: 300, level: 0 })

  const sync = () => {
    const s = run.current
    pushHud({ score: s.score, coins: s.coins, lives: s.lives, time: s.time, level: s.level })
  }

  const handle = (event: LedgeEvent) => {
    const { particles, popups, shake } = fx.current
    switch (event.type) {
      case 'jump':
        sfx('jump')
        particles.burst(event.x, event.y, { color: 'rgba(240,230,210,0.7)', count: 4, speed: 0.8, life: 14, size: 2 })
        break
      case 'coin':
        sfx('coin')
        particles.burst(event.x, event.y, { color: [PAL.yellow, '#fff6c8'], count: 6, speed: 1.4, life: 16, size: 2 })
        break
      case 'stomp':
        sfx('hit', 1 + Math.min(6, (event.value ?? 100) / 400) * 0.1)
        if (event.value) popups.add(event.x, event.y - 4, String(event.value), PAL.ink, 9)
        particles.burst(event.x, event.y + 10, {
          color: 'rgba(240,230,210,0.8)',
          count: 8,
          speed: 1.6,
          life: 16,
          size: 2,
        })
        break
      case 'kick':
        sfx('bounce')
        if (event.value) popups.add(event.x, event.y - 4, String(event.value), PAL.ink, 9)
        shake.add(2)
        break
      case 'bump':
        sfx('place', 0.7)
        break
      case 'break':
        sfx('boom', 1.8)
        shake.add(3)
        particles.burst(event.x, event.y, {
          color: [THEMES[run.current.level].brick, THEMES[run.current.level].brickDark],
          count: 12,
          speed: 3,
          life: 40,
          size: 4,
          gravity: 0.25,
        })
        popups.add(event.x, event.y - 10, '50', PAL.ink, 9)
        break
      case 'sprout':
        sfx('whoosh')
        break
      case 'power':
        sfx('power')
        popups.add(event.x, event.y - 6, '1000', PAL.yellow, 10)
        particles.burst(event.x, event.y, { color: [PAL.yellow, PAL.lime, PAL.white], count: 18, speed: 2.4 })
        break
      case 'shrink':
        sfx('hurt')
        shake.add(5)
        break
      case 'oneup':
        sfx('level')
        popups.add(event.x, event.y - 6, '1UP', PAL.lime, 11)
        break
      case 'die':
        sfx('lose')
        shake.add(6)
        break
      case 'flag':
        sfx('score')
        if (event.value) popups.add(event.x + 12, event.y, String(event.value), PAL.yellow, 11)
        break
      case 'tally':
        sfx('tick')
        break
      case 'stage':
        sfx('level')
        intro.current = INTRO
        cam.current = 0
        break
      case 'won':
        sfx('win')
        break
      case 'hurry':
        sfx('error')
        popups.add(cam.current + W / 2, 60, 'Hurry up', PAL.red, 14)
        break
      case 'checkpoint':
        sfx('select')
        break
    }
  }

  const update = () => {
    const { particles, popups, shake } = fx.current
    particles.step()
    popups.step()
    shake.step()
    frame.current += 1
    if (phaseRef.current !== 'playing') return
    if (intro.current > 0) {
      intro.current -= 1
      return
    }
    const i = input.current
    const next = stepLedge(run.current, {
      left: i.down('left'),
      right: i.down('right'),
      jump: i.down('jump') || i.down('up'),
      run: i.down('run'),
    })
    run.current = next
    next.events.forEach(handle)
    // Camera: lead in the facing direction, ease toward the target.
    const world = next.rows[0].length * TILE
    const target = Math.max(0, Math.min(world - W, next.x - W * 0.42 + next.face * 28))
    if (next.events.some((event) => event.type === 'stage')) cam.current = target
    else cam.current += (target - cam.current) * 0.1
    sync()
    if (next.won) setPhase('won')
    else if (next.dead) setPhase('over')
  }

  const render = () => {
    const ctx = get()
    if (!ctx) return
    ctx.scale(ZOOM, ZOOM)
    const s = run.current
    const t = frame.current
    const theme = THEMES[s.level] ?? THEMES[0]
    const { particles, popups, shake } = fx.current
    const camX = Math.round(cam.current * 2) / 2
    shake.apply(ctx)
    drawBackdrop(ctx, theme, camX, t)
    ctx.save()
    ctx.translate(-camX, 0)
    drawItemsBehind(ctx, s, t)
    drawTiles(ctx, s, theme, camX, t)
    drawFoes(ctx, s, t)
    drawItems(ctx, s, t)
    drawBars(ctx, s, t)
    drawHero(ctx, s)
    particles.draw(ctx)
    popups.draw(ctx)
    ctx.restore()
    shake.restore(ctx)
    drawOverlay(ctx, s, t)
    if (intro.current > 0 && phaseRef.current === 'playing') {
      const a = Math.min(1, intro.current / 20)
      banner(
        ctx,
        W,
        H,
        `Stage ${s.level + 1} · ${LEDGE_NAMES[s.level]}`,
        `${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left`,
        a,
      )
    }
  }

  const glow = useAfterglow(phase)
  useLoop(update, render, phase === 'playing' || glow)

  const load = (at: number) => {
    run.current = freshLedge(at)
    cam.current = 0
    intro.current = INTRO
    fx.current.particles.clear()
    fx.current.popups.clear()
    sync()
  }
  const stages = useStageStart('ledge', phase, hud.level, LEDGE_LEVELS.length, load)
  const restart = () => {
    stages.begin()
    load(stages.from)
    setPhase('playing')
  }

  return (
    <GameShell
      id="ledge"
      title="Moonlight Dash"
      lede="Run and jump through four stages. Stomp beetles, kick snail shells, bump gem blocks for coins, and slide down the flagpole before the clock runs out."
      phase={phase}
      score={hud.score}
      practice={stages.practice}
      toolbar={stages.picker}
      hud={[
        { label: 'Score', value: hud.score, tone: 'accent' },
        { label: 'Stage', value: `${hud.level + 1}/${LEDGE_LEVELS.length}` },
        { label: 'Time', value: hud.time, tone: hud.time <= 100 ? 'danger' : undefined },
        { label: 'Lives', value: hud.lives },
      ]}
      onStart={() => {
        stages.begin()
        intro.current = INTRO
        setPhase('playing')
      }}
      onRestart={restart}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      intro={
        <p>
          Hold run for longer jumps. Hold jump to go higher. Land on enemies to stomp them, but never the hedgehogs.
          Blocks with a gem hold coins and power-ups. A power-up lets you take one hit and smash bricks.
        </p>
      }
      help={[
        ['← →', 'move (or A D)'],
        ['Space ↑ Z', 'jump, hold for height'],
        ['Shift X', 'hold to run'],
      ]}
      wonTitle="Course clear"
      message={
        phase === 'won'
          ? `All ${LEDGE_LEVELS.length} stages cleared with ${hud.lives} ${hud.lives === 1 ? 'life' : 'lives'} to spare.`
          : `Out of lives on stage ${hud.level + 1}.`
      }
      stageWidth={W}
      stageHeight={H}
      maxWidth={960}
      pad={
        <TouchPad>
          <DPad input={input} dirs={['left', 'right']} />
          <PadActions>
            <PadButton name="run" label="Run" input={input} />
            <PadButton name="jump" label="Jump" input={input} />
          </PadActions>
        </TouchPad>
      }
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={`Platformer, stage ${hud.level + 1} of ${LEDGE_LEVELS.length}. Score ${hud.score}, ${hud.coins} coins, ${hud.lives} lives, ${hud.time} seconds left.`}
      />
    </GameShell>
  )
}

/* ---------- Drawing ---------- */

function drawBackdrop(ctx: CanvasRenderingContext2D, theme: Theme, camX: number, t: number) {
  gradient(ctx, -20, -20, W + 40, H + 40, theme.sky)
  if (theme.starry) stars(ctx, W, H * 0.6, 50)
  if (theme.moon) {
    circle(ctx, W * 0.78 - camX * 0.02, 46, 18, theme.moon)
    ctx.globalAlpha = 0.15
    circle(ctx, W * 0.78 - camX * 0.02, 46, 28, theme.moon)
    ctx.globalAlpha = 1
  }
  if (theme.clouds) {
    for (let i = 0; i < 6; i += 1) {
      const span = W + 160
      const x = ((((i * 190 - camX * 0.15 - t * 0.05) % span) + span) % span) - 80
      cloud(ctx, x, 40 + hash(i) * 50, 16 + hash(i + 3) * 10, theme.clouds)
    }
  }
  if (theme === THEMES[1]) {
    // Underground: a faint brick wall.
    ctx.fillStyle = 'rgba(90,110,160,0.07)'
    const off = (camX * 0.5) % 32
    for (let y = 0; y < H; y += 12) {
      for (let x = -32; x < W + 32; x += 32) ctx.fillRect(x - off + ((y / 12) % 2) * 16, y, 30, 10)
    }
    return
  }
  if (theme === THEMES[3]) {
    const glow = ctx.createLinearGradient(0, H * 0.5, 0, H)
    glow.addColorStop(0, 'rgba(255,90,40,0)')
    glow.addColorStop(1, `rgba(255,90,40,${0.18 + Math.sin(t / 20) * 0.04})`)
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    const off = (camX * 0.4) % 64
    for (let x = -64; x < W + 64; x += 64) {
      ctx.fillRect(x - off + 20, 50, 22, 110)
      ctx.fillStyle = 'rgba(255,140,60,0.35)'
      ctx.fillRect(x - off + 27, 70, 8, 14)
      ctx.fillStyle = 'rgba(0,0,0,0.25)'
    }
    return
  }
  ridge(ctx, W, 150, camX, 0.15, 60, 48, theme.far, 2)
  ridge(ctx, W, 188, camX, 0.4, 44, 34, theme.near, 7)
}

function drawTiles(ctx: CanvasRenderingContext2D, s: Ledge, theme: Theme, camX: number, t: number) {
  const rows = s.rows
  const c0 = Math.max(0, Math.floor(camX / TILE) - 1)
  const c1 = Math.min(rows[0].length - 1, Math.ceil((camX + W) / TILE) + 1)
  // Tree trunks and the castle sit behind the tiles.
  for (let ty = 0; ty < rows.length; ty += 1) {
    for (let tx = c0 - 6; tx <= c1; tx += 1) {
      const ch = rows[ty][tx]
      if (ch === '-' && rows[ty][tx - 1] !== '-') {
        let end = tx
        while (rows[ty][end + 1] === '-') end += 1
        const mid = ((tx + end + 1) / 2) * TILE
        ctx.fillStyle = '#4a3020'
        ctx.fillRect(mid - 6, ty * TILE + 8, 12, H - ty * TILE)
        ctx.fillStyle = '#5e3e2a'
        ctx.fillRect(mid - 6, ty * TILE + 8, 4, H - ty * TILE)
      }
      if (ch === 'C') drawCastle(ctx, tx * TILE + TILE / 2, (ty + 1) * TILE, theme)
    }
  }
  for (let ty = 0; ty < rows.length; ty += 1) {
    for (let tx = c0; tx <= c1; tx += 1) {
      const ch = rows[ty][tx]
      if (ch === ' ' || ch === 'C') continue
      const bump = s.bumps.find((b) => b.tx === tx && b.ty === ty)
      const lift = bump ? -Math.sin((bump.t / 10) * Math.PI) * 5 : 0
      drawTile(ctx, rows, ch, tx, ty, tx * TILE, ty * TILE + lift, theme, t)
    }
  }
  // Flagpole.
  const pole = poleOf(rows)
  if (pole.tx >= 0) {
    const px = pole.tx * TILE + TILE / 2
    const top = (pole.ty - POLE_TILES) * TILE
    ctx.fillStyle = '#c8d0c0'
    ctx.fillRect(px - 1, top, 2, pole.ty * TILE - top)
    circle(ctx, px, top - 2, 3.5, PAL.lime)
    const fy = top + 4 + s.flagY
    ctx.fillStyle = PAL.lime
    ctx.beginPath()
    ctx.moveTo(px - 1, fy)
    ctx.lineTo(px - 18, fy + 6)
    ctx.lineTo(px - 1, fy + 12)
    ctx.fill()
    ctx.fillStyle = PAL.bg
    ctx.fillRect(px - 9, fy + 4, 4, 4)
  }
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  ch: string,
  tx: number,
  ty: number,
  x: number,
  y: number,
  theme: Theme,
  t: number,
) {
  const T = TILE
  switch (ch) {
    case '#': {
      const top = rows[ty - 1]?.[tx] !== '#'
      ctx.fillStyle = theme.ground
      ctx.fillRect(x, y, T, T)
      ctx.fillStyle = theme.groundDark
      if (hash(tx * 7 + ty) > 0.5) ctx.fillRect(x + 3, y + 9, 3, 2)
      if (hash(tx * 3 + ty * 5) > 0.6) ctx.fillRect(x + 10, y + 4, 2, 2)
      ctx.fillRect(x, y + T - 1, T, 1)
      if (top) {
        ctx.fillStyle = theme.grass
        ctx.fillRect(x, y, T, 4)
        ctx.fillRect(x + (tx % 3) * 4, y + 4, 3, 2)
        ctx.fillStyle = 'rgba(255,255,255,0.2)'
        ctx.fillRect(x, y, T, 1)
      }
      break
    }
    case '=':
    case 'F':
    case 'R': {
      ctx.fillStyle = theme.stone
      ctx.fillRect(x, y, T, T)
      ctx.fillStyle = theme.stoneLight
      ctx.fillRect(x, y, T, 2)
      ctx.fillRect(x, y, 2, T)
      ctx.fillStyle = theme.stoneDark
      ctx.fillRect(x, y + T - 2, T, 2)
      ctx.fillRect(x + T - 2, y, 2, T)
      if (ch === 'R') circle(ctx, x + T / 2, y + T / 2, 3, theme.stoneDark)
      break
    }
    case 'B': {
      ctx.fillStyle = theme.brick
      ctx.fillRect(x, y, T, T)
      ctx.fillStyle = theme.brickDark
      ctx.fillRect(x, y + 7, T, 1)
      ctx.fillRect(x, y + T - 1, T, 1)
      ctx.fillRect(x + 7, y, 1, 7)
      ctx.fillRect(x + 3, y + 8, 1, 7)
      ctx.fillRect(x + 11, y + 8, 1, 7)
      ctx.fillStyle = 'rgba(255,255,255,0.18)'
      ctx.fillRect(x, y, T, 1)
      break
    }
    case '?':
    case 'U':
    case 'L': {
      const shine = (Math.sin(t / 10 + tx) + 1) / 2
      ctx.fillStyle = '#7a4a10'
      ctx.fillRect(x, y, T, T)
      ctx.fillStyle = `rgb(${224 + shine * 20}, ${160 + shine * 30}, ${48 + shine * 20})`
      ctx.fillRect(x + 1, y + 1, T - 2, T - 2)
      ctx.fillStyle = '#7a4a10'
      for (const [dx, dy] of [
        [2, 2],
        [12, 2],
        [2, 12],
        [12, 12],
      ])
        ctx.fillRect(x + dx, y + dy, 2, 2)
      // A gem mark: these blocks hold something.
      const gx = x + T / 2
      const gy = y + T / 2
      ctx.fillStyle = '#7a4a10'
      ctx.beginPath()
      ctx.moveTo(gx + 0.5, gy - 4.5)
      ctx.lineTo(gx + 4.5, gy + 0.5)
      ctx.lineTo(gx + 0.5, gy + 5.5)
      ctx.lineTo(gx - 3.5, gy + 0.5)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#fff6dc'
      ctx.beginPath()
      ctx.moveTo(gx, gy - 5)
      ctx.lineTo(gx + 4, gy)
      ctx.lineTo(gx, gy + 5)
      ctx.lineTo(gx - 4, gy)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = PAL.lime
      ctx.fillRect(gx - 1, gy - 2, 2, 4)
      break
    }
    case 'X': {
      ctx.fillStyle = '#5a3a22'
      ctx.fillRect(x, y, T, T)
      ctx.fillStyle = '#7a5434'
      ctx.fillRect(x + 1, y + 1, T - 2, T - 2)
      ctx.fillStyle = '#5a3a22'
      for (const [dx, dy] of [
        [2, 2],
        [12, 2],
        [2, 12],
        [12, 12],
      ])
        ctx.fillRect(x + dx, y + dy, 2, 2)
      break
    }
    case 'T':
    case 't':
    case 'I':
    case 'i': {
      const left = ch === 'T' || ch === 'I'
      const lip = ch === 'T' || ch === 't'
      const x0 = lip ? (left ? x - 2 : x) : left ? x + 1 : x
      const w = lip ? T + 2 : T - 1
      // Hollow tree trunks stand in for pipes.
      ctx.fillStyle = '#4a2e18'
      ctx.fillRect(x0, y, w, T)
      ctx.fillStyle = '#7a5030'
      ctx.fillRect(x0 + (left ? 1 : 0), y + (lip ? 1 : 0), w - 1, T - (lip ? 2 : 0))
      ctx.fillStyle = '#5e3c22'
      for (let k = 0; k < 3; k += 1) ctx.fillRect(x0 + (left ? 3 + k * 5 : 1 + k * 5), y + ((tx * 5 + k * 7) % 9), 1, 6)
      ctx.fillStyle = '#a87448'
      if (left) ctx.fillRect(x0 + 3, y + (lip ? 2 : 0), 2, T - (lip ? 4 : 0))
      if (lip) {
        ctx.fillStyle = '#d8b07a'
        ctx.fillRect(x0, y, w, 3)
        ctx.fillStyle = '#b08050'
        ctx.fillRect(x0 + (left ? 3 : 0), y + 1, w - 3, 1)
        ctx.fillStyle = PAL.green
        if (left) ctx.fillRect(x0 + 2, y - 2, 4, 2)
      }
      break
    }
    case '-': {
      ctx.fillStyle = '#3f8a3a'
      ctx.fillRect(x, y + 2, T, 8)
      ctx.fillStyle = '#6fcf4a'
      ctx.fillRect(x, y, T, 5)
      if (rows[ty][tx - 1] !== '-') circle(ctx, x + 3, y + 5, 5, '#5aaf40')
      if (rows[ty][tx + 1] !== '-') circle(ctx, x + T - 3, y + 5, 5, '#5aaf40')
      ctx.fillStyle = 'rgba(255,255,255,0.25)'
      ctx.fillRect(x, y, T, 1)
      break
    }
    case 'o': {
      const spin = Math.abs(Math.cos(t / 9 + tx * 0.5))
      ctx.fillStyle = '#b8860b'
      ctx.beginPath()
      ctx.ellipse(x + T / 2, y + T / 2, Math.max(1, 5 * spin), 7, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = PAL.yellow
      ctx.beginPath()
      ctx.ellipse(x + T / 2 - 0.5, y + T / 2, Math.max(0.5, 4 * spin), 6, 0, 0, Math.PI * 2)
      ctx.fill()
      if (spin > 0.4) {
        ctx.fillStyle = '#fff6c8'
        ctx.fillRect(x + T / 2 - 1, y + 4, 1.5, 6)
      }
      break
    }
    case '~': {
      const surface = rows[ty - 1]?.[tx] !== '~'
      ctx.fillStyle = '#c2361a'
      ctx.fillRect(x, y, T, T)
      if (surface) {
        ctx.fillStyle = '#ff8a2a'
        for (let i = 0; i < T; i += 2) {
          const h = 3 + Math.sin(t / 8 + (x + i) / 5) * 2
          ctx.fillRect(x + i, y + 4 - h, 2, h + 3)
        }
        ctx.fillStyle = '#ffd54a'
        ctx.fillRect(x, y + 5, T, 2)
      }
      break
    }
  }
}

function drawCastle(ctx: CanvasRenderingContext2D, cx: number, base: number, theme: Theme) {
  const w = 72
  const h = 64
  const x = cx - w / 2
  const y = base - h
  ctx.fillStyle = theme.brickDark
  ctx.fillRect(x, y + 20, w, h - 20)
  ctx.fillRect(x + 14, y, w - 28, 22)
  ctx.fillStyle = theme.brick
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 9; col += 1) {
      const bx = x + col * 8 + (row % 2) * 4
      const by = y + 20 + row * 6
      if (bx + 7 > x + w) continue
      ctx.fillRect(bx, by, 7, 5)
    }
  }
  for (let col = 0; col < 5; col += 1) ctx.fillRect(x + col * 16, y + 14, 8, 6)
  for (let col = 0; col < 3; col += 1) ctx.fillRect(x + 14 + col * 17, y - 6, 8, 6)
  ctx.fillStyle = '#0a0806'
  ctx.beginPath()
  ctx.moveTo(cx - 8, base)
  ctx.lineTo(cx - 8, base - 16)
  ctx.arc(cx, base - 16, 8, Math.PI, 0)
  ctx.lineTo(cx + 8, base)
  ctx.fill()
  ctx.fillRect(cx - 4, y + 4, 8, 10)
}

function drawFoes(ctx: CanvasRenderingContext2D, s: Ledge, t: number) {
  for (const foe of s.enemies) {
    if (!foe.alive) continue
    const x = foe.x - 1
    const bottom = foe.y + LEDGE_BODY.foeH
    const step = Math.floor(t / 10) % 2
    const flip = foe.vx > 0
    if (foe.flipped) {
      ctx.save()
      ctx.translate(x + 8, bottom - 8)
      ctx.scale(1, -1)
      const art = foe.kind === 'walker' ? WALKER[0] : foe.kind === 'spiny' ? SPINY[0] : SHELL
      const pal = foe.kind === 'walker' ? WALKER_PAL : foe.kind === 'spiny' ? SPINY_PAL : SHELL_PAL
      drawSprite(ctx, art, pal, -8, -art.length / 2)
      ctx.restore()
      continue
    }
    if (foe.kind === 'walker') {
      if (foe.gone > 0) drawSprite(ctx, WALKER_FLAT, WALKER_PAL, x, bottom - WALKER_FLAT.length)
      else drawSprite(ctx, WALKER[step], WALKER_PAL, x, bottom - 16, { flip: foe.vx < 0 })
    } else if (foe.kind === 'shell') {
      if (foe.shell) {
        const wobble = foe.shell === 1 && foe.grace === 0 ? 0 : 0
        drawSprite(ctx, SHELL, SHELL_PAL, x + wobble, bottom - SHELL.length)
        if (foe.shell === 2) {
          ctx.fillStyle = 'rgba(255,255,255,0.25)'
          ctx.fillRect(foe.vx > 0 ? x - 6 : x + 18, bottom - 6, 4, 2)
        }
      } else drawSprite(ctx, SHELLBACK[step], SHELL_PAL, x, bottom - 16, { flip: !flip })
    } else {
      drawSprite(ctx, SPINY[step], SPINY_PAL, x, bottom - SPINY[0].length, { flip: !flip })
    }
  }
}

function drawItemsBehind(ctx: CanvasRenderingContext2D, s: Ledge, t: number) {
  for (const item of s.items) if (item.kind !== 'pop' && item.rise > 0) drawItem(ctx, item.kind, item.x, item.y, t)
}

function drawItems(ctx: CanvasRenderingContext2D, s: Ledge, t: number) {
  for (const item of s.items) {
    if (item.kind === 'pop') {
      const spin = Math.abs(Math.cos(t / 3))
      ctx.fillStyle = PAL.yellow
      ctx.beginPath()
      ctx.ellipse(item.x + 4, item.y + 7, Math.max(1, 4 * spin), 6, 0, 0, Math.PI * 2)
      ctx.fill()
    } else if (item.rise <= 0) drawItem(ctx, item.kind, item.x, item.y, t)
  }
}

function drawItem(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, t: number) {
  const cx = x + 7
  const cy = y + 7
  if (kind === 'power') {
    // A glowing berry with a leaf.
    ctx.globalAlpha = 0.25 + Math.sin(t / 6) * 0.1
    circle(ctx, cx, cy + 1, 9, PAL.yellow)
    ctx.globalAlpha = 1
    circle(ctx, cx, cy + 1, 6.5, PAL.orange)
    circle(ctx, cx - 2, cy - 1, 2, '#ffe2b0')
    ctx.fillStyle = PAL.green
    ctx.beginPath()
    ctx.ellipse(cx + 3, cy - 6, 4, 2, -0.5, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = PAL.lime
    ctx.beginPath()
    ctx.moveTo(cx, cy + 7)
    ctx.bezierCurveTo(cx - 10, cy, cx - 6, cy - 8, cx, cy - 3)
    ctx.bezierCurveTo(cx + 6, cy - 8, cx + 10, cy, cx, cy + 7)
    ctx.fill()
    circle(ctx, cx - 3, cy - 2, 1.5, '#f4ffd8')
  }
}

function drawBars(ctx: CanvasRenderingContext2D, s: Ledge, t: number) {
  for (const bar of s.bars) {
    for (const [i, p] of ledgeBarPoints(bar).entries()) {
      if (i === 0) continue
      ctx.globalAlpha = 0.35
      circle(ctx, p.x, p.y, 6, PAL.orange)
      ctx.globalAlpha = 1
      circle(ctx, p.x, p.y, 3.6, i % 2 ? PAL.orange : PAL.yellow)
      circle(ctx, p.x, p.y, 1.6 + Math.sin(t / 3 + i) * 0.4, '#fff6c8')
    }
  }
}

function drawHero(ctx: CanvasRenderingContext2D, s: Ledge) {
  if (s.hidden) return
  if (s.invuln > 0 && Math.floor(s.invuln / 3) % 2 === 0 && !s.dying) return
  const pal = s.power ? POWER_PAL : HERO_PAL
  const x = s.x - 2
  const y = s.y - 1
  if (s.dying) {
    drawSprite(ctx, HERO_DEAD, HERO_PAL, x, y)
    return
  }
  let art = HERO_STAND
  let flip = s.face < 0
  if (s.goal && s.y + LEDGE_BODY.h < poleOf(s.rows).ty * TILE) art = HERO_JUMP
  else if (!s.grounded) art = HERO_JUMP
  else if (s.skid) {
    art = HERO_RUN[1]
    flip = !flip
  } else if (Math.abs(s.vx) > 0.15 || s.goal) art = HERO_RUN[Math.floor(s.stride) % 3]
  drawSprite(ctx, art, pal, x, y, { flip })
  if (s.power) {
    ctx.globalAlpha = 0.18
    circle(ctx, s.x + 6, s.y + 8, 12, PAL.yellow)
    ctx.globalAlpha = 1
  }
}

function drawOverlay(ctx: CanvasRenderingContext2D, s: Ledge, t: number) {
  // Coins live on the stage so the HUD stays one row on phones.
  ctx.fillStyle = 'rgba(10,12,8,0.45)'
  ctx.fillRect(6, 6, 40, 14)
  ctx.fillStyle = '#b8860b'
  ctx.beginPath()
  ctx.ellipse(14, 13, 4, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAL.yellow
  ctx.beginPath()
  ctx.ellipse(13.6, 13, 3, 4, 0, 0, Math.PI * 2)
  ctx.fill()
  text(ctx, `× ${s.coins}`, 21, 13.5, { size: 9, color: PAL.ink, align: 'left', weight: 800 })
  if (s.time <= 100 && s.time > 0 && !s.goal && Math.floor(t / 20) % 2 === 0) {
    text(ctx, `${s.time}`, W - 10, 14, { size: 11, color: PAL.red, align: 'right', weight: 800 })
  }
}
