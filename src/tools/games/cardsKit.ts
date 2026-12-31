/** Card names and glyphs shared by the card games. */

// The text presentation selector keeps phones from drawing suits as emoji.
export const SUITS = ['\u2665\uFE0E', '\u2666\uFE0E', '\u2663\uFE0E', '\u2660\uFE0E']
export const SUIT_NAMES = ['hearts', 'diamonds', 'clubs', 'spades']
export const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const RANK_NAMES = ['', 'Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King']

export function cardName(rank: number, suit: number) {
  return `${RANK_NAMES[rank]} of ${SUIT_NAMES[suit]}`
}
