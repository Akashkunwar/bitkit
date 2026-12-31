import { gameRoot } from './roster'

/**
 * What a game controller does in each game. A controller is turned into the
 * keys a game already understands, so games do nothing for it. This file says
 * which button stands for which key, and reads the stick and buttons.
 */

type Pair = readonly [en: string, hi: string]

export type PadDir = 'up' | 'down' | 'left' | 'right'
export type PadButton = 'a' | 'b' | 'x' | 'y' | 'l' | 'r'
export type PadName = PadDir | PadButton | 'start' | `r-${PadDir}`

export type PadLayout = {
  /** What the stick and the d-pad do. Left out when they do nothing. */
  move?: Pair
  /**
   * One way at a time, for games that turn or step. Others also take two at
   * once, such as running and aiming up.
   */
  oneWay?: boolean
  buttons?: Partial<Record<PadButton, readonly [key: string, en: string, hi: string]>>
  /** Two players: the first steers with WASD, the second with the arrows. */
  two?: boolean
}

const STEER: Pair = ['steer', 'मोड़ें']
const MOVE: Pair = ['move', 'चलें']
const FIRE = (key = ' ') => [key, 'fire', 'गोली चलाएँ'] as const
const JUMP = (key = ' ') => [key, 'jump', 'कूदें'] as const
const UNDO = (key = 'u') => [key, 'undo', 'पिछली चाल वापस'] as const

const LAYOUTS: Record<string, PadLayout> = {
  snake: { move: STEER, oneWay: true },
  blocks: {
    move: ['move and drop', 'खिसकाएँ और गिराएँ'],
    oneWay: true,
    buttons: {
      a: ['x', 'rotate', 'घुमाएँ'],
      b: ['z', 'rotate the other way', 'उल्टा घुमाएँ'],
      x: ['c', 'hold', 'बाद के लिए रखें'],
      y: [' ', 'hard drop', 'तुरंत गिराएँ'],
    },
  },
  pong: { move: MOVE },
  breakout: { move: MOVE, buttons: { a: [' ', 'launch the ball', 'गेंद छोड़ें'] } },
  asteroids: {
    move: ['turn and thrust', 'मोड़ें और आगे बढ़ें'],
    buttons: { a: FIRE(), b: ['Shift', 'hyperspace', 'कहीं और पहुँचें'] },
  },
  cycles: { move: STEER, oneWay: true },
  flap: { buttons: { a: [' ', 'flap', 'पंख मारें'] } },
  hopper: { move: ['hop', 'फुदकें'], oneWay: true, buttons: { a: ['ArrowUp', 'hop forward', 'आगे फुदकें'] } },
  invaders: { move: MOVE, buttons: { a: FIRE() } },
  catch: { move: MOVE },
  lander: { move: ['turn', 'मोड़ें'], buttons: { a: [' ', 'fire the engine', 'इंजन चलाएँ'] } },
  runner: { buttons: { a: JUMP(), b: ['ArrowDown', 'duck', 'झुकें'] } },
  mole: { move: ['move the mallet', 'हथौड़ा चलाएँ'], oneWay: true, buttons: { a: [' ', 'whack', 'मारें'] } },
  stack: { buttons: { a: [' ', 'drop the slab', 'पटिया गिराएँ'] } },
  missile: {
    move: ['aim', 'निशाना लगाएँ'],
    buttons: {
      a: [' ', 'fire from the nearest base', 'सबसे पास वाले अड्डे से दागें'],
      l: ['z', 'left base', 'बायाँ अड्डा'],
      b: ['x', 'middle base', 'बीच का अड्डा'],
      r: ['c', 'right base', 'दायाँ अड्डा'],
    },
  },
  muncher: { move: STEER, oneWay: true },
  ledge: { move: MOVE, buttons: { a: JUMP(), b: ['x', 'hold to run', 'दौड़ने के लिए दबाए रखें'] } },
  raid: { move: ['run and aim', 'दौड़ें और निशाना लगाएँ'], buttons: { a: JUMP('x'), b: FIRE('z') } },
  rally: {
    move: ['steer and brake', 'मोड़ें और ब्रेक लगाएँ'],
    buttons: {
      a: ['ArrowUp', 'throttle', 'रफ़्तार बढ़ाएँ'],
      b: ['ArrowDown', 'brake', 'ब्रेक'],
      x: [' ', 'punch', 'मुक्का'],
    },
  },
  tanks: { move: ['drive', 'चलाएँ'], oneWay: true, buttons: { a: FIRE('z') } },
  blast: { move: ['walk', 'चलें'], oneWay: true, buttons: { a: [' ', 'drop a bomb', 'बम रखें'] } },
  brawl: {
    move: ['walk', 'चलें'],
    buttons: { a: ['c', 'jump', 'कूदें'], b: ['x', 'kick', 'लात'], x: ['z', 'punch', 'मुक्का'] },
  },
  squadron: { move: ['fly', 'उड़ें'], buttons: { a: FIRE('z'), b: ['x', 'roll', 'पलटी'] } },
  climb: { move: ['walk and climb', 'चलें और चढ़ें'], buttons: { a: JUMP() } },
  pins: {
    buttons: {
      l: ['ArrowLeft', 'left flipper', 'बायाँ फ्लिपर'],
      r: ['ArrowRight', 'right flipper', 'दायाँ फ्लिपर'],
      a: [' ', 'hold, then let go to launch', 'दबाए रखें, छोड़ते ही गेंद निकलेगी'],
    },
  },
  ring: {
    move: ['dodge, duck and aim up', 'बचें, झुकें और ऊपर निशाना लगाएँ'],
    buttons: {
      a: ['x', 'right punch', 'दायाँ मुक्का'],
      x: ['z', 'left punch', 'बायाँ मुक्का'],
      y: [' ', 'star uppercut', 'स्टार अपरकट'],
    },
  },
  haul: {
    move: ['gas and brake', 'गैस और ब्रेक'],
    buttons: { a: ['ArrowRight', 'gas', 'गैस'], b: ['ArrowLeft', 'brake', 'ब्रेक'] },
  },
  bound: { move: STEER },
  blob: { move: STEER, buttons: { a: [' ', 'split', 'बँटें'], b: ['e', 'eject mass', 'थोड़ा हिस्सा छोड़ें'] } },
  wyrm: { move: STEER, buttons: { a: [' ', 'boost', 'तेज़ चलें'] } },
  pit: { move: STEER },
  turf: { move: STEER, oneWay: true },
  repeat: {
    // The colours printed on many controllers.
    buttons: {
      a: ['1', 'green', 'हरा'],
      b: ['2', 'red', 'लाल'],
      y: ['3', 'yellow', 'पीला'],
      x: ['4', 'blue', 'नीला'],
    },
  },
  slide: { move: ['slide', 'खिसकाएँ'], oneWay: true, buttons: { b: UNDO() } },
  fifteen: { move: ['push a tile', 'टाइल खिसकाएँ'], oneWay: true },
  push: { move: ['walk and push', 'चलें और धकेलें'], oneWay: true, buttons: { b: UNDO('z') } },
  maze: { move: ['run', 'दौड़ें'], oneWay: true, buttons: { y: ['h', 'hint', 'संकेत'] } },
  lights: {
    move: MOVE,
    oneWay: true,
    buttons: { a: [' ', 'press', 'दबाएँ'], b: UNDO(), y: ['h', 'hint', 'संकेत'] },
  },
  pegs: { move: MOVE, oneWay: true, buttons: { a: [' ', 'pick', 'चुनें'], b: UNDO() } },
  mines: { move: MOVE, oneWay: true, buttons: { a: [' ', 'open', 'खोलें'], b: ['f', 'flag', 'झंडा'] } },
  connect: {
    move: ['aim', 'कॉलम चुनें'],
    oneWay: true,
    buttons: { a: [' ', 'drop', 'गिराएँ'], b: UNDO(), y: ['h', 'hint', 'संकेत'] },
  },
  higher: { move: ['higher or lower', 'ज़्यादा या कम'], oneWay: true },
}

const FOCUS_ONLY: PadLayout = { oneWay: true }

/** The layout of one game or level, or null for a game a controller has no buttons for. */
export function padLayout(id: string): PadLayout | null {
  const layout = LAYOUTS[gameRoot(id)]
  if (!layout) return null
  return id === 'pong.2p' || id === 'cycles.friend' ? { ...layout, two: true } : layout
}

/** What the reader uses: other games can still be started, and their squares walked through. */
export const layoutFor = (id: string): PadLayout => padLayout(id) ?? FOCUS_ONLY

/** Both ways of naming a button: letters, and the shapes on some controllers. */
export const PAD_LABELS: Record<PadButton, Pair> = {
  a: ['A / ✕', 'A / ✕'],
  b: ['B / ○', 'B / ○'],
  x: ['X / □', 'X / □'],
  y: ['Y / △', 'Y / △'],
  l: ['Left shoulder', 'बायाँ ऊपरी बटन'],
  r: ['Right shoulder', 'दायाँ ऊपरी बटन'],
}

/** [button, what it does] for the help, in the page's language. */
export function padHelp(id: string, hi: boolean): [string, string][] {
  const layout = padLayout(id)
  if (!layout) return []
  const at = hi ? 1 : 0
  const rows: [string, string][] = []
  if (layout.move) rows.push([hi ? 'स्टिक या डी-पैड' : 'Stick or d-pad', layout.move[at]])
  for (const [button, entry] of Object.entries(layout.buttons ?? {}))
    rows.push([PAD_LABELS[button as PadButton][at], entry[at + 1]])
  rows.push([hi ? 'स्टार्ट' : 'Start', hi ? 'शुरू करें, रोकें' : 'start, pause'])
  return rows
}

const ARROWS: Record<PadDir, string> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }
const LETTERS: Record<PadDir, string> = { up: 'w', down: 's', left: 'a', right: 'd' }

/** The parts of the browser's Gamepad this needs. */
export type PadState = {
  mapping: string
  axes: readonly number[]
  buttons: readonly { pressed: boolean; value: number }[]
}

/** A stick counts from here, and stops counting a little nearer the middle so it does not flutter. */
const ON = 0.5
const OFF = 0.35

function stickDirs(x: number, y: number, held: ReadonlySet<PadName>, prefix: '' | 'r-', oneWay: boolean): PadDir[] {
  const past = (value: number, dir: PadDir) => value > (held.has(`${prefix}${dir}` as PadName) ? OFF : ON)
  const out: PadDir[] = []
  const across: PadDir | null = past(-x, 'left') ? 'left' : past(x, 'right') ? 'right' : null
  const along: PadDir | null = past(-y, 'up') ? 'up' : past(y, 'down') ? 'down' : null
  if (across) out.push(across)
  if (along) out.push(along)
  if (oneWay && out.length === 2) {
    // The way being held keeps going until the other is clearly stronger.
    const lead = Math.abs(x) - Math.abs(y) + (held.has(`${prefix}${across}` as PadName) ? 0.15 : -0.15)
    return [lead > 0 ? out[0] : out[1]]
  }
  return out
}

/** Controllers without a standard layout often send the d-pad as one axis: eight steps round, and a value outside for none. */
function hatDirs(value: number | undefined): PadDir[] {
  if (value === undefined || value < -1.05 || value > 1.05) return []
  const step = Math.round(((value + 1) * 7) / 2)
  return (
    [
      ['up'],
      ['up', 'right'],
      ['right'],
      ['right', 'down'],
      ['down'],
      ['down', 'left'],
      ['left'],
      ['left', 'up'],
    ] as PadDir[][]
  )[step]
}

/** Everything held on a controller now. `held` is what was held a moment ago. */
export function readPad(pad: PadState, held: ReadonlySet<PadName>, oneWay: boolean): Set<PadName> {
  const out = new Set<PadName>()
  const down = (index: number) => {
    const button = pad.buttons[index]
    return !!button && (button.pressed || button.value > 0.5)
  }
  const names: [number, PadName][] = [
    [0, 'a'],
    [1, 'b'],
    [2, 'x'],
    [3, 'y'],
    [4, 'l'],
    [5, 'r'],
    [6, 'l'],
    [7, 'r'],
    [9, 'start'],
  ]
  for (const [index, name] of names) if (down(index)) out.add(name)
  const dirs: PadDir[] = []
  if (pad.mapping === 'standard') {
    ;(['up', 'down', 'left', 'right'] as const).forEach((dir, index) => down(12 + index) && dirs.push(dir))
    for (const dir of stickDirs(pad.axes[2] ?? 0, pad.axes[3] ?? 0, held, 'r-', oneWay)) out.add(`r-${dir}`)
  } else dirs.push(...hatDirs(pad.axes[9]))
  // The d-pad is the clearer sign of the two.
  if (!dirs.length) dirs.push(...stickDirs(pad.axes[0] ?? 0, pad.axes[1] ?? 0, held, '', oneWay))
  if (oneWay && dirs.length > 1) {
    const kept = dirs.find((dir) => !held.has(dir)) ?? dirs[0]
    dirs.splice(0, dirs.length, kept)
  }
  for (const dir of dirs) out.add(dir)
  return out
}

/**
 * The keys that what is held stands for. `slot` is 0 for the first controller.
 * With two players, two controllers steer one each, and a single one is shared:
 * the left stick for the first player, the right stick for the second.
 */
export function padKeys(layout: PadLayout, held: ReadonlySet<PadName>, slot: number, pads: number): Set<string> {
  const keys = new Set<string>()
  for (const name of held) {
    if (name === 'start') continue
    if (name.startsWith('r-')) {
      if (layout.two && pads === 1) keys.add(ARROWS[name.slice(2) as PadDir])
    } else if (name in ARROWS) {
      keys.add((layout.two && slot === 0 ? LETTERS : ARROWS)[name as PadDir])
    } else {
      const key = layout.buttons ? layout.buttons[name as PadButton]?.[0] : name === 'a' ? ' ' : undefined
      if (key) keys.add(key)
    }
  }
  return keys
}

/** Keys that repeat while held, as a keyboard repeats them. Fire and jump do not. */
export const REPEATS = new Set([...Object.values(ARROWS), ...Object.values(LETTERS)])
