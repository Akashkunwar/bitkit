/**
 * How to play each game better, in English: shown in the How to play panel and
 * under the game. Keep the same games and the same number of tips as tipsHi.ts,
 * and leave the rules themselves to en.ts.
 */
export const TIPS: Record<string, string[]> = {
  snake: [
    'Go up and down the board in long, even lines once you are long. Nothing is trapped that way.',
    'Before you go for an apple, look for the way out after it.',
    'Your tail moves on as you do, so a square it covers now may be free when you get there.',
  ],
  blocks: [
    'Keep the top flat. One deep hole needs one special piece, and two of them need luck.',
    'Look at the next piece before you place this one.',
    'When the stack gets high, clear single rows. The big score can wait.',
  ],
  pong: [
    'Go back to the middle after every hit. From there both corners are the same distance away.',
    'Aim for the side your opponent has just left.',
    'Return a fast ball with the middle of the paddle, and save the edges for slow ones.',
  ],
  breakout: [
    'Open a gap at one side early. A ball above the bricks does the work for you.',
    'Let a capsule go if fetching it means losing the ball.',
    'When few bricks are left, change the angle on every hit, or the ball can circle the same path.',
  ],
  mines: [
    'Start with numbers beside a single closed square. That square must be a mine.',
    'Two numbers next to each other share squares. Take the smaller from the larger to see what is left over.',
    'If you have to guess, look at the number of mines left. Late in the game it often settles the question.',
  ],
  slide: [
    'Use only two or three directions, so that your largest tile never leaves its corner.',
    'Keep the row with your largest tile full. Then a slide along it moves nothing out of place.',
    'Line the tiles up by size, each next to the one twice as large. One small join then runs through them all.',
  ],
  memory: [
    'Turn over a card you do not know first. If you know its pair, the second card is a sure match.',
    'Go through the grid in order, row by row. Places are easier to remember than pictures.',
    'Give each card a word and a place, such as “star, top left”.',
  ],
  tictactoe: [
    'Start in a corner. It leaves the other side only one safe answer: the centre.',
    'If they start in a corner, take the centre. If they start in the centre, take a corner.',
    'Every turn, look first for a win, then for a block, then for two lines at once.',
  ],
  asteroids: [
    'Move in short taps. Speed is easy to gain and hard to lose.',
    'Stay near the middle, where you have time to see what comes in from each edge.',
    'Clear one large rock completely before you break the next, or the screen fills with small ones.',
  ],
  ships: [
    'Fire in a chequered pattern. Every ship covers at least two squares, so it must touch one of them.',
    'Once the two-square ship is sunk, you can leave wider gaps between shots.',
    'Do not put all your ships along the edge, and do not let them touch: one search would find two.',
  ],
  cycles: [
    'Use your own wall as a shield and run along it closely. That leaves the open space to you.',
    'When you are shut in, go back and forth in tight lines to last longer than the others.',
    'Think of the space each side can still reach. The larger space nearly always wins.',
  ],
  draughts: [
    'Swap pieces when you have more of them. Four against three is much stronger than ten against nine.',
    'Move pieces up in pairs, one behind the other, so that no jump over the front one is possible.',
    'You must take when you can, and so must they. Offer one piece to open the way for two jumps.',
  ],
  repeat: [
    'Give each pad a short word or a note, and repeat it in your head.',
    'Follow the rhythm as well as the colours. A wrong pad then feels wrong.',
    'Wait until the whole order has played before you move your finger.',
  ],
  flap: [
    'Look at the next gap, not at the bat.',
    'Falling is slower to start than climbing, so begin to drop early for a low gap.',
    'After a high gap, let go completely for a moment. Small extra flaps are what hit the tower.',
  ],
  five: [
    'Make two threats with one stone: a three in one direction and a four in another.',
    'Build close to your own stones. Stones far apart do not help each other.',
    'Defend at the end that also helps your own line.',
  ],
  hopper: [
    'Wait at the edge of the road for a wide gap. In 35 seconds there is time for that.',
    'Fill the bays at the sides first, while the level is still slow. They are the hardest to reach.',
    'On the river, step back a log if the next one is far away. Going back costs nothing.',
  ],
  invaders: [
    'Shoot just ahead of the row you aim at, since it keeps moving while your shot flies.',
    'Fire through one narrow gap in a shield, and the rest of it stays whole.',
    'Do not leave a single fast one for last at the bottom. Clear the lowest rows as you go.',
  ],
  lights: [
    'Do not press anything twice. It only undoes itself.',
    'The order does not matter, so you can plan the presses for one row before you start.',
    'If only the last row stays lit, press a few lights in the first row and work down again.',
  ],
  catch: [
    'Stay near the middle, so that both sides are within reach.',
    'Catch in the order things land, not in the order you see them.',
    'Protect your run of catches before you chase a cherry. The multiplier is worth more.',
  ],
  lander: [
    'Choose your pad at once. Every second in the air costs fuel.',
    'Fall freely at first and brake late. Hovering is the most expensive thing you can do.',
    'Under gravity the best burn is short: a push, a look at the panel, another push.',
  ],
  mole: [
    'Rest over the middle hole. Every other hole is then a short way off.',
    'Check the shape before you hit. One bomb costs more than one missed mole.',
    'With a run of hits going, only take moles you are sure of.',
  ],
  connect: [
    'If the place under your winning square is empty, leave it. Whoever drops a disc there hands the square above to the other side.',
    'Build lines that need two different squares, one above the other. They cannot both be blocked.',
    'Before each drop, ask what the square above it gives the other side.',
  ],
  klondike: [
    'Uncover the longest columns first. That is where the hidden cards are.',
    'Do not empty a column unless you have a king to put there.',
    'Do not hurry low cards home. A 5 or 6 may still be needed to hold a card in the columns.',
  ],
  fifteen: [
    'Put the last two tiles of a row in together. For 3 and 4: place 3 in the corner and 4 below it, then turn both in.',
    'Move the gap round the tile you want to move, not through the part you have finished.',
    'Leave the two bottom rows for the end, and solve those column by column.',
  ],
  blackjack: [
    'Stand on 13 to 16 when the dealer shows 2 to 6. Take a card when the dealer shows 7 or more.',
    'Always split aces and eights. Never split tens or fives.',
    'Double on 10 or 11 when the dealer shows 9 or less.',
  ],
  runner: [
    'Use the shortest jump that clears the hurdle. The sooner you land, the sooner you can jump again.',
    'Leave a coin if it sits just behind a hurdle.',
    'Crouch early for birds. You lose nothing by staying low.',
  ],
  stack: [
    'Tap in time with the slab. It moves at an even speed, so count its swings.',
    'After a bad drop, aim for safe drops again. Three perfect ones win back some width.',
    'Keep your hand still and your finger close to the screen or key.',
  ],
  towers: [
    'Move the smallest disc on every second turn. In between there is only one other move you can make.',
    'With an odd number of discs, move the smallest to the right-hand peg first. With an even number, to the middle.',
    'Think of the largest disc first: everything above it has to be on the middle peg before it can go.',
  ],
  master: [
    'Open with two pairs, such as red, red, blue, blue, if repeats are allowed.',
    'Make guesses that could still be the answer. Check each one against all the pegs you have.',
    'No pegs at all is good news: every colour in that row is out.',
  ],
  reversi: [
    'Early on, turn few discs, not many. Fewer discs of yours leave the other side fewer moves.',
    'Discs along an edge next to a corner you own can never be turned back.',
    'Try to leave the other side only bad moves, such as the square diagonal to a corner.',
  ],
  hangman: [
    'After the vowels, try T, N, S, R and L.',
    'Look at the end of the word. ING, ER and ED are common there.',
    'Words with few vowels often have a Y.',
  ],
  push: [
    'Work out the last crate first, so that an early crate does not block the way to it.',
    'Keep crates off the outer walls, unless there is a target along that wall.',
    'Two crates side by side against a wall cannot be moved again.',
  ],
  yacht: [
    'Aim for three of each number in the top half. That makes exactly 63.',
    'Keep Chance for a bad turn late in the game.',
    'If you have to take a zero, take it in Ones or in five of a kind.',
  ],
  guess: [
    'Use five different letters in your first two guesses. That tests ten of them.',
    'Amber letters must move. Write down where they cannot be.',
    'If four letters fit and many words are left, spend a guess on a word that tests several of the missing letters.',
  ],
  boxes: [
    'Count the long chains near the end. Whoever has to open the first one usually loses.',
    'When you take a chain, you can leave the last two boxes. The other side takes them and must open the next chain.',
    'If you have to give boxes away, give the shortest chain.',
  ],
  higher: [
    'On a middle card, trust the numbers on the buttons, not your feeling.',
    'On an ace say Lower, and on a two say Higher. Neither can lose.',
    'Remember the aces. Once all four have gone, nothing beats a king.',
  ],
  sudoku: [
    'Take one number and look for it in every box in turn. Its place is often the only one left.',
    'Two squares in a row that can only hold the same two numbers rule those numbers out for the rest of the row.',
    'Work on the row, column or box with the fewest gaps.',
  ],
  missile: [
    'Use the middle base last. It reaches every city, so it is your reserve.',
    'Make a line of bursts high up at the start of a wave, and let the first warheads fall into it.',
    'If two warheads aim at one city that is already lost, let them go.',
  ],
  maze: [
    'Keep one hand on the wall: always turn the same way. It is slow, but it always gets you out.',
    'Look one junction ahead while you run, so that you never stop to think.',
    'Long straight corridors are often the main way. Short twisty ones often end.',
  ],
  pegs: [
    'Clear one arm of the cross at a time, and do not leave a peg alone at its tip.',
    'Prefer jumps that end nearer the middle.',
    'Plan three or four jumps that clear a whole group, then play them together.',
  ],
  muncher: [
    'Learn one route that clears a corner, and use it each time.',
    'You are a little faster than the beetles, so keep moving and they will not catch you from behind.',
    'The gaps in the hedge slow the beetles down but not you. Use them to get away.',
  ],
  ledge: [
    'Learn a stage slowly first. The time limit leaves room for that.',
    'A short press gives a small hop. Use it between low blocks.',
    'A kicked shell turns round when it hits something solid. Be ready to jump over it.',
  ],
  raid: [
    'Keep moving. Most shots are aimed at where you were.',
    'With the spread gun, stay a little further away. You still hit, and you have more time to dodge.',
    'At a gate, learn the pattern of its shots first, then shoot between them.',
  ],
  rally: [
    'Follow a rider before a bend, and pass on the way out of it.',
    'Cut from the outside of a bend to the inside and back out. That is the fastest line.',
    'Shove a rider when there are trees or grass on their side.',
  ],
  tanks: [
    'Turn towards a shell and shoot. Two shells that meet destroy each other.',
    'Do not break the bricks around your own beacon.',
    'Hit a flashing red tank early, before others block the way to its power-up.',
  ],
  blast: [
    'Plan your way out before you put down the bomb.',
    'Place a bomb in a corridor behind an enemy, and it has nowhere to go.',
    'A bomb caught by the fire of another goes off at once. Use that, or stay clear of it.',
  ],
  brawl: [
    'Never stand between two rivals. Walk round until both are on one side.',
    'Do not fight at the edge of the screen, where a new rival can walk in behind you.',
    'Leave food where it is until you need it.',
  ],
  squadron: [
    'Move in small steps. Many bullets are aimed at where you are, and miss if you slide gently to one side.',
    'Stay low on the screen, so you have longer to read what comes.',
    'Keep one roll for the big aircraft at the end of the stage.',
  ],
  climb: [
    'Jump straight up as a drum arrives. Running into the jump makes the timing harder.',
    'Take the ladder that is closest when the way is clear, not the shortest route on paper.',
    'Use the hammer on a long beam, and do not pick it up just before a ladder.',
  ],
  pins: [
    'Flip one flipper at a time. Raising both opens the gap in the middle.',
    'Wait as long as you can before you flip. A late flip sends the ball across the table.',
    'Raise the multiplier first, then go for the targets that pay most.',
  ],
  ring: [
    'Spend the first round watching. Each opponent repeats the same few moves.',
    'Never punch a raised guard twice. When your stamina runs out you have to wait before you can fight on.',
    'Go to the body when the guard is high, and to the head when it is low.',
  ],
  haul: [
    'Let go of the gas just before the top of a hill, and the nose comes down sooner.',
    'Match the slope when you land. All four wheels together keep your speed.',
    'Skip a coin if you need the next fuel can.',
  ],
  bound: [
    'Watch the pads above you, not the jumper.',
    'Steer to the side while you rise. On the way down there is little time.',
    'Take the lower safe pad when the higher one is brown.',
  ],
  fuse: [
    'Keep a few endings ready, such as ING, ION, ERS and ATE. They fit many letters.',
    'Take the first word you think of when the fuse is short, and a long one when it is not.',
    'The strip leaves out K, Q, W, X, Y and Z. Look for words with J and V, since those fill up last.',
  ],
  blob: [
    'Stay near the viruses while you are small. A large cell that follows you there bursts.',
    'After a split you are two small cells, so check what is around you first.',
    'Push a smaller cell towards a corner. In the open it is always faster than you.',
  ],
  wyrm: [
    'Stay out of the crowd in the middle until you are long.',
    'When a snake is out, wait a moment. Others rush in, and some of them crash as well.',
    'Being long does not protect you: the smallest snake can still make you crash.',
  ],
  pit: [
    'Go along the pavements at first. Small things stand close together there.',
    'A thing that does not fit only blocks your view. Move on and come back when you are wider.',
    'In the last seconds, look for a rival smaller than you. That is worth more than any car.',
  ],
  turf: [
    'Follow the edge of your own ground and add thin strips. The way home stays short.',
    'Turn back as soon as a rival comes closer to your trail than you are to home.',
    'Attack a rival who is far from home. Their trail is long, and they are looking ahead.',
  ],
  show: [
    'Type your first idea at once. A wrong guess costs nothing.',
    'Count the blanks before you read the clue again. The length rules out a lot.',
    'Pass early if nothing comes to mind, and keep your calm for the next one.',
  ],
  'bench.reaction': [
    'Rest your finger on the button or just above the screen. Travel counts as time.',
    'Look at the middle of the box, and do not try to guess the moment.',
    'Compare results only on the same device. A slow screen or mouse can add 20 ms or more.',
  ],
  'bench.sequence': [
    'See the order as one line drawn over the grid.',
    'Say a word for each square, such as top, middle, left.',
    'Start tapping only when the last flash is over.',
  ],
  'bench.aim': [
    'Move from the arm for long ways and from the wrist for the last bit.',
    'Slow down just before you click. One miss costs more than a careful stop.',
    'Keep your eyes one target ahead of your hand.',
  ],
  'bench.number': [
    'Read the number out loud in groups of three.',
    'Turn a group into something you know, such as a year, an age or a house number.',
    'Repeat the end of the number once more just before it disappears.',
  ],
  'bench.verbal': [
    'Make a quick picture for every new word. Pictures stay longer than words.',
    'If a word feels familiar but you have no picture of it, it is often new.',
    'Do not hurry. There is no clock in this test.',
  ],
  'bench.chimp': [
    'Learn the last numbers best. They are the ones you need after the longest time.',
    'Tap at a steady speed once you start. Each pause makes the picture fade.',
    'Think of the numbers as one line that winds across the board.',
  ],
  'bench.visual': [
    'Look at the middle of the board, so that you see all of it at once.',
    'Tap the squares you are least sure of first, while the picture is fresh.',
    'On large boards, split the board in halves and remember one shape for each.',
  ],
  'bench.typing': [
    'Read a word or two ahead of your fingers.',
    'Go only as fast as you can type without mistakes. Correcting takes longer than typing slowly.',
    'Keep your fingers on the middle row and use all of them.',
  ],
  'play.reaction': [
    'Try the beep as well. Most people react to sound a little faster than to light.',
    'Use the same finger and the same place each time, or your tries cannot be compared.',
    'Test yourself rested and tired. The difference is larger than most people expect.',
  ],
  'play.lights': [
    'Watch all five lights as one group, not the last one.',
    'Breathe out as the fifth light comes on, and keep your hand loose.',
    'Never count along. The wait changes every time.',
  ],
  'play.cps': [
    'Lift your finger as little as you can between taps.',
    'Rest your hand on the table and use your strongest finger.',
    'Stop when your hand hurts. Rest helps your speed more than another try.',
  ],
  'play.breath': [
    'Breathe in through your nose, and let your belly rise, not your shoulders.',
    'Sit or lie down, and put the device where you can see it without holding it.',
    'Two or three minutes are enough. Do it every day at the same time if you want it to become a habit.',
  ],
}
