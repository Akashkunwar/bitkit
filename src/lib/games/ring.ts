/**
 * Behind-the-boxer bouts against a ladder of four opponents. Every blow is
 * telegraphed: dodge or duck the last blow of a combination and the opponent
 * is left open for a flurry. Blocked punches and hits drain stamina, a clean
 * counter earns a star, and a star buys an uppercut that breaks the guard.
 * Each bout is three short rounds, won by knockout, three knockdowns in a
 * round, or on points.
 */

import { nextRandom } from './random'

export const RING_ROUND = 60 * 60
export const RING_ROUNDS = 3
export const RING_HEARTS = 24
export const RING_HP = 100
export const RING_TRIES = 2

export type RingSide = 'left' | 'right'
export type RingZone = 'high' | 'low'
export type RingBlow = 'jab' | 'hookL' | 'hookR' | 'body' | 'upper' | 'feint'
export type RingInput = {
  left: boolean
  right: boolean
  up: boolean
  down: boolean
  punchL: boolean
  punchR: boolean
  star: boolean
}
export const RING_IDLE: RingInput = {
  left: false,
  right: false,
  up: false,
  down: false,
  punchL: false,
  punchR: false,
  star: false,
}

export type RingFoe = {
  name: string
  tag: string
  hp: number
  /** Multiplies every wind-up; lower is faster. */
  tell: number
  /** Frames the opponent stays open after a dodged blow. */
  open: number
  power: number
  cool: [number, number]
  patterns: RingBlow[][]
}

export const RING_FOES: RingFoe[] = [
  {
    name: 'Dozy Doug',
    tag: 'Big swings, long yawns',
    hp: 100,
    tell: 1.45,
    open: 78,
    power: 0.8,
    cool: [80, 140],
    patterns: [['hookL'], ['hookR'], ['jab'], ['body'], ['hookL', 'hookR']],
  },
  {
    name: 'Vera Volt',
    tag: 'Quick jabs and a short fuse',
    hp: 120,
    tell: 0.95,
    open: 52,
    power: 0.9,
    cool: [44, 96],
    patterns: [['jab', 'jab'], ['jab', 'jab', 'jab'], ['hookR'], ['feint', 'jab'], ['body', 'jab'], ['hookL']],
  },
  {
    name: 'Big Bruno',
    tag: 'Body blows and a crushing uppercut',
    hp: 150,
    tell: 1.05,
    open: 54,
    power: 1.2,
    cool: [50, 104],
    patterns: [['body', 'body'], ['upper'], ['hookL', 'body'], ['hookR'], ['jab', 'upper'], ['body', 'hookL']],
  },
  {
    name: 'Count Mirage',
    tag: 'Feints first, hits later',
    hp: 170,
    tell: 0.88,
    open: 44,
    power: 1.15,
    cool: [36, 84],
    patterns: [
      ['feint', 'hookL'],
      ['feint', 'hookR'],
      ['jab', 'jab', 'upper'],
      ['hookL', 'hookR', 'body'],
      ['feint', 'feint', 'upper'],
      ['body', 'jab'],
    ],
  },
]

export const RING_BLOWS: Record<RingBlow, { tell: number; damage: number; name: string }> = {
  jab: { tell: 24, damage: 8, name: 'Jab' },
  hookL: { tell: 34, damage: 14, name: 'Hook' },
  hookR: { tell: 34, damage: 14, name: 'Hook' },
  body: { tell: 30, damage: 10, name: 'Body blow' },
  upper: { tell: 54, damage: 24, name: 'Uppercut' },
  feint: { tell: 26, damage: 0, name: 'Feint' },
}

/** Player timings in frames. A dodge avoids blows while its timer is above DODGE_SAFE. */
export const DODGE = 26
export const DODGE_SAFE = 8
const DUCK = 14
const PUNCH = 15
const PUNCH_HIT = 10
const UPPER = 32
const UPPER_HIT = 16
const HURT = 22
const STRIKE = 10
const RESULT = 210

export type PlayerPose = 'idle' | 'dodgeL' | 'dodgeR' | 'duck' | 'block' | 'punch' | 'upper' | 'hurt' | 'down'
export type OppPose = 'idle' | 'tell' | 'strike' | 'open' | 'hurt' | 'block' | 'taunt' | 'stun' | 'down'
export type RingMode = 'intro' | 'fight' | 'oppDown' | 'playerDown' | 'rest' | 'result'

export type RingPlayer = {
  hp: number
  hearts: number
  stars: number
  pose: PlayerPose
  timer: number
  hand: RingSide
  high: boolean
  buffer: { hand: RingSide; high: boolean } | null
  tired: number
  kd: number
  roundKd: number
  mash: number
  need: number
  flash: number
}

export type RingOpp = {
  hp: number
  max: number
  pose: OppPose
  timer: number
  tellMax: number
  blow: RingBlow | null
  queue: RingBlow[]
  feintSide: RingSide
  guard: RingZone
  whiffed: boolean
  landed: boolean
  openHits: number
  idleHits: number
  flash: number
  recoil: number
  kd: number
  roundKd: number
  riseAt: number
}

export type RingEventType =
  | 'tell'
  | 'feint'
  | 'strike'
  | 'dodge'
  | 'guard'
  | 'break'
  | 'hurt'
  | 'swing'
  | 'land'
  | 'counter'
  | 'blocked'
  | 'star'
  | 'upper'
  | 'tired'
  | 'rested'
  | 'open'
  | 'down'
  | 'pdown'
  | 'count'
  | 'rise'
  | 'prise'
  | 'mash'
  | 'bell'
  | 'ko'
  | 'tko'
  | 'decision'
  | 'lose'
  | 'next'
  | 'rematch'
  | 'won'

export type RingEvent = { type: RingEventType; value?: number; side?: RingSide; high?: boolean; blow?: RingBlow }

export type Ring = {
  foe: number
  round: number
  clock: number
  mode: RingMode
  modeTimer: number
  count: number
  result: '' | 'win' | 'loss'
  how: '' | 'ko' | 'tko' | 'decision'
  score: number
  tries: number
  pointsFor: number
  pointsAgainst: number
  player: RingPlayer
  opp: RingOpp
  holding: RingInput
  seed: number
  tick: number
  won: boolean
  dead: boolean
  events: RingEvent[]
}

function bout(foe: number, score: number, tries: number, seed: number): Ring {
  const def = RING_FOES[foe]
  return {
    foe,
    round: 1,
    clock: RING_ROUND,
    mode: 'intro',
    modeTimer: 150,
    count: 0,
    result: '',
    how: '',
    score,
    tries,
    pointsFor: 0,
    pointsAgainst: 0,
    player: {
      hp: RING_HP,
      hearts: RING_HEARTS,
      stars: 0,
      pose: 'idle',
      timer: 0,
      hand: 'left',
      high: true,
      buffer: null,
      tired: 0,
      kd: 0,
      roundKd: 0,
      mash: 0,
      need: 0,
      flash: 0,
    },
    opp: {
      hp: def.hp,
      max: def.hp,
      pose: 'idle',
      timer: 70,
      tellMax: 1,
      blow: null,
      queue: [],
      feintSide: 'left',
      guard: 'high',
      whiffed: false,
      landed: false,
      openHits: 0,
      idleHits: 0,
      flash: 0,
      recoil: 0,
      kd: 0,
      roundKd: 0,
      riseAt: 99,
    },
    holding: { ...RING_IDLE },
    seed,
    tick: 0,
    won: false,
    dead: false,
    events: [],
  }
}

export function freshRing(seed = 7): Ring {
  return bout(0, 0, RING_TRIES, seed)
}

/** The same run, starting at another opponent. For tests and practice. */
export function ringAt(foe: number, seed = 7): Ring {
  return bout(Math.max(0, Math.min(RING_FOES.length - 1, foe)), 0, RING_TRIES, seed)
}

function rand(s: Ring): number {
  const next = nextRandom(s.seed)
  s.seed = next.seed
  return next.value
}

function clone(state: Ring): Ring {
  return {
    ...state,
    player: { ...state.player },
    opp: { ...state.opp, queue: [...state.opp.queue] },
    holding: { ...state.holding },
    events: [],
  }
}

/* ---------- Opponent ---------- */

function rest(s: Ring, extra = 0) {
  const o = s.opp
  const [lo, hi] = RING_FOES[s.foe].cool
  const pace = 1 - 0.1 * (s.round - 1)
  o.pose = 'idle'
  o.blow = null
  o.queue = []
  o.timer = Math.round((lo + rand(s) * (hi - lo)) * pace) + extra
  if (rand(s) < 0.4) o.guard = o.guard === 'high' ? 'low' : 'high'
}

function nextBlow(s: Ring, chained: boolean, quick = false) {
  const o = s.opp
  const blow = o.queue.shift()
  if (!blow) {
    rest(s)
    return
  }
  const def = RING_FOES[s.foe]
  const pace = 1 - 0.05 * (s.round - 1)
  const base = RING_BLOWS[blow].tell * def.tell * pace * (chained ? 0.72 : 1)
  o.blow = blow
  o.pose = 'tell'
  o.timer = Math.max(14, Math.round(quick ? 16 : base))
  o.tellMax = o.timer
  o.whiffed = false
  o.landed = false
  if (blow === 'feint') o.feintSide = rand(s) < 0.5 ? 'left' : 'right'
  s.events.push({ type: 'tell', blow })
}

function startCombo(s: Ring) {
  const patterns = RING_FOES[s.foe].patterns
  s.opp.queue = [...patterns[Math.floor(rand(s) * patterns.length)]]
  nextBlow(s, false)
}

function dodgeSide(p: RingPlayer): RingSide | null {
  if (p.timer <= DODGE_SAFE) return null
  return p.pose === 'dodgeL' ? 'left' : p.pose === 'dodgeR' ? 'right' : null
}

/** How the player meets a blow. Hooks come from one side: dodge away from them. */
export function defend(blow: RingBlow, p: RingPlayer): 'dodge' | 'block' | 'break' | 'hit' {
  const dodge = dodgeSide(p)
  const duck = p.pose === 'duck'
  const block = p.pose === 'block'
  switch (blow) {
    case 'hookL':
      if (dodge === 'right' || duck) return 'dodge'
      return block ? 'block' : 'hit'
    case 'hookR':
      if (dodge === 'left' || duck) return 'dodge'
      return block ? 'block' : 'hit'
    case 'jab':
      if (dodge || duck) return 'dodge'
      return block ? 'block' : 'hit'
    case 'body':
      if (dodge) return 'dodge'
      return block ? 'block' : 'hit'
    case 'upper':
      if (dodge) return 'dodge'
      return block ? 'break' : 'hit'
    default:
      return 'dodge'
  }
}

function hurtPlayer(s: Ring, amount: number) {
  const p = s.player
  p.hp = Math.max(0, p.hp - amount)
  p.stars = 0
  p.flash = 10
  p.pose = 'hurt'
  p.timer = HURT
  p.buffer = null
  spendHeart(s, 2)
  s.pointsAgainst += amount
  if (p.hp <= 0) playerDown(s)
}

function resolve(s: Ring) {
  const o = s.opp
  const p = s.player
  const blow = o.blow ?? 'jab'
  const amount = Math.round(RING_BLOWS[blow].damage * RING_FOES[s.foe].power)
  const outcome = defend(blow, p)
  s.events.push({ type: 'strike', blow })
  if (outcome === 'dodge') {
    o.whiffed = true
    s.score += 10
    s.events.push({ type: 'dodge', blow })
    if (p.tired) {
      p.tired = 0
      p.hearts = Math.max(p.hearts, 8)
      s.events.push({ type: 'rested' })
    }
  } else if (outcome === 'block') {
    const chip = blow === 'hookL' || blow === 'hookR' ? Math.round(amount * 0.25) : 0
    p.hp = Math.max(1, p.hp - chip)
    s.pointsAgainst += chip
    spendHeart(s, chip ? 2 : 1)
    s.events.push({ type: 'guard', blow })
  } else {
    o.landed = true
    s.events.push({ type: outcome === 'break' ? 'break' : 'hurt', blow, value: amount })
    hurtPlayer(s, amount)
  }
}

function stepOpp(s: Ring) {
  const o = s.opp
  o.flash = Math.max(0, o.flash - 1)
  o.recoil *= 0.8
  if (Math.abs(o.recoil) < 0.05) o.recoil = 0
  o.timer -= 1
  if (o.timer > 0) return
  switch (o.pose) {
    case 'idle':
      startCombo(s)
      break
    case 'tell':
      if (o.blow === 'feint') {
        s.events.push({ type: 'feint' })
        if (o.queue.length) nextBlow(s, true)
        else rest(s)
        break
      }
      o.pose = 'strike'
      o.timer = STRIKE
      resolve(s)
      break
    case 'strike':
      if (s.mode !== 'fight') break
      if (o.queue.length) nextBlow(s, true)
      else if (o.whiffed) {
        o.pose = 'open'
        o.timer = Math.round(RING_FOES[s.foe].open * (1 - 0.06 * (s.round - 1)))
        o.openHits = 0
        s.events.push({ type: 'open' })
      } else if (o.landed) {
        o.pose = 'taunt'
        o.timer = 44
      } else rest(s, -20)
      break
    case 'hurt':
      if (o.idleHits >= 2) {
        // Two cheap shots in a row draw a quick counter.
        o.idleHits = 0
        o.queue = ['jab']
        nextBlow(s, false, true)
      } else rest(s, -10)
      break
    case 'open':
    case 'block':
    case 'taunt':
    case 'stun':
      rest(s, o.pose === 'open' ? -30 : -14)
      break
    default:
      break
  }
}

/* ---------- Player ---------- */

function spendHeart(s: Ring, amount: number) {
  const p = s.player
  if (p.tired) return
  p.hearts = Math.max(0, p.hearts - amount)
  if (p.hearts === 0) {
    p.tired = 240
    s.events.push({ type: 'tired' })
  }
}

function land(s: Ring, amount: number, counter: boolean) {
  const o = s.opp
  const p = s.player
  o.hp = Math.max(0, o.hp - amount)
  o.flash = 7
  o.recoil = p.hand === 'left' ? 1 : -1
  s.pointsFor += amount
  s.score += amount * (counter ? 12 : 5)
  s.events.push({ type: counter ? 'counter' : 'land', value: amount, side: p.hand, high: p.high })
  if (o.hp <= 0) oppDown(s)
}

function punchLands(s: Ring) {
  const o = s.opp
  const p = s.player
  if (s.mode !== 'fight') return
  const zone: RingZone = p.high ? 'high' : 'low'
  if (o.pose === 'open' || o.pose === 'stun') {
    if (o.pose === 'open') {
      o.openHits += 1
      if (o.openHits === 1 && p.stars < 3) {
        p.stars += 1
        s.events.push({ type: 'star', value: p.stars })
      }
    }
    land(s, p.high ? 6 : 5, true)
    if (o.pose === 'open' && o.openHits >= 4) {
      o.pose = 'block'
      o.guard = zone
      o.timer = 18
    }
    return
  }
  if ((o.pose === 'idle' || o.pose === 'taunt' || o.pose === 'hurt') && o.guard !== zone) {
    o.idleHits += 1
    land(s, p.high ? 4 : 3, false)
    if (s.mode === 'fight') {
      o.pose = 'hurt'
      o.timer = 12
      o.guard = zone
    }
    return
  }
  if (o.pose === 'strike') return
  // Into the guard, or into a wind-up: blocked, and it costs stamina.
  if (o.pose !== 'tell') {
    o.pose = 'block'
    o.timer = 14
    o.guard = zone
  }
  spendHeart(s, 1)
  s.events.push({ type: 'blocked', side: p.hand, high: p.high })
}

function upperLands(s: Ring) {
  const o = s.opp
  if (s.mode !== 'fight' || o.pose === 'strike') return
  const amount = o.pose === 'open' ? 26 : 20
  s.events.push({ type: 'upper', value: amount })
  o.queue = []
  o.blow = null
  land(s, amount, true)
  if (s.mode === 'fight') {
    o.pose = 'stun'
    o.timer = 46
  }
}

function startPunch(s: Ring, hand: RingSide, high: boolean) {
  const p = s.player
  if (p.tired) {
    s.events.push({ type: 'tired' })
    return
  }
  p.pose = 'punch'
  p.timer = PUNCH
  p.hand = hand
  p.high = high
  p.buffer = null
  s.events.push({ type: 'swing', side: hand, high })
}

function stepPlayer(s: Ring, input: RingInput, was: RingInput) {
  const p = s.player
  const press = (key: keyof RingInput) => input[key] && !was[key]
  p.flash = Math.max(0, p.flash - 1)
  if (p.tired) p.tired -= 1
  if (p.tired === 0 && p.hearts === 0) {
    p.hearts = 8
    s.events.push({ type: 'rested' })
  }
  if (p.timer > 0) p.timer -= 1
  const punchPress = press('punchL') ? 'left' : press('punchR') ? 'right' : null

  switch (p.pose) {
    case 'hurt':
      if (p.timer > 0) return
      p.pose = 'idle'
      break
    case 'dodgeL':
    case 'dodgeR':
    case 'duck': {
      // A punch pressed while slipping is kept and thrown as soon as the slip is over.
      if (punchPress) p.buffer = { hand: punchPress, high: input.up }
      const done = p.pose === 'duck' ? p.timer <= 0 : p.timer <= DODGE_SAFE
      if (done && p.buffer && !p.tired) {
        startPunch(s, p.buffer.hand, p.buffer.high)
        return
      }
      if (p.timer > 0) return
      p.buffer = null
      if (p.pose !== 'duck') {
        p.pose = 'idle'
        break
      }
      p.pose = input.down ? 'block' : 'idle'
      if (p.pose === 'block') return
      break
    }
    case 'block':
      if (input.down && !press('left') && !press('right')) return
      p.pose = 'idle'
      break
    case 'punch':
      if (p.timer === PUNCH_HIT) punchLands(s)
      if (punchPress && p.timer <= 7) p.buffer = { hand: punchPress, high: input.up }
      if (p.timer > 0) return
      p.pose = 'idle'
      if (p.buffer && s.mode === 'fight') {
        startPunch(s, p.buffer.hand, p.buffer.high)
        return
      }
      break
    case 'upper':
      if (p.timer === UPPER_HIT) upperLands(s)
      if (p.timer > 0) return
      p.pose = 'idle'
      break
    default:
      break
  }

  if (press('left')) {
    p.pose = 'dodgeL'
    p.timer = DODGE
  } else if (press('right')) {
    p.pose = 'dodgeR'
    p.timer = DODGE
  } else if (press('down')) {
    p.pose = 'duck'
    p.timer = DUCK
  } else if (input.down) {
    p.pose = 'block'
  } else if (press('star') && p.stars > 0 && !p.tired) {
    p.stars -= 1
    p.pose = 'upper'
    p.timer = UPPER
    s.events.push({ type: 'swing', side: 'right', high: true })
  } else if (punchPress) startPunch(s, punchPress, input.up)
}

/* ---------- Knockdowns, rounds, and results ---------- */

function oppDown(s: Ring) {
  const o = s.opp
  o.pose = 'down'
  o.queue = []
  o.blow = null
  o.kd += 1
  o.roundKd += 1
  s.score += 500
  s.count = 0
  s.events.push({ type: 'down' })
  if (o.roundKd >= 3) {
    finish(s, 'win', 'tko')
    return
  }
  const first = o.kd === 1
  o.riseAt = o.kd >= 3 ? 99 : first ? 2 + Math.floor(rand(s) * 4) : 5 + Math.floor(rand(s) * 4)
  s.mode = 'oppDown'
  s.modeTimer = 70
}

function playerDown(s: Ring) {
  const p = s.player
  p.pose = 'down'
  p.kd += 1
  p.roundKd += 1
  p.mash = 0
  p.need = 6 + (p.kd - 1) * 5
  p.buffer = null
  s.count = 0
  s.events.push({ type: 'pdown' })
  if (p.roundKd >= 3) {
    finish(s, 'loss', 'tko')
    return
  }
  s.mode = 'playerDown'
  s.modeTimer = 70
}

function finish(s: Ring, result: 'win' | 'loss', how: 'ko' | 'tko' | 'decision') {
  s.mode = 'result'
  s.modeTimer = RESULT
  s.result = result
  s.how = how
  if (result === 'win') {
    if (how !== 'decision') s.score += 1000 + Math.ceil(s.clock / 60) * 10 + (RING_ROUNDS - s.round) * 300
    else s.score += 500
    s.events.push({ type: how === 'decision' ? 'decision' : how })
  } else s.events.push({ type: 'lose', value: how === 'decision' ? 0 : 1 })
}

function endRound(s: Ring) {
  s.events.push({ type: 'bell' })
  if (s.round >= RING_ROUNDS) {
    finish(s, s.pointsFor > s.pointsAgainst ? 'win' : 'loss', 'decision')
    return
  }
  s.round += 1
  s.mode = 'rest'
  s.modeTimer = 170
  const p = s.player
  const o = s.opp
  p.hp = Math.min(RING_HP, p.hp + 30)
  p.hearts = RING_HEARTS
  p.tired = 0
  p.pose = 'idle'
  p.timer = 0
  p.roundKd = 0
  o.hp = Math.min(o.max, o.hp + 12)
  o.roundKd = 0
  o.pose = 'idle'
  o.queue = []
  o.blow = null
  o.timer = 70
}

function stepCount(s: Ring) {
  s.modeTimer -= 1
  if (s.modeTimer > 0) return false
  s.count += 1
  s.modeTimer = 50
  s.events.push({ type: 'count', value: s.count })
  return true
}

export function stepRing(state: Ring, input: RingInput = RING_IDLE): Ring {
  if (state.dead || state.won) return state
  const s = clone(state)
  const was = state.holding
  s.holding = { ...input }
  s.tick += 1

  switch (s.mode) {
    case 'intro':
    case 'rest':
      s.modeTimer -= 1
      if (s.modeTimer <= 0) {
        s.mode = 'fight'
        s.clock = RING_ROUND
        s.events.push({ type: 'bell' })
      }
      return s
    case 'fight':
      stepPlayer(s, input, was)
      if (s.mode === 'fight') stepOpp(s)
      if (s.mode === 'fight') {
        s.clock -= 1
        if (s.clock <= 0) endRound(s)
      }
      return s
    case 'oppDown': {
      s.player.flash = Math.max(0, s.player.flash - 1)
      if (s.player.timer > 0) s.player.timer -= 1
      else s.player.pose = 'idle'
      if (!stepCount(s)) return s
      const o = s.opp
      if (s.count >= o.riseAt && s.count < 10) {
        o.hp = Math.round(o.max * (o.kd === 1 ? 0.7 : 0.5))
        o.pose = 'taunt'
        o.timer = 60
        o.flash = 0
        s.mode = 'fight'
        s.events.push({ type: 'rise' })
      } else if (s.count >= 10) finish(s, 'win', 'ko')
      return s
    }
    case 'playerDown': {
      const p = s.player
      const mashed = (['punchL', 'punchR', 'star', 'up'] as const).some((key) => input[key] && !was[key])
      if (mashed) {
        p.mash += 1
        s.events.push({ type: 'mash', value: Math.min(1, p.mash / p.need) })
      }
      if (!stepCount(s)) return s
      if (p.mash >= p.need && s.count >= 2 && s.count < 10) {
        p.hp = [55, 40, 28][Math.min(2, p.kd - 1)]
        p.pose = 'idle'
        p.timer = 0
        p.hearts = Math.max(p.hearts, 10)
        p.tired = 0
        s.opp.pose = 'taunt'
        s.opp.timer = 50
        s.opp.queue = []
        s.mode = 'fight'
        s.events.push({ type: 'prise' })
      } else if (s.count >= 10) finish(s, 'loss', 'ko')
      return s
    }
    case 'result':
      s.modeTimer -= 1
      if (s.modeTimer > 0) return s
      if (s.result === 'win') {
        if (s.foe + 1 >= RING_FOES.length) {
          s.won = true
          s.events.push({ type: 'won' })
          return s
        }
        const next = bout(s.foe + 1, s.score, s.tries, s.seed)
        next.events = [{ type: 'next', value: next.foe }]
        return next
      }
      if (s.tries > 0) {
        const again = bout(s.foe, s.score, s.tries - 1, s.seed)
        again.events = [{ type: 'rematch', value: again.tries }]
        return again
      }
      s.dead = true
      return s
  }
  return s
}
