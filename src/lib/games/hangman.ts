/** Hangman words by category. Spaces and hyphens are shown from the start. */
export const HANGMAN_WORDS = {
  Animals: [
    'PENGUIN',
    'GIRAFFE',
    'DOLPHIN',
    'CHEETAH',
    'HEDGEHOG',
    'OCTOPUS',
    'FLAMINGO',
    'KANGAROO',
    'TORTOISE',
    'BUTTERFLY',
    'PORCUPINE',
    'CHAMELEON',
    'RHINOCEROS',
    'SQUIRREL',
    'BADGER',
    'LOBSTER',
    'PEACOCK',
    'WALRUS',
    'JELLYFISH',
    'ARMADILLO',
    'OSTRICH',
    'PANTHER',
    'MEERKAT',
    'SEAHORSE',
  ],
  Food: [
    'PANCAKE',
    'AVOCADO',
    'BROCCOLI',
    'CINNAMON',
    'DUMPLING',
    'LASAGNA',
    'MUSHROOM',
    'PRETZEL',
    'RASPBERRY',
    'SPAGHETTI',
    'TORTILLA',
    'CROISSANT',
    'PINEAPPLE',
    'CHEESECAKE',
    'OMELETTE',
    'COCONUT',
    'MERINGUE',
    'BLUEBERRY',
    'CUCUMBER',
    'ARTICHOKE',
    'POPCORN',
    'TOFFEE',
    'APRICOT',
    'HOT DOG',
  ],
  Places: [
    'NORWAY',
    'MOROCCO',
    'PORTUGAL',
    'ICELAND',
    'MEXICO',
    'KENYA',
    'VIETNAM',
    'ARGENTINA',
    'AUSTRALIA',
    'SINGAPORE',
    'MADAGASCAR',
    'SWITZERLAND',
    'PERU',
    'NEPAL',
    'CANADA',
    'EGYPT',
    'NEW ZEALAND',
    'BRAZIL',
    'GREECE',
    'JAPAN',
    'MONGOLIA',
    'FINLAND',
    'JAMAICA',
    'CHILE',
  ],
  Science: [
    'GRAVITY',
    'MOLECULE',
    'ELECTRON',
    'TELESCOPE',
    'VOLCANO',
    'GALAXY',
    'MAGNET',
    'OXYGEN',
    'FOSSIL',
    'NEUTRON',
    'ECLIPSE',
    'PHOTON',
    'GLACIER',
    'NEBULA',
    'CRYSTAL',
    'ENZYME',
    'PLANKTON',
    'ASTEROID',
    'MICROSCOPE',
    'HYDROGEN',
    'THERMOMETER',
    'BLACK HOLE',
    'COMET',
    'QUASAR',
  ],
  Things: [
    'UMBRELLA',
    'LANTERN',
    'BACKPACK',
    'COMPASS',
    'TRAMPOLINE',
    'KEYBOARD',
    'HAMMOCK',
    'TYPEWRITER',
    'BICYCLE',
    'SUITCASE',
    'CANDLE',
    'TELEPHONE',
    'ACCORDION',
    'BINOCULARS',
    'SKATEBOARD',
    'PADLOCK',
    'WHISTLE',
    'TEAPOT',
    'HOURGLASS',
    'SCISSORS',
    'KALEIDOSCOPE',
    'PARACHUTE',
    'JIGSAW',
    'YO-YO',
  ],
  Sports: [
    'BADMINTON',
    'CRICKET',
    'ARCHERY',
    'FENCING',
    'GYMNASTICS',
    'LACROSSE',
    'MARATHON',
    'ROWING',
    'SURFING',
    'VOLLEYBALL',
    'BOWLING',
    'CYCLING',
    'HOCKEY',
    'JUDO',
    'KARATE',
    'TRIATHLON',
    'SNOWBOARD',
    'WATER POLO',
    'CURLING',
    'BASEBALL',
    'TENNIS',
    'SAILING',
    'DIVING',
    'SQUASH',
  ],
} as const

export type HangmanCategory = keyof typeof HANGMAN_WORDS
export const HANGMAN_CATEGORIES = Object.keys(HANGMAN_WORDS) as HangmanCategory[]
export const HANGMAN_LIVES = 6

export type Hangman = { word: string; category: HangmanCategory; guessed: string[]; misses: number }

function isLetter(char: string) {
  return char >= 'A' && char <= 'Z'
}

/** A word from `category`, or from any category when none is given. */
export function freshHangman(rand: () => number, category?: HangmanCategory): Hangman {
  const from = category ?? HANGMAN_CATEGORIES[Math.floor(rand() * HANGMAN_CATEGORIES.length)]
  const list = HANGMAN_WORDS[from]
  return { word: list[Math.floor(rand() * list.length)], category: from, guessed: [], misses: 0 }
}

export function lostHangman(state: Hangman) {
  return state.misses >= HANGMAN_LIVES
}

export function guessLetter(state: Hangman, letter: string): Hangman {
  const mark = letter.toUpperCase()
  if (!isLetter(mark) || mark.length !== 1) return state
  if (lostHangman(state) || state.guessed.includes(mark) || wonHangman(state)) return state
  const guessed = state.guessed.concat(mark)
  const misses = state.word.includes(mark) ? state.misses : state.misses + 1
  return { ...state, guessed, misses }
}

export function wonHangman(state: Hangman) {
  return state.word.split('').every((letter) => !isLetter(letter) || state.guessed.includes(letter))
}
