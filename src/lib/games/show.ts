import { mulberry32 } from './random'

export type Picture =
  | 'sun'
  | 'house'
  | 'boat'
  | 'tree'
  | 'moon'
  | 'key'
  | 'star'
  | 'cloud'
  | 'cup'
  | 'fish'
  | 'apple'
  | 'umbrella'
  | 'rocket'
  | 'anchor'
  | 'mushroom'
  | 'bell'

export type Prompt = { prompt: string; answers: string[]; picture?: Picture }

/** Original clues. Faster answers score more, up to 10, in the style of a picture-and-text party quiz. */
export const CLUES: Prompt[] = [
  { prompt: 'What is this?', answers: ['sun'], picture: 'sun' },
  { prompt: 'What is this?', answers: ['house', 'home'], picture: 'house' },
  { prompt: 'What is this?', answers: ['boat', 'ship'], picture: 'boat' },
  { prompt: 'What is this?', answers: ['tree'], picture: 'tree' },
  { prompt: 'What is this?', answers: ['moon'], picture: 'moon' },
  { prompt: 'What is this?', answers: ['key'], picture: 'key' },
  { prompt: 'What is this?', answers: ['star'], picture: 'star' },
  { prompt: 'What is this?', answers: ['cloud'], picture: 'cloud' },
  { prompt: 'What is this?', answers: ['cup', 'mug'], picture: 'cup' },
  { prompt: 'What is this?', answers: ['fish'], picture: 'fish' },
  { prompt: 'What is this?', answers: ['apple'], picture: 'apple' },
  { prompt: 'What is this?', answers: ['umbrella', 'brolly'], picture: 'umbrella' },
  { prompt: 'What is this?', answers: ['rocket', 'spaceship', 'rocket ship'], picture: 'rocket' },
  { prompt: 'What is this?', answers: ['anchor'], picture: 'anchor' },
  { prompt: 'What is this?', answers: ['mushroom', 'toadstool'], picture: 'mushroom' },
  { prompt: 'What is this?', answers: ['bell'], picture: 'bell' },
  { prompt: 'Striped African horse.', answers: ['zebra'] },
  { prompt: 'Flightless bird of Antarctica.', answers: ['penguin'] },
  { prompt: 'Keyboard instrument with 88 keys.', answers: ['piano'] },
  { prompt: 'Frozen water.', answers: ['ice'] },
  { prompt: 'The red planet.', answers: ['mars'] },
  { prompt: 'Tool whose needle points north.', answers: ['compass'] },
  { prompt: 'Season that follows summer.', answers: ['autumn', 'fall'] },
  { prompt: 'A shape with three sides.', answers: ['triangle'] },
  { prompt: 'Insect that makes honey.', answers: ['bee', 'honeybee'] },
  { prompt: 'What a caterpillar becomes.', answers: ['butterfly'] },
  { prompt: 'The colour of an emerald.', answers: ['green'] },
  { prompt: 'Sport played at Wimbledon.', answers: ['tennis'] },
  { prompt: 'A young dog.', answers: ['puppy'] },
  { prompt: 'Animal that says moo.', answers: ['cow'] },
  { prompt: 'Largest ocean on Earth.', answers: ['pacific', 'pacific ocean'] },
  { prompt: 'A baby cat.', answers: ['kitten'] },
  { prompt: 'Opposite of north.', answers: ['south'] },
  { prompt: 'Instrument with six strings, often strummed.', answers: ['guitar'] },
  { prompt: 'Yellow fruit that monkeys are said to love.', answers: ['banana'] },
  { prompt: 'Number of days in a week.', answers: ['7', 'seven'] },
  { prompt: 'The day after Friday.', answers: ['saturday'] },
  { prompt: 'Gas we breathe in to live.', answers: ['oxygen'] },
  { prompt: 'Black and white bear from China.', answers: ['panda', 'giant panda'] },
  { prompt: 'Frozen dessert served in a cone.', answers: ['ice cream', 'icecream', 'gelato'] },
  { prompt: 'Chess piece shaped like a horse.', answers: ['knight'] },
  { prompt: 'Planet closest to the Sun.', answers: ['mercury'] },
  { prompt: 'Device that shows the time on a wrist.', answers: ['watch', 'wristwatch'] },
  { prompt: 'Sport with a shuttlecock.', answers: ['badminton'] },
  { prompt: 'Colour made by mixing blue and yellow.', answers: ['green'] },
  { prompt: 'The longest bone in the human body.', answers: ['femur', 'thigh bone', 'thighbone'] },
]

/** Original questions for a three-life quiz. The last player with a life wins. */
export const QUESTIONS: Prompt[] = [
  { prompt: 'Capital of Canada?', answers: ['Ottawa'] },
  { prompt: 'Largest planet in the solar system?', answers: ['Jupiter'] },
  { prompt: 'Who wrote Hamlet?', answers: ['Shakespeare', 'William Shakespeare'] },
  { prompt: 'Boiling point of water in Celsius?', answers: ['100'] },
  { prompt: 'Which continent is Egypt in?', answers: ['Africa'] },
  { prompt: 'How many sides does a hexagon have?', answers: ['6', 'six'] },
  { prompt: 'Metal with the symbol Fe?', answers: ['iron'] },
  { prompt: 'Ocean between Europe and the Americas?', answers: ['Atlantic', 'Atlantic Ocean'] },
  { prompt: 'Closest star to Earth?', answers: ['sun'] },
  { prompt: 'Year of the first crewed Moon landing?', answers: ['1969'] },
  { prompt: 'Hardest natural substance?', answers: ['diamond'] },
  { prompt: 'Planet with the Great Red Spot?', answers: ['Jupiter'] },
  { prompt: 'Process plants use to make food from sunlight?', answers: ['photosynthesis'] },
  { prompt: 'Currency of Japan?', answers: ['yen'] },
  { prompt: 'Tallest living land animal?', answers: ['giraffe'] },
  { prompt: 'Freezing point of water in Celsius?', answers: ['0', 'zero'] },
  { prompt: 'Country whose mainland is shaped like a boot?', answers: ['Italy'] },
  { prompt: 'Organ that pumps blood?', answers: ['heart'] },
  { prompt: 'How many continents are commonly counted?', answers: ['7', 'seven'] },
  { prompt: 'Chemical symbol for gold?', answers: ['Au'] },
  { prompt: 'Fastest land animal?', answers: ['cheetah'] },
  { prompt: 'Gas that plants take in for photosynthesis?', answers: ['carbon dioxide', 'CO2'] },
  { prompt: 'Capital of Japan?', answers: ['Tokyo'] },
  { prompt: 'Number of strings on a standard violin?', answers: ['4', 'four'] },
  { prompt: 'Capital of Australia?', answers: ['Canberra'] },
  { prompt: 'Smallest prime number?', answers: ['2', 'two'] },
  { prompt: 'Who painted the Mona Lisa?', answers: ['Leonardo da Vinci', 'da Vinci', 'Leonardo'] },
  { prompt: 'Longest river in Africa?', answers: ['Nile', 'the Nile'] },
  { prompt: 'Chemical symbol for sodium?', answers: ['Na'] },
  { prompt: 'Largest desert in the world, counting cold ones?', answers: ['Antarctica', 'Antarctic'] },
  { prompt: 'How many players a side in football (soccer)?', answers: ['11', 'eleven'] },
  { prompt: 'Square root of 81?', answers: ['9', 'nine'] },
  { prompt: 'Language with the most native speakers?', answers: ['Mandarin', 'Mandarin Chinese', 'Chinese'] },
  { prompt: 'Planet known for its rings?', answers: ['Saturn'] },
  { prompt: 'Capital of the United States?', answers: ['Washington', 'Washington DC', 'Washington D.C.'] },
  { prompt: 'What do bees collect from flowers?', answers: ['nectar', 'pollen'] },
  { prompt: 'How many minutes in two hours?', answers: ['120'] },
  { prompt: 'Author of the Harry Potter books?', answers: ['J. K. Rowling', 'Rowling', 'JK Rowling'] },
  { prompt: 'Hottest planet in the solar system?', answers: ['Venus'] },
  { prompt: 'Biggest planet’s largest moon?', answers: ['Ganymede'] },
]

export const CLUE_LIMIT_MS = 15_000
export const RIVAL_CHANCE = 0.62

export function normAnswer(value: string): string {
  const words = value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const trimmed = words[0] === 'the' ? words.slice(1) : words
  return trimmed.join('')
}

/** Edit distance, capped: returns `cap + 1` as soon as the strings differ by more. */
export function editDistance(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1
  let prev = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i]
    let low = i
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost)
      low = Math.min(low, row[j])
    }
    if (low > cap) return cap + 1
    prev = row
  }
  return prev[b.length]
}

/** Exact after normalising, or one slip in a word of 5+ letters (two in 9+). Numbers must be exact. */
export function answerMatches(value: string, answers: readonly string[]): boolean {
  const got = normAnswer(value)
  if (!got) return false
  return answers.some((answer) => {
    const want = normAnswer(answer)
    if (want === got) return true
    if (/\d/.test(want) || want.length < 5) return false
    return editDistance(got, want, 2) <= (want.length >= 9 ? 2 : 1)
  })
}

/** Letters revealed as time runs: none at first, the first letter at 40%, more at 70%. */
export function clueHint(answer: string, ratio: number): string {
  const letters = answer.split('')
  const open = (index: number, ch: string) => {
    if (!/[a-z0-9]/i.test(ch)) return true
    if (ratio >= 0.4 && index === 0) return true
    if (ratio >= 0.7 && index % 3 === 0) return true
    return false
  }
  return letters.map((ch, index) => (ch === ' ' ? ' ' : open(index, ch) ? ch.toUpperCase() : '_')).join(' ')
}

/** 10 for an instant answer, 1 just before the limit, 0 once time is up. */
export function clueScore(elapsedMs: number, limitMs = CLUE_LIMIT_MS): number {
  if (elapsedMs >= limitMs) return 0
  const ratio = 1 - Math.max(0, elapsedMs) / limitMs
  return Math.max(1, Math.min(10, Math.ceil(ratio * 10)))
}

export function orderPrompts(items: readonly Prompt[], seed: number): Prompt[] {
  const rand = mulberry32(seed)
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    const swap = copy[i]
    copy[i] = copy[j]
    copy[j] = swap
  }
  return copy
}

export function rivalCorrect(rand: () => number): boolean {
  return rand() < RIVAL_CHANCE
}

export type Lives = {
  you: number
  rival: number
  youRight: number
  rivalRight: number
  index: number
  over: '' | 'you' | 'rival' | 'draw'
}

export function freshLives(): Lives {
  return { you: 3, rival: 3, youRight: 0, rivalRight: 0, index: 0, over: '' }
}

export function stepLives(state: Lives, correct: boolean, rivalHit: boolean, total: number): Lives {
  if (state.over) return state
  const you = Math.max(0, state.you - (correct ? 0 : 1))
  const rival = Math.max(0, state.rival - (rivalHit ? 0 : 1))
  const youRight = state.youRight + (correct ? 1 : 0)
  const rivalRight = state.rivalRight + (rivalHit ? 1 : 0)
  const index = state.index + 1
  let over: Lives['over'] = ''
  if (you <= 0 && rival <= 0) over = 'draw'
  else if (you <= 0) over = 'rival'
  else if (rival <= 0) over = 'you'
  else if (index >= total) {
    if (youRight !== rivalRight) over = youRight > rivalRight ? 'you' : 'rival'
    else if (you !== rival) over = you > rival ? 'you' : 'rival'
    else over = 'draw'
  }
  return { you, rival, youRight, rivalRight, index, over }
}
