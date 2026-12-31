import type { HowTo } from './types'

/** How to play every game, in English. Keep the same games and the same number of lines as hi.ts. */
export const HOW_TO: Record<string, HowTo> = {
  snake: {
    goal: 'Eat as many apples as you can without crashing.',
    rules: [
      'Each apple is one point and makes the snake one square longer.',
      'Biting your own body ends the run.',
      'With Walls on, the edge ends the run too. With Wrap around, you come back in on the other side.',
      'The snake gets faster every five apples.',
    ],
    touch: ['Swipe on the board in the direction you want to turn.', 'Or press the arrows under the board.'],
    example:
      'You are heading right and the apple is behind you. You cannot turn straight back, so swipe up, wait one square, then swipe left.',
  },
  blocks: {
    goal: 'Fit the falling pieces together so that whole rows fill up and clear.',
    rules: [
      'A full row clears: one row scores 100, two 300, three 500 and four 800, times your level.',
      'Every ten rows the level goes up and the pieces fall faster.',
      'The pale outline shows where the piece will land.',
      'Hold keeps one piece for later. You can swap once per piece.',
      'The run ends when a new piece has no room to appear.',
    ],
    touch: [
      'Tap the board to rotate. Swipe left or right to move, down to go faster, up to hold.',
      'The buttons under the board do the same. Drop puts the piece down at once.',
    ],
    example:
      'Four rows are full except for the last column. Hold on until a long straight piece comes, stand it up and drop it in the gap: all four rows clear together for 800 points.',
  },
  pong: {
    goal: 'Get the ball past the other paddle. First to the chosen score wins.',
    rules: [
      'Where the ball meets your paddle sets its angle: near the end is steep, the middle is flat.',
      'Moving the paddle as you hit it puts a curve on the ball.',
      'The ball speeds up during a long rally.',
      'Two players can share one screen, one half of the table each.',
    ],
    touch: ['Drag up and down anywhere on the table to move your paddle.', 'Or hold the up and down buttons.'],
    example:
      'The computer is waiting at the top. Meet the ball with the lower end of your paddle and it goes down steeply, away from where it is standing.',
  },
  breakout: {
    goal: 'Clear every brick with the ball, and do not let it fall past your paddle.',
    rules: [
      'Where the ball lands on the paddle sets the angle it leaves at.',
      'Silver bricks need more than one hit.',
      'Catch falling capsules for a wider paddle, more balls, a slower ball or an extra life.',
      'You lose a ball only when the last one in play falls.',
    ],
    touch: ['Drag anywhere on the board to move the paddle.', 'Press Launch to send the ball off.'],
    example:
      'Only the left column is open. Let the ball hit the left end of the paddle: it goes up through the gap and bounces along above the bricks, clearing them from behind.',
  },
  mines: {
    goal: 'Open every square that has no mine under it.',
    rules: [
      'A number tells you how many mines touch that square, corners included.',
      'The first square you open is always safe.',
      'Put a flag on a square you are sure is a mine.',
      'When a number has all its flags, press the number to open the rest around it.',
      'Opening a mine ends the game.',
    ],
    touch: [
      'Tap to open a square. Press and hold to put down or lift a flag.',
      'Turn on Flag mode to swap the two, so that a tap flags.',
      'Tap a number with all its flags to open around it.',
    ],
    example:
      'The bright 1 touches a single closed square, so the mine is there. Flag it. The 1 next to it touches the same mine, so the other closed square beside that 1 is safe to open.',
  },
  slide: {
    goal: 'Slide equal numbers together until one tile reaches 2048.',
    rules: [
      'Every move slides all the tiles as far as they will go.',
      'Two equal tiles that meet become one tile with their sum, and you score that sum.',
      'A new 2 or 4 appears after each move.',
      'The game ends when the board is full and nothing can join.',
      'After 2048 you can keep going for a higher score.',
    ],
    touch: ['Swipe on the board: up, down, left or right.', 'Undo takes back your last move.'],
    example:
      'The top row is 2, 2, 4 and a gap. Swipe left: the two 2s join into a 4, and the row reads 4, 4. Swipe left again and they become 8.',
  },
  memory: {
    goal: 'Find every matching pair in as few moves as you can.',
    rules: [
      'Turn over two cards. That is one move.',
      'If they match they stay up. If not, they turn back.',
      'The clock and the moves are both counted, and the fewest moves is your best.',
    ],
    touch: ['Tap a card to turn it over.'],
    example:
      'You turn a star top left, then a moon. Remember both places. When you next turn a star somewhere else, go straight back to the top left for the pair.',
  },
  tictactoe: {
    goal: 'Get three of your marks in a row: across, down or corner to corner.',
    rules: [
      'You and the other side take turns marking one empty square.',
      'If all nine squares fill with no row of three, it is a draw.',
      'Unbeatable never loses, so a draw is the best result there. Easy makes mistakes.',
    ],
    touch: [
      'Tap an empty square to mark it.',
      'Hint shows a good move. By link plays a friend elsewhere: send each move in a chat, or play live on the same Wi-Fi.',
    ],
    example:
      'You hold two corners on the same side with an empty square between them. Mark that square to win. If the other side has the same thing, block it first.',
  },
  asteroids: {
    goal: 'Shoot the rocks apart without being hit.',
    rules: [
      'Large rocks are worth 20, medium 50 and small 100. The saucer is worth 200 or 1,000.',
      'A large rock breaks in two, and each half breaks again.',
      'The ship keeps drifting after you stop the engine. Leaving one edge brings you in at the other.',
      'Hyperspace moves you to a random spot, so keep it for emergencies.',
      'You get a new ship every 10,000 points.',
    ],
    touch: ['Hold the arrows to turn and the up arrow to push forward.', 'Hold Fire to shoot. Jump is hyperspace.'],
    example:
      'A large rock is coming straight at you. Shoot it early, then turn and take out one half at a time. Leave the second half whole until the first is dust, so the screen stays clear.',
  },
  ships: {
    goal: 'Find and sink all five enemy ships before the computer sinks yours.',
    rules: [
      'Place five ships: lengths 5, 4, 3, 3 and 2. They go across or down and cannot overlap.',
      'Take turns to fire one shot at the enemy sea.',
      'You see whether it was a miss or a hit, and when a ship has sunk.',
      'The first side to lose every ship loses.',
    ],
    touch: [
      'Tap a ship and then a square to place it. Tap a placed ship to pick it up again.',
      'Horizontal and Vertical turn the ship. Random places them all for you.',
      'In battle, tap a square on the enemy sea to fire.',
    ],
    example:
      'You hit something at E5. Try the four squares next to it. If E6 is a hit too, the ship runs that way, so go on with E7, or E4, until it sinks.',
  },
  cycles: {
    goal: 'Make your rivals crash before you do. First to three rounds wins.',
    rules: [
      'Your bike never stops and leaves a wall behind it.',
      'Any wall ends your round, your own included.',
      'You cannot turn straight back.',
      'When a rider crashes, their wall disappears.',
    ],
    touch: ['Swipe on the arena to turn.', 'Or press the arrows under it.'],
    example:
      'A rival is riding beside you towards the edge. Get slightly ahead, then turn across in front of them: they have nowhere left to go.',
  },
  draughts: {
    goal: 'Take all the other pieces, or leave them with no move.',
    rules: [
      'Pieces move one square diagonally forward, on the dark squares.',
      'Jump over a piece next to you to take it, if the square behind it is empty.',
      'If you can take a piece, you must. If you can then take another, the same piece carries on.',
      'A piece that reaches the far row becomes a king and moves both ways.',
      'Forty moves each with no capture and no plain piece moved is a draw.',
    ],
    touch: [
      'Tap a piece, then the square to move it to.',
      'Or drag the piece there.',
      'Hint shows a good move. By link plays a friend elsewhere: send each move in a chat, or play live on the same Wi-Fi.',
      'After a game, Review the moves shows which move lost it.',
    ],
    example:
      'Your piece has a rival diagonally in front and an empty square behind it. Jump over it and take it. If a second rival now stands the same way, you jump again in the same turn.',
  },
  repeat: {
    goal: 'Play the pads back in the order they lit up.',
    rules: [
      'Each round adds one more pad to the end of the same order.',
      'It gets quicker after 5, 9 and 13.',
      'Strict ends the run at the first mistake. With Two retries, a mistake plays the order again.',
      'Waiting too long counts as a mistake.',
    ],
    touch: ['Watch the pads light up, then tap them in the same order.'],
    example:
      'Round three lights green, red, green. Tap green, red, green. Round four plays the same three and adds one, so say them to yourself as you go.',
  },
  flap: {
    goal: 'Fly through as many gaps as you can.',
    rules: [
      'Every flap gives a small hop, then you fall.',
      'Each pair of towers you pass is one point.',
      'Touching a tower or the ground ends the run.',
      'Medals come at 10, 20, 30 and 40 points.',
    ],
    touch: ['Tap anywhere on the sky to flap.'],
    example:
      'The next gap is lower than you are. Stop tapping, let yourself fall until you are level with the lower tower top, then tap once as you enter the gap.',
  },
  five: {
    goal: 'Get five stones in a row: across, down or diagonally.',
    rules: [
      'Black starts. Each side places one stone per turn on any empty crossing.',
      'Stones never move and are never taken.',
      'Five or more in an unbroken line wins.',
    ],
    touch: [
      'Tap a crossing to place a stone. Undo takes back the last turn.',
      'Hint shows a good move. By link plays a friend elsewhere: send each move in a chat, or play live on the same Wi-Fi.',
      'After a game, Review the moves shows which move lost it.',
    ],
    example:
      'Three of your stones stand in a row with both ends open. Add a fourth and you threaten to finish at either end. The other side can block only one, so you win next turn.',
  },
  hopper: {
    goal: 'Hop across the road and the river into one of the five bays at the top.',
    rules: [
      'Cars, water and the edges of the river cost a life.',
      'Cross the river on logs and turtles. Red turtles are about to dive.',
      'You have 35 seconds for each crossing.',
      'A fly in a bay is worth 200. Fill all five bays for the next level.',
    ],
    touch: ['Swipe to hop that way. A tap hops forward.', 'Or press the arrows.'],
    example:
      'A log is drifting right and the open bay is a little to the right as well. Step on early, ride the log until you are under the bay, then hop up.',
  },
  invaders: {
    goal: 'Shoot down the whole formation before it reaches the ground.',
    rules: [
      'You can have one shot in the air at a time, so aim.',
      'The formation gets faster as it gets smaller.',
      'Your shields stop shots from both sides and wear away.',
      'The red saucer pays a surprise bonus. An extra cannon comes at 1,500 points.',
    ],
    touch: ['Hold the arrows to move.', 'Hold Fire to keep shooting.'],
    example:
      'Take out the end columns first. The formation then has further to walk before it steps down, which gives you more time for the rest.',
  },
  lights: {
    goal: 'Turn every light off.',
    rules: [
      'Pressing a light flips it and the lights above, below, left and right of it.',
      'Par is the fewest presses the level needs.',
      'Pressing the same light twice changes nothing, and the order never matters.',
    ],
    touch: ['Tap a light to press it.', 'Undo takes back a press, and Hint shows one that helps.'],
    example:
      'Work from the top down. If a light in the first row is on, press the one just below it. When the first row is dark, do the same for the next row.',
  },
  catch: {
    goal: 'Catch the fruit and dodge the bombs.',
    rules: [
      'Apples and pears are worth 10, cherries 20 and stars 50.',
      'A fruit you miss costs a life, and so does a bomb you catch.',
      'Five catches in a row raise the multiplier.',
      'A heart gives a life back. The arrows make the basket wider for a while.',
    ],
    touch: ['Drag on the board and the basket follows your finger.', 'Or hold the arrows.'],
    example:
      'An apple falls on the left and a bomb on the right. Take the apple, then stop where you are until the bomb has passed. A star can be missed safely, a fruit cannot.',
  },
  lander: {
    goal: 'Set the module down gently on a pad.',
    rules: [
      'Land upright with both feet on the pad, sinking at 10 or less and drifting at 6 or less.',
      'Narrow pads pay more.',
      'Fuel runs out. Each level has less of it and stronger gravity.',
      'The panel turns green when your speed and angle are safe.',
    ],
    touch: ['Hold the two turn buttons to rotate.', 'Hold Thrust to fire the engine.'],
    example:
      'You are drifting right at 14. Turn a little to the left and burn until the drift is under 6. Straighten up, then use short burns to keep the fall under 10.',
  },
  mole: {
    goal: 'Hit as many moles as you can in 60 seconds.',
    rules: [
      'A mole is worth 10. A golden one is worth 50 and adds two seconds.',
      'Hitting a bomb takes five seconds away.',
      'Five hits in a row raise the multiplier. A miss puts it back to one.',
    ],
    touch: ['Tap a mole while it is up. Two thumbs are quicker than one.'],
    example:
      'You have four hits in a row and two heads pop up: a mole and a bomb. Take the mole for the fifth hit and leave the bomb to sink by itself. Your next hits now count double.',
  },
  connect: {
    goal: 'Get four of your discs in a row: across, down or diagonally.',
    rules: [
      'A disc falls to the lowest empty place in its column.',
      'The two sides take turns, one disc each.',
      'A full board with no four in a row is a draw.',
    ],
    touch: [
      'Tap a column to drop your disc there.',
      'Undo takes back the last turn.',
      'Hint shows a good move. By link plays a friend elsewhere: send each move in a chat, or play live on the same Wi-Fi.',
      'After a game, Review the moves shows which move lost it.',
    ],
    example:
      'You have three in a row along the bottom with both ends free. The other side can block only one end, so your next disc wins at the other.',
  },
  klondike: {
    goal: 'Move all 52 cards to the four piles at the top, each suit from ace to king.',
    rules: [
      'In the seven columns, build down in turns of red and black: a black 6 goes on a red 7.',
      'You can move a whole run of cards together.',
      'Only a king can go in an empty column.',
      'Turn cards from the pack one or three at a time. When it runs out, it starts again.',
    ],
    touch: [
      'Drag a card, or tap it and then tap its place.',
      'Double tap a card to send it to its pile at the top.',
      'Tap the pack for the next card.',
    ],
    example:
      'A red 7 lies open in one column and a black 6 in another, with a hidden card under the 6. Move the 6 onto the 7: it is a legal move and it uncovers a new card.',
  },
  fifteen: {
    goal: 'Put the tiles in order, with 1 in the top left and the gap in the bottom right.',
    rules: [
      'Only tiles in line with the gap can slide.',
      'You can push a whole row or column of tiles at once.',
      'Every shuffle can be solved.',
    ],
    touch: ['Tap a tile in line with the gap to slide it.', 'Or swipe the way a tile should move.'],
    example:
      'Finish the top row and never touch it again, then the left column, then the next row. At the end only a small square is left, and you turn those tiles round until they fit.',
  },
  blackjack: {
    goal: 'Get closer to 21 than the dealer without going over.',
    rules: [
      'Number cards count as printed, pictures count 10, an ace counts 1 or 11.',
      'Hit takes a card. Stand ends your turn. Over 21 loses at once.',
      'The dealer draws to 16 and stops at 17.',
      'An ace with a 10 is a blackjack and pays 3 to 2.',
      'Double puts down a second bet for one last card. Split plays a pair as two hands.',
      'The chips are play money. They cannot be bought or cashed.',
    ],
    touch: ['Tap chips to bet, then Deal.', 'Then tap Hit, Stand, Double or Split.'],
    example:
      'You hold 10 and 6, and the dealer shows a 6. The dealer will probably have to draw and may go over, so Stand. Against a 10 you would take a card.',
  },
  runner: {
    goal: 'Run as far as you can without hitting anything.',
    rules: [
      'Each metre is one point and each coin is ten.',
      'Jump over hurdles and crates. Duck under birds.',
      'The track keeps getting faster.',
    ],
    touch: [
      'Tap the track to jump, and hold for a higher jump.',
      'Or use the Jump and Duck buttons. Duck in the air brings you down sooner.',
    ],
    example:
      'A low hurdle is followed closely by a bird. Give a short tap for the hurdle, then press Duck at once: you land sooner and slide under the bird.',
  },
  stack: {
    goal: 'Build the tallest tower you can.',
    rules: [
      'A slab slides across the top. Drop it in line with the one below.',
      'Whatever hangs over the edge is cut off, so the tower gets thinner.',
      'A perfect drop loses nothing, and three in a row make the slab wider again.',
      'Miss the tower completely and the run ends.',
    ],
    touch: ['Tap anywhere on the board to drop the slab.'],
    example:
      'The slab comes from the left. Watch its far edge, not the middle, and tap when that edge meets the far edge of the tower.',
  },
  towers: {
    goal: 'Move the whole tower to the right-hand peg.',
    rules: [
      'Move one disc at a time, always the top one.',
      'A disc can never sit on a smaller one.',
      'The fewest moves is shown: 7 for three discs, 15 for four, 31 for five.',
    ],
    touch: ['Tap a peg to pick up its top disc, then tap the peg to put it on.', 'Or drag the disc across.'],
    example:
      'With three discs, first build the two small ones on the middle peg. Then the large one can go right, and the two small ones follow it. That is 7 moves.',
  },
  master: {
    goal: 'Find the hidden row of four colours in ten guesses.',
    rules: [
      'Fill the four holes and press Check.',
      'A lime peg means one colour is right and in the right hole.',
      'A white peg means one colour is right but in the wrong hole.',
      'The pegs do not tell you which hole they are about.',
      'With Repeats allowed, one colour can come more than once.',
    ],
    touch: ['Tap a hole, then a colour. Tap a filled hole to change it.', 'The arrow key removes the last colour.'],
    example:
      'The hidden row is red, green, blue, orange. You guess red, blue, green, yellow. You get one lime peg, for red, and two white pegs, for blue and green, which only need to change places.',
  },
  reversi: {
    goal: 'Have more discs than the other side when nobody can move.',
    rules: [
      'Place a disc so that a line of the other colour lies between it and another of yours.',
      'Every disc in that line turns to your colour, in every direction it works.',
      'If you have no move, your turn is passed.',
      'Dots show where you can play.',
    ],
    touch: [
      'Tap a square with a dot to place a disc.',
      'Undo takes back the last turn.',
      'Hint shows a good move. By link plays a friend elsewhere: send each move in a chat, or play live on the same Wi-Fi.',
      'After a game, Review the moves shows which move lost it.',
    ],
    example:
      'A corner can never be turned back, so take one when you can. Keep away from the squares beside an empty corner: they open it up for the other side.',
  },
  hangman: {
    goal: 'Find the word before six wrong guesses.',
    rules: [
      'Pick one letter at a time. If it is in the word, every place it stands is shown.',
      'A wrong letter adds one part to the drawing.',
      'The label on the board tells you what kind of word it is.',
      'Words solved one after another make your streak.',
    ],
    touch: ['Tap the letters under the board.'],
    example:
      'Start with E, A, O and I, since nearly every word has one of them. When you see _ E _ O _ with the label Food, think of LEMON: try L, M and N before rarer letters.',
  },
  push: {
    goal: 'Push every crate onto a target.',
    rules: [
      'You can push one crate at a time and you can never pull.',
      'A crate in a corner is stuck for good, unless that corner is a target.',
      'Par is a good number of pushes to aim for.',
    ],
    touch: ['Swipe to walk one step, or hold the arrows.', 'Undo takes back a step, and Reset starts the level again.'],
    example:
      'The target is above the crate. Walk round until you stand below the crate and push up. If a wall is in your way, first push the crate sideways to free the space below it.',
  },
  yacht: {
    goal: 'Fill all thirteen boxes for the highest total.',
    rules: [
      'Roll up to three times a turn. Before each new roll, hold the dice you want to keep.',
      'After rolling, use one box. Every box is used once, even for zero.',
      'Ones to Sixes add up those numbers. 63 or more there gives 35 extra.',
      'Full house is 25, a small straight 30, a large straight 40, and five of a kind 50.',
    ],
    touch: ['Tap Roll the dice. Tap a die to hold it.', 'Tap a box on the card to score there.'],
    example:
      'You roll 4, 4, 4, 2, 6. Hold the three 4s and roll the other two again. With 4, 4, 4, 4, 1 you can take 16 in Fours or 17 in Four of a kind. Fours helps you towards the 35 extra.',
  },
  guess: {
    goal: 'Find the five-letter word in six tries.',
    rules: [
      'Each guess must be a real word.',
      'Green: the letter is right and in the right place.',
      'Amber: the letter is in the word, but in another place.',
      'Grey: the letter is not in the word.',
      'Daily has one word a day, the same for everyone. Unlimited goes on as long as you like.',
    ],
    touch: ['Tap the letters on the screen and press Enter.', 'The keys take the colours of what you know so far.'],
    example:
      'You try CRANE and the A is green while the R is amber. So A stays third, and R goes somewhere else. SHARP fits both.',
  },
  boxes: {
    goal: 'Close more boxes than the other side.',
    rules: [
      'Take turns to draw one line between two dots next to each other.',
      'Draw the fourth side of a box and it is yours, and you go again.',
      'When all the lines are drawn, most boxes wins.',
    ],
    touch: [
      'Tap between two dots to draw the line.',
      'Undo takes back the last turn.',
      'Hint shows a good move. By link plays a friend elsewhere: send each move in a chat, or play live on the same Wi-Fi.',
    ],
    example:
      'A box already has two sides. If you draw the third, the other side closes it and goes again. So draw lines on boxes with none or one side for as long as you can.',
  },
  higher: {
    goal: 'Call as many cards in a row as you can.',
    rules: [
      'Say whether the next card is higher or lower than the one showing.',
      'Aces are the highest. A card of the same rank is a tie and your streak goes on.',
      'One wrong call ends the run.',
      'The buttons show how likely each answer is with the cards that are left.',
    ],
    touch: ['Tap Higher or Lower.'],
    example:
      'A 5 is showing. More cards are above a 5 than below it, so Higher is the safer call. With an 8 it is nearly even, so look at the numbers on the buttons.',
  },
  sudoku: {
    goal: 'Fill the grid so that every row, column and 3 by 3 box has 1 to 9 once.',
    rules: [
      'The numbers you start with never change.',
      'Every puzzle has exactly one answer, so you never need to guess.',
      'Notes are small numbers for what could still go in a square.',
      'A wrong number is shown in red and counted as a mistake.',
      'A game with hints is finished as usual but sets no best time.',
    ],
    touch: [
      'Tap a square, then a number under the grid.',
      'Turn Notes on to write small numbers. Erase clears a square.',
    ],
    example:
      'In this box only 5 is missing, so the empty square is 5. When a box has more gaps, look along the row and the column of a gap and cross out every number you see there.',
  },
  missile: {
    goal: 'Keep your six cities standing.',
    rules: [
      'Your shot bursts where you aimed, and the burst stays for a moment.',
      'Every warhead that touches a burst bursts too.',
      'Each of the three bases has ten missiles per wave.',
      'Cities left and missiles left both score after each wave.',
      'The game ends when the last city falls.',
    ],
    touch: ['Tap the sky where you want the burst. The nearest base fires.'],
    example:
      'Two warheads are falling side by side. Tap a little below the point where their paths come close: they fly into the same burst, and you save a missile.',
  },
  maze: {
    goal: 'Run from the top-left corner to the glowing exit as fast as you can.',
    rules: [
      'You run on until the next place where you can turn.',
      'There is always exactly one way through.',
      'A hint shows part of the way and adds time to your clock.',
    ],
    touch: ['Swipe the way you want to run.', 'Or press the arrows. Hint is beside them.'],
    example:
      'Look from the exit backwards. Dead ends are easy to see from that side, and usually only one path leads away from it.',
  },
  pegs: {
    goal: 'Take off pegs until only one is left, best of all in the centre.',
    rules: [
      'Jump a peg over the one next to it into an empty hole. The one you jumped comes off.',
      'Jumps go across or down, never diagonally.',
      'The game ends when no jump is left.',
    ],
    touch: ['Tap a peg, then one of the holes that glow.', 'Undo takes back a jump.'],
    example:
      'At the start only the centre is empty. Take the peg two to the left of it and jump right: it lands in the centre and the peg between them comes off.',
  },
  muncher: {
    goal: 'Gather all the pollen while four beetles hunt you.',
    rules: [
      'Touching a beetle costs a life.',
      'A sunflower makes the beetles dizzy. Bump them while it lasts: each one pays double the one before.',
      'The red beetle follows you, the purple one cuts you off, the teal one comes from the side and the orange one wanders.',
      'Two gaps in the hedge lead from one side of the maze to the other.',
    ],
    touch: ['Swipe where you want to go next. You turn at the next corner.', 'Or press the arrows.'],
    example:
      'Two beetles are close behind and a sunflower is near. Wait beside it until both are next to you, then take it and turn round for both.',
  },
  ledge: {
    goal: 'Reach the flagpole at the end of each of the four stages.',
    rules: [
      'Land on beetles and snails to stop them. Never land on a hedgehog.',
      'A snail shell you kick knocks over what is in its way.',
      'Blocks with a gem hold coins or a power-up. A power-up lets you take one hit.',
      'Falling into a gap or running out of time costs a life.',
    ],
    touch: ['Hold the arrows to move.', 'Hold Run to go faster and Jump to go higher.'],
    example:
      'A wide gap is ahead. Step back a little, hold Run and the right arrow, and hold Jump just before the edge. Without Run you fall short.',
  },
  raid: {
    goal: 'Fight through three stages and break the gate at the end of each.',
    rules: [
      'One hit costs a life.',
      'You can shoot in eight directions. Hold up or down while running to aim diagonally.',
      'Press down while standing to lie flat under shots.',
      'Shoot the flying pods for guns: M fires fast, S spreads five shots, L goes through enemies.',
      'Losing a life loses the special gun.',
    ],
    touch: [
      'Hold the arrows to run and aim.',
      'Hold Fire, and tap Jump. Down and Jump together drop you to a lower ledge.',
    ],
    example:
      'A soldier is firing from a ledge above and to the right. Keep running, hold up and right together, and hold Fire: you hit him without stopping.',
  },
  rally: {
    goal: 'Finish the race in the first three of eight riders.',
    rules: [
      'Bends push you outwards. The faster you go, the more they push.',
      'Grass slows you down and trees stop you.',
      'Punch a rider beside you to knock them off.',
      'With the throttle on Automatic you only steer, brake and punch.',
    ],
    touch: ['Hold the arrows to steer.', 'Hold Brake before a sharp bend. Tap Punch when a rider is beside you.'],
    example:
      'A sharp right bend is coming. Move to the left side, brake briefly before it, then lean right all the way through. You come out faster than someone who went wide on the grass.',
  },
  tanks: {
    goal: 'Destroy every enemy tank before one of them hits your beacon.',
    rules: [
      'Enemies come from three gates at the top.',
      'Shells break brick bit by bit. Steel holds. Trees hide you. Water stops tanks but not shells.',
      'A flashing red tank drops a power-up when you hit it.',
      'The stage is lost when the beacon at the bottom is hit or you run out of tanks.',
    ],
    touch: ['Hold the arrows to drive.', 'Hold Fire to shoot in the direction you are facing.'],
    example:
      'Two tanks are coming down the middle. Stay near the beacon and shoot upwards from behind brick. If you chase one to the top, the other has a free path.',
  },
  blast: {
    goal: 'Clear every enemy, then find the exit under a brick and leave.',
    rules: [
      'A bomb goes off after a short time, in a cross. The fire stops at the first brick.',
      'The fire hurts you too.',
      'Bricks can hide power-ups: more bombs, longer fire, more speed.',
      'The exit opens when all the enemies are gone.',
    ],
    touch: ['Hold the arrows to walk.', 'Tap Bomb to put one down where you stand.'],
    example:
      'Put a bomb beside a brick, walk two squares away and go round a corner. Bombs fire only in straight lines, so round a corner you are safe.',
  },
  brawl: {
    goal: 'Fight along the street and beat the boss at the end of each stage.',
    rules: [
      'Punch three times in a row for a combination that knocks a rival down.',
      'A kick reaches further and keeps a group back.',
      'A rival who pulls back a fist is about to hit, so step up or down out of the line.',
      'Break crates to find food, which gives health.',
    ],
    touch: [
      'Hold the arrows to walk in any direction.',
      'Tap Punch, Kick and Jump. Punch or kick in the air to hit from above.',
    ],
    example:
      'Two rivals come from both sides. Walk towards the top of the street so that they line up on one side of you, kick to stop the first, then use three punches.',
  },
  squadron: {
    goal: 'Fly through four stages and bring down the big aircraft at the end of each.',
    rules: [
      'Only the cockpit in the middle of your plane can be hit.',
      'A roll makes you safe for a moment. You have three for each life.',
      'Shoot down a whole red group, or a bomber, for a power-up.',
    ],
    touch: [
      'Drag anywhere on the sea to fly. The guns fire while your finger is down.',
      'Tap Roll to slip through bullets.',
    ],
    example:
      'A fan of bullets opens in front of you. Do not run to the edge. Find the gap between two bullets, move a little, and let them pass on both sides.',
  },
  climb: {
    goal: 'Climb to the kitten on the top beam.',
    rules: [
      'Go up by the ladders. Broken ones cannot be climbed.',
      'Jump over the drums that roll down. Each one you clear scores points.',
      'A hammer breaks drums and fireballs for a few seconds, but you cannot climb with it.',
      'The bonus runs down with time. At zero you lose a life.',
    ],
    touch: ['Hold the arrows to walk and climb.', 'Tap Jump to clear a drum.'],
    example:
      'You are on a ladder and a drum rolls towards the top of it. Wait halfway up: it may roll past or come down. Climb on once it has chosen.',
  },
  pins: {
    goal: 'Score as many points as you can with three balls.',
    rules: [
      'Hold the plunger and let go to launch the ball. Longer is stronger.',
      'Keep the ball in play with the two flippers.',
      'Light all three top lanes, or knock down all three orange targets, to raise the multiplier up to 5 times.',
      'A ball lost in the first 8 seconds comes back.',
    ],
    touch: ['Tap the left or right half of the table for that flipper.', 'Hold Launch and let go to start.'],
    example:
      'The ball rolls down onto the right flipper. Hold the flipper up to stop the ball, let it down, and flip when the ball reaches the tip: it goes across to the targets on the left.',
  },
  ring: {
    goal: 'Beat four opponents, one after the other, in at most three rounds each.',
    rules: [
      'Watch the arm that pulls back, and dodge before the punch comes.',
      'After you slip the last punch, your opponent is open. Hit back then.',
      'Punching a guard, or being hit, costs stamina.',
      'Your first clean hit in an opening earns a star for an uppercut.',
    ],
    touch: [
      'Tap the left and right arrows to dodge, and down to duck. Hold down to block.',
      'Tap Left and Right to punch, and Star for the uppercut. Hold up to aim at the head.',
    ],
    example:
      'He pulls back his left arm for a hook. Dodge away from it, wait until his arm is past, then hit left, right, left. When you see a star, use it while he is still open.',
  },
  haul: {
    goal: 'Drive as far over the hills as you can.',
    rules: [
      'Gas lifts the nose and Brake pushes it down, on the ground and in the air.',
      'Pick up the red cans before the tank is empty.',
      'Distance, coins, long jumps and flips all score.',
      'Landing on your head ends the run.',
    ],
    touch: ['Hold the right half of the picture for gas and the left half to brake.', 'The two pedals do the same.'],
    example:
      'You fly off a hill with the nose too high. Hold Brake in the air until the jeep is level with the slope below, then press Gas as you land.',
  },
  bound: {
    goal: 'Bounce as high as you can.',
    rules: [
      'You bounce by yourself. You only steer.',
      'Leave on one side and you come back on the other.',
      'Purple pads slide. Brown ones break. White ones vanish after one bounce. Springs send you far up.',
      'Falling off the bottom ends the run.',
    ],
    touch: [
      'Hold the left or right half of the board to steer.',
      'On phones that allow it, choose Tilt phone and steer by tilting.',
    ],
    example:
      'The next pad is at the far right and you are at the far left. Go left off the edge: you come in on the right, much closer to it.',
  },
  fuse: {
    goal: 'Type a word that contains the letters on the bomb before the fuse burns down.',
    rules: [
      'The letters must stand together and in the same order, anywhere in the word.',
      'A word can be used only once in a game.',
      'You have three lives. Each blast costs one.',
      'Use every letter in the strip to win a life back.',
      'With 2 to 4 players, pass the device after each turn. The last one with a life wins.',
    ],
    touch: ['Type on the phone keyboard and press Go.'],
    example:
      'The bomb shows AIN. RAIN, TRAIN and MOUNTAIN all work. Use a longer word when you have time, since it lights more letters in the strip.',
  },
  blob: {
    goal: 'Grow as big as you can and do not get eaten.',
    rules: [
      'Eat pellets and any cell at least a fifth smaller than you.',
      'Bigger cells are slower.',
      'Split sends half of you forward to catch something small. The two halves join again later.',
      'Large cells burst on the green viruses. Small ones can hide behind them.',
    ],
    touch: [
      'Touch and drag on the dish. Your cell follows your finger.',
      'Tap Split to lunge and Eject to throw off some mass.',
    ],
    example:
      'A cell half your size runs away in front of you. When you are close and pointing straight at it, split once: the front half reaches it and eats it.',
  },
  wyrm: {
    goal: 'Grow the longest snake in the arena.',
    rules: [
      'Glowing orbs make you longer.',
      'If your head touches another snake, you are out. Your own body is safe.',
      'When a snake is out, it leaves its orbs behind.',
      'Boost makes you fast and costs a little length.',
    ],
    touch: ['Touch the arena and your snake turns towards your finger.', 'Hold Boost to speed up.'],
    example:
      'A longer snake is moving beside you. Boost a little ahead and turn across in front of its head. It runs into your side, and all its orbs are yours.',
  },
  pit: {
    goal: 'Swallow more of the street than your rivals before the time is up.',
    rules: [
      'Things that fit in the hole fall in. Bigger things wait until you have grown.',
      'Start with cones and people, then go on to cars, trees and houses.',
      'You can swallow a rival that is clearly smaller, and a bigger one can swallow you.',
    ],
    touch: ['Touch and hold the street. The hole moves towards your finger.'],
    example:
      'You are still small and a bus will not fit. Follow the pavement and take the cones and bins. After one lap you have grown, and the bus is worth coming back for.',
  },
  turf: {
    goal: 'Own half of the map.',
    rules: [
      'Outside your own ground you draw a trail behind you.',
      'Come back to your ground and everything inside the loop becomes yours.',
      'If anyone touches your trail while you are out, you are out. Your own trail counts too.',
      'Cut a rival’s trail to knock them out.',
    ],
    touch: ['Swipe on the map to turn.', 'Or press the arrow buttons.'],
    example:
      'Go out six squares, turn, go along for six, and come home. A small loop is quick and safe. A long one takes more ground, but your trail is open for longer.',
  },
  show: {
    goal: 'Name the picture, or answer the clue, before the clock runs out.',
    rules: [
      'You have 15 seconds for each clue and can guess as often as you like.',
      'A quick answer is worth up to 10 points. Letters of the answer appear as time passes.',
      'Small spelling mistakes are accepted.',
      'Against the rival, you both have three lives and lose one for each miss.',
    ],
    touch: ['Type your answer and press Answer. Pass shows the answer and moves on.'],
    example:
      'The clue is “The longest bone in the human body” with five blanks. If you are not sure, wait for the first letter: F leads you to FEMUR, still for most of the points.',
  },
  'bench.reaction': {
    goal: 'Press as soon as the box turns green.',
    rules: [
      'Five tries, and the average is your result.',
      'Pressing before it turns green does not count, and you try again.',
    ],
    touch: ['Tap the box. Keep your finger just above the screen.'],
    example:
      'Red means wait. Two seconds later it turns green and you tap: 240 ms. Most people are between 200 and 300 ms.',
  },
  'bench.sequence': {
    goal: 'Repeat the squares in the order they flash.',
    rules: ['Every level adds one more square to the same order.', 'One wrong square ends the test.'],
    touch: ['Watch, then tap the squares in the same order.'],
    example:
      'Top left, middle, top left. Tap those three. In the next level the same three flash again with a fourth after them.',
  },
  'bench.aim': {
    goal: 'Hit all the targets as fast as you can.',
    rules: ['The clock starts with the first target.', 'Your result is the average time for one target.'],
    touch: ['Tap each target as it appears.'],
    example:
      'Hit one target and look for the next before you move. Going straight to it is quicker than rushing and missing.',
  },
  'bench.number': {
    goal: 'Remember a number that gets one digit longer each round.',
    rules: [
      'The number is shown for a short time and then hidden.',
      'Type it from memory. The first mistake ends the test.',
    ],
    touch: ['Type with the number keyboard, then press the button.'],
    example:
      'Instead of 7, 3, 9, 1, 4, 2 think 739 and 142. Two groups of three are easier to keep than six single digits.',
  },
  'bench.verbal': {
    goal: 'Say whether you have already seen each word in this test.',
    rules: ['Words come one at a time. Some come back.', 'Three mistakes end the test.'],
    touch: ['Tap Seen or New.'],
    example: 'RIVER comes first, so tap New. Ten words later RIVER comes again: now tap Seen.',
  },
  'bench.chimp': {
    goal: 'Tap the numbers in order, from 1 up.',
    rules: [
      'After your first tap, the other numbers are hidden.',
      'Each round you finish adds one number.',
      'A wrong square is a strike. Three strikes end the test.',
    ],
    touch: ['Tap the squares in the order of the numbers.'],
    example:
      'Take as long as you like before the first tap. Trace the path 1, 2, 3, 4 with your eyes, and only then start.',
  },
  'bench.visual': {
    goal: 'Remember which squares lit up.',
    rules: [
      'Some squares light up for a moment. Tap the same ones in any order.',
      'Three wrong squares on one board cost a life, and you have three lives.',
      'The board grows as you go on.',
    ],
    touch: ['Tap the squares that were lit.'],
    example: 'Do not learn single squares. See them as shapes: an L in the corner and a line below it.',
  },
  'bench.typing': {
    goal: 'Type the line quickly and without mistakes.',
    rules: [
      'The clock starts with your first key.',
      'Your result is in words a minute, where five letters are one word.',
    ],
    touch: ['Type with the phone keyboard. A line typed without mistakes beats a fast one full of them.'],
    example: '50 letters in 15 seconds are 10 words in a quarter of a minute, which is 40 words a minute.',
  },
  'play.reaction': {
    goal: 'Press as soon as the signal comes.',
    rules: [
      'The signal is a green panel or a beep. Choose under Cue.',
      'Five tries, and the average is your result.',
      'Pressing too early does not count, and you try again.',
    ],
    touch: ['Tap the panel. Keep your finger just above the screen.'],
    example:
      'Red means wait. After a few seconds it turns green and you tap: 250 ms. Do not try to guess the moment, the wait is different each time.',
  },
  'play.lights': {
    goal: 'Go the moment the five red lights go out.',
    rules: [
      'The lights come on one by one, a second apart.',
      'They all go out together after a wait you cannot predict.',
      'Going before that is a jump start and ends the try.',
    ],
    touch: ['Tap anywhere on the stage to go.'],
    example:
      'The fifth light comes on and nothing happens for two seconds. Hold still. All five go dark, you tap, and the screen shows 280 ms.',
  },
  'play.cps': {
    goal: 'Click as many times as you can before the clock runs out.',
    rules: [
      'The clock starts with your first click.',
      'Choose 5, 10 or 30 seconds. Each length keeps its own best.',
      'Your result is clicks per second.',
    ],
    touch: ['Tap the pad. Two fingers in turn are quicker than one.'],
    example:
      '35 taps in 5 seconds are 7 a second. In 30 seconds the same speed is hard to keep, so start a little slower.',
  },
  'play.breath': {
    goal: 'Breathe slowly in time with the circle.',
    rules: [
      'Breathe in while the circle grows and out while it shrinks.',
      'When it stays still, hold your breath.',
      'The numbers under the circle are the seconds of each step.',
      'If you feel dizzy, stop and breathe normally.',
    ],
    touch: ['Choose a pattern and a length, then press Play.', 'The pause button stops the circle where it is.'],
    example:
      'Box is 4, 4, 4, 4: in for four seconds, hold for four, out for four, hold for four. One round takes 16 seconds.',
  },
}
