export type RaceMode = 'horse' | 'duck' | 'reindeer' | 'marble' | 'country'

export const RACES: { mode: RaceMode; label: string; noun: string; initial: string }[] = [
  { mode: 'horse', label: 'Horses', noun: 'Horses', initial: 'Chestnut\nBay\nGrey\nPinto\nDun' },
  { mode: 'duck', label: 'Ducks', noun: 'Ducks', initial: 'Mallard\nTeal\nPintail\nWigeon\nEider' },
  { mode: 'reindeer', label: 'Reindeer', noun: 'Reindeer', initial: 'Comet\nFrost\nTinsel\nJuniper\nEmber' },
  { mode: 'marble', label: 'Marbles', noun: 'Marbles', initial: 'Red\nBlue\nGreen\nGold\nViolet' },
  { mode: 'country', label: 'Countries', noun: 'Countries', initial: 'Kenya\nJapan\nBrazil\nNorway\nCanada' },
]

export function splitList(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export function clampCount(raw: string, max: number): number {
  const value = Number(raw)
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(max, Math.floor(value)))
}
