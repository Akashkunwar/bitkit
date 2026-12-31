import type { Language } from '../lib/i18n'

/**
 * Two questions people ask about each game, under the game and in the static
 * page. The rules and tips stand next to them, so an answer here says something
 * those do not. A game in toolNotes with questions of its own keeps those.
 */
type Pair = [q: string, a: string]

const QUESTIONS: Record<string, Record<Language, [Pair, Pair]>> = {
  snake: {
    en: [
      [
        'Can you fill the whole board?',
        'Yes, in principle. The board has 400 squares, and a snake that follows one loop through all of them never gets stuck.',
      ],
      [
        'Which is easier, Walls or Wrap around?',
        'Wrap around, because the edge does not stop you. Walls makes you plan your turns.',
      ],
    ],
    hi: [
      [
        'क्या पूरा बोर्ड भर सकता है?',
        'सिद्धांत में हाँ। बोर्ड पर 400 खाने हैं, और जो साँप सबसे होकर जाने वाला एक ही चक्कर दोहराए, वह कभी नहीं फँसता।',
      ],
      [
        'Walls आसान है या Wrap around?',
        'Wrap around, क्योंकि किनारा आपको नहीं रोकता। Walls में हर मोड़ सोचना पड़ता है।',
      ],
    ],
  },
  blocks: {
    en: [
      [
        'Why is clearing four rows at once worth so much?',
        'Four single rows give 400 points, four together 800. That is the reward for the risk of building high.',
      ],
      [
        'Does the game ever end by itself?',
        'No. It gets faster until a new piece has no room. The aim is your best score.',
      ],
    ],
    hi: [
      [
        'चार पंक्तियाँ एक साथ हटाने पर इतने अंक क्यों?',
        'एक-एक करके चार पंक्तियों के 400 अंक हैं, एक साथ 800। यह ऊँचा ढेर बनाने के जोखिम का इनाम है।',
      ],
      [
        'क्या खेल अपने आप ख़त्म होता है?',
        'नहीं। यह तेज़ होता जाता है जब तक नए टुकड़े की जगह न बचे। लक्ष्य अपना सबसे अच्छा स्कोर है।',
      ],
    ],
  },
  pong: {
    en: [
      [
        'Can two people play on one phone?',
        'Yes. Choose two players and put the phone between you. Each player drags on their own half.',
      ],
      ['How do I put a curve on the ball?', 'Move the paddle up or down at the moment it touches the ball.'],
    ],
    hi: [
      [
        'क्या एक फ़ोन पर दो लोग खेल सकते हैं?',
        'हाँ। दो खिलाड़ी चुनें और फ़ोन बीच में रखें। दोनों अपने-अपने आधे हिस्से में उँगली खींचें।',
      ],
      ['गेंद को घुमाकर कैसे मारूँ?', 'गेंद छूने के ठीक समय पैडल को ऊपर या नीचे चलाएँ।'],
    ],
  },
  breakout: {
    en: [
      [
        'What decides the angle of the ball?',
        'Only the spot where it lands on the paddle. The middle sends it up, the ends send it out to the side.',
      ],
      [
        'Why does a brick not break?',
        'Silver bricks need more than one hit. Keep hitting them, or clear the others first.',
      ],
    ],
    hi: [
      ['गेंद का कोण किससे तय होता है?', 'सिर्फ़ इससे कि वह पैडल पर कहाँ गिरी। बीच से ऊपर जाती है, सिरों से बगल की ओर।'],
      [
        'कोई ईंट टूटती क्यों नहीं?',
        'चाँदी रंग की ईंटों को एक से ज़्यादा बार मारना पड़ता है। मारते रहें, या पहले बाकी हटाएँ।',
      ],
    ],
  },
  mines: {
    en: [
      [
        'Can every board be solved without guessing?',
        'The Daily board can: it is checked before you get it. Other boards are random and may leave a last pair where you have to guess.',
      ],
      ['Can I lose on the first press?', 'No. The mines are laid after your first press, away from that square.'],
    ],
    hi: [
      [
        'क्या हर बोर्ड बिना अंदाज़े के हल होता है?',
        '“रोज़ का” बोर्ड होता है: वह आपको देने से पहले जाँचा जाता है। बाकी बोर्ड यूँ ही बनते हैं, और अंत में दो खानों के बीच अंदाज़ा लगाना पड़ सकता है।',
      ],
      ['क्या पहली बार दबाते ही हार सकता हूँ?', 'नहीं। माइन आपके पहली बार दबाने के बाद रखी जाती हैं, उस खाने से दूर।'],
    ],
  },
  slide: {
    en: [
      [
        'Is there anything after 2048?',
        'Yes, you can play on to 4096 and 8192. The largest tile that fits on a 4 by 4 board is 131,072.',
      ],
      [
        'Is 2048 luck or skill?',
        'Mostly skill. New tiles land anywhere, but a board kept in order copes with nearly all of them.',
      ],
    ],
    hi: [
      [
        'क्या 2048 के बाद भी कुछ है?',
        'हाँ, 4096 और 8192 तक खेल सकते हैं। 4 × 4 के बोर्ड पर सबसे बड़ी टाइल 131,072 की बन सकती है।',
      ],
      [
        '2048 किस्मत है या हुनर?',
        'ज़्यादातर हुनर। नई टाइल कहीं भी आती है, पर क्रम में रखा बोर्ड लगभग हर टाइल सँभाल लेता है।',
      ],
    ],
  },
  memory: {
    en: [
      [
        'Does this game train the memory?',
        'It makes you better at this game. Whether that helps with other things is not proven.',
      ],
      ['Is it good for small children?', 'Yes. Start with 4 × 3, which has only six pairs, and take turns.'],
    ],
    hi: [
      [
        'क्या इससे याददाश्त बढ़ती है?',
        'इससे आप इस खेल में अच्छे होते हैं। दूसरी चीज़ों में मदद मिलती है या नहीं, यह साबित नहीं है।',
      ],
      [
        'क्या यह छोटे बच्चों के लिए ठीक है?',
        'हाँ। 4 × 3 से शुरू करें, जिसमें सिर्फ़ छह जोड़े हैं, और बारी-बारी खेलें।',
      ],
    ],
  },
  tictactoe: {
    en: [
      [
        'Can the unbeatable computer be beaten?',
        'No. If both sides play well, tic-tac-toe is always a draw, and at that level the computer makes no mistakes.',
      ],
      [
        'Is it better to go first?',
        'Yes. Of all the ways a game can go, the first player wins clearly more than the second.',
      ],
    ],
    hi: [
      [
        'क्या अजेय कंप्यूटर को हराया जा सकता है?',
        'नहीं। दोनों ठीक खेलें तो यह खेल हमेशा बराबर रहता है, और उस लेवल पर कंप्यूटर गलती नहीं करता।',
      ],
      [
        'क्या पहले चलना अच्छा है?',
        'हाँ। जितनी तरह से खेल चल सकता है, उनमें पहला खिलाड़ी दूसरे से कहीं ज़्यादा बार जीतता है।',
      ],
    ],
  },
  asteroids: {
    en: [
      [
        'Why does my ship not stop?',
        'It drifts on after you stop the engine and slows down only a little. To stop sooner, turn round and push the other way.',
      ],
      ['Which saucer is worth more?', 'The one worth 1,000. It is harder to hit than the one worth 200.'],
    ],
    hi: [
      [
        'मेरा यान रुकता क्यों नहीं?',
        'इंजन बंद करने पर भी वह बहता रहता है और धीरे-धीरे ही धीमा होता है। जल्दी रुकने के लिए उलटा घूमें और दूसरी ओर धक्का दें।',
      ],
      ['किस तश्तरी के अंक ज़्यादा हैं?', 'जिसके 1,000 अंक हैं। उसे मारना 200 वाली से मुश्किल है।'],
    ],
  },
  ships: {
    en: [
      ['How many hits does it take to win?', 'Seventeen: the five ships cover 5, 4, 3, 3 and 2 squares.'],
      [
        'Does the computer know where my ships are?',
        'No. It fires by the same rules as you and only sees hits and misses.',
      ],
    ],
    hi: [
      ['जीतने के लिए कितने निशाने चाहिए?', 'सत्रह: पाँच जहाज़ 5, 4, 3, 3 और 2 खाने लेते हैं।'],
      [
        'क्या कंप्यूटर को मेरे जहाज़ों की जगह पता होती है?',
        'नहीं। वह आपकी ही तरह दागता है और सिर्फ़ लगा या चूका देखता है।',
      ],
    ],
  },
  cycles: {
    en: [
      ['Can I stop or slow down?', 'No. The bike always moves, so the only choice you have is when to turn.'],
      [
        'What happens to a rider’s wall after a crash?',
        'It disappears, and the space behind it opens up for everyone else.',
      ],
    ],
    hi: [
      ['क्या मैं रुक या धीमा हो सकता हूँ?', 'नहीं। बाइक हमेशा चलती है, इसलिए आप सिर्फ़ यह चुनते हैं कि कब मुड़ना है।'],
      [
        'टक्कर के बाद किसी की दीवार का क्या होता है?',
        'वह गायब हो जाती है, और उसके पीछे की जगह बाकी सबके लिए खुल जाती है।',
      ],
    ],
  },
  draughts: {
    en: [
      [
        'Is checkers the same as draughts?',
        'Yes, it is the same game under its American and its British name. This one follows the American rules on 64 squares.',
      ],
      [
        'Do I have to take a piece?',
        'Yes. If a jump is possible, you must make one. If there are several, you may choose which.',
      ],
    ],
    hi: [
      [
        'क्या checkers और draughts एक ही खेल हैं?',
        'हाँ, एक ही खेल के अमेरिकी और ब्रिटिश नाम हैं। यहाँ 64 खानों वाले अमेरिकी नियम चलते हैं।',
      ],
      ['क्या गोटी पकड़ना ज़रूरी है?', 'हाँ। कूद सकते हों तो कूदना ही पड़ेगा। कई कूद बनती हों, तो आप चुन सकते हैं।'],
    ],
  },
  repeat: {
    en: [
      [
        'How many pads can most people remember?',
        'Around seven single things. With groups and a rhythm many people get well past ten.',
      ],
      ['Can I play it without sound?', 'Yes. The pads also light up, so the order can always be seen.'],
    ],
    hi: [
      [
        'ज़्यादातर लोग कितने पैड याद रख पाते हैं?',
        'करीब सात अलग चीज़ें। हिस्सों और लय से बहुत-से लोग दस से काफ़ी आगे जाते हैं।',
      ],
      ['क्या बिना आवाज़ के खेल सकते हैं?', 'हाँ। पैड चमकते भी हैं, इसलिए क्रम हमेशा दिखता है।'],
    ],
  },
  flap: {
    en: [
      [
        'Why is it so hard?',
        'Each flap has the same strength, so you control only the timing. That takes practice, and short rounds make it quick to try again.',
      ],
      ['What score earns a medal?', 'Medals come at 10, 20, 30 and 40 points.'],
    ],
    hi: [
      [
        'यह इतना मुश्किल क्यों है?',
        'हर झटके की ताकत एक जैसी है, इसलिए आपके हाथ में सिर्फ़ समय है। इसमें अभ्यास लगता है, और छोटा खेल होने से फिर कोशिश झट हो जाती है।',
      ],
      ['मेडल कितने अंक पर मिलता है?', '10, 20, 30 और 40 अंक पर।'],
    ],
  },
  five: {
    en: [
      [
        'Is it an advantage to start?',
        'Yes, a large one. On an open board without extra rules, black can always win with perfect play. Take turns at starting.',
      ],
      ['Does six in a row count?', 'Yes. Here five or more in an unbroken line wins.'],
    ],
    hi: [
      [
        'क्या पहले चलने से फ़ायदा है?',
        'हाँ, बहुत। बिना ख़ास नियमों के, एकदम सही खेलने पर काला हमेशा जीत सकता है। बारी-बारी से पहले चलें।',
      ],
      ['क्या छह की सीध गिनी जाती है?', 'हाँ। यहाँ बिना टूटे पाँच या उससे ज़्यादा पर जीत है।'],
    ],
  },
  hopper: {
    en: [
      ['How do I know when a turtle will dive?', 'It turns red. Hop off before it goes under.'],
      ['How do I reach the next level?', 'Fill all five bays at the top. Each crossing fills one.'],
    ],
    hi: [
      ['कैसे पता चले कि कछुआ डुबकी लगाएगा?', 'वह लाल हो जाता है। उसके डूबने से पहले कूद जाएँ।'],
      ['अगला लेवल कैसे मिलेगा?', 'ऊपर के पाँचों घर भरें। हर बार पार करने पर एक भरता है।'],
    ],
  },
  invaders: {
    en: [
      ['Why do they get faster?', 'The fewer are left, the faster the rest move. The last one is the quickest of all.'],
      [
        'Can I fire more often?',
        'You have one shot in the air at a time. A shot that hits something near lets you fire again sooner.',
      ],
    ],
    hi: [
      ['वे तेज़ क्यों होते जाते हैं?', 'जितने कम बचते हैं, बाकी उतने तेज़ चलते हैं। आख़िरी वाला सबसे तेज़ होता है।'],
      [
        'क्या मैं जल्दी-जल्दी दाग सकता हूँ?',
        'एक समय में एक ही गोली हवा में रहती है। पास की चीज़ पर लगे, तो अगली जल्दी दाग सकते हैं।',
      ],
    ],
  },
  lights: {
    en: [
      [
        'Can every level be solved?',
        'Yes. Each level is made by pressing lights on a dark board, so there is always a way back.',
      ],
      ['What does par mean?', 'The fewest presses that can solve the level. You can always reach it.'],
    ],
    hi: [
      [
        'क्या हर लेवल हल हो सकता है?',
        'हाँ। हर लेवल बुझे बोर्ड पर बत्तियाँ दबाकर बनाया जाता है, इसलिए वापसी का रास्ता हमेशा होता है।',
      ],
      ['“पार” का मतलब क्या है?', 'सबसे कम कितनी बार दबाकर लेवल पूरा हो सकता है। वहाँ तक हमेशा पहुँचा जा सकता है।'],
    ],
  },
  catch: {
    en: [
      [
        'What costs a life?',
        'A fruit that you miss and a bomb that you catch. A star or a bomb that falls past costs nothing.',
      ],
      ['How do I score more?', 'Catch five things in a row to raise the multiplier, and then do not miss.'],
    ],
    hi: [
      ['जान किससे जाती है?', 'छूटे हुए फल से और पकड़े हुए बम से। तारा या बम पास से निकल जाए, तो कुछ नहीं कटता।'],
      ['ज़्यादा अंक कैसे मिलें?', 'लगातार पाँच चीज़ें पकड़ें ताकि अंक गुणा हों, और फिर चूकें नहीं।'],
    ],
  },
  lander: {
    en: [
      [
        'Why did I crash on the pad?',
        'You were sinking faster than 10, drifting faster than 6, or not upright. The panel is green only when all of it is safe.',
      ],
      ['Which pad should I take?', 'A narrow one pays more, a wide one is safer. When fuel is low, take the nearest.'],
    ],
    hi: [
      [
        'पैड पर उतरकर भी टूटा क्यों?',
        'गिरने की रफ़्तार 10 से ज़्यादा थी, बगल की 6 से ज़्यादा, या यान सीधा नहीं था। सब ठीक हो तभी पैनल हरा होता है।',
      ],
      ['कौन-सा पैड लूँ?', 'संकरे पैड के अंक ज़्यादा हैं, चौड़ा पैड आसान है। ईंधन कम हो तो सबसे पास वाला लें।'],
    ],
  },
  mole: {
    en: [
      ['How long is a round?', '60 seconds. Every golden mole adds two, and every bomb takes five away.'],
      [
        'Should I hit as fast as I can?',
        'No. A miss puts your multiplier back to one, so a sure hit is worth more than two quick tries.',
      ],
    ],
    hi: [
      ['एक राउंड कितना लंबा है?', '60 सेकंड। हर सुनहरा छछूंदर दो जोड़ता है, और हर बम पाँच घटाता है।'],
      [
        'क्या जितना हो सके तेज़ मारूँ?',
        'नहीं। चूकने पर गुणा फिर एक हो जाता है, इसलिए एक पक्का वार दो जल्दबाज़ वारों से अच्छा है।',
      ],
    ],
  },
  connect: {
    en: [
      [
        'Can the first player always win?',
        'Yes, with perfect play that starts in the centre column. It takes a long time to learn, so in real games either side can win.',
      ],
      ['Can I play a friend who is somewhere else?', 'Yes. Choose By link and send each move in a chat.'],
    ],
    hi: [
      [
        'क्या पहला खिलाड़ी हमेशा जीत सकता है?',
        'हाँ, अगर वह बीच के कॉलम से शुरू करके एकदम सही खेले। यह सीखने में बहुत समय लगता है, इसलिए असल में कोई भी जीत सकता है।',
      ],
      ['क्या दूर बैठे दोस्त के साथ खेल सकते हैं?', 'हाँ। “लिंक से” चुनें और हर चाल चैट में भेजें।'],
    ],
  },
  klondike: {
    en: [
      [
        'Can every deal be won?',
        'No. In free play some deals have no way through. The Daily deal always has one, because it is checked first.',
      ],
      [
        'Is drawing three cards harder than one?',
        'Yes, much harder, because you reach only every third card. Start with one.',
      ],
    ],
    hi: [
      [
        'क्या हर बाज़ी जीती जा सकती है?',
        'नहीं। खुले खेल में कुछ बाज़ियों का कोई रास्ता नहीं होता। “रोज़ का” वाली में हमेशा होता है, क्योंकि वह पहले जाँची जाती है।',
      ],
      [
        'क्या तीन पत्ते खोलना एक से मुश्किल है?',
        'हाँ, काफ़ी, क्योंकि सिर्फ़ हर तीसरा पत्ता हाथ आता है। एक से शुरू करें।',
      ],
    ],
  },
  fifteen: {
    en: [
      [
        'Can every shuffle be solved?',
        'Here, yes. Of all possible orders only half can be solved, and the game deals only those.',
      ],
      [
        'How many moves does it take at most?',
        'With the best play a 4 × 4 puzzle never needs more than 80 moves, and a 3 × 3 never more than 31.',
      ],
    ],
    hi: [
      [
        'क्या हर बार हल हो सकता है?',
        'यहाँ, हाँ। सारे संभव क्रमों में से आधे ही हल होते हैं, और यह खेल सिर्फ़ वही देता है।',
      ],
      [
        'ज़्यादा से ज़्यादा कितनी चालें लगती हैं?',
        'सबसे अच्छे खेल में 4 × 4 को 80 से ज़्यादा चालें कभी नहीं चाहिए, और 3 × 3 को 31 से ज़्यादा नहीं।',
      ],
    ],
  },
  blackjack: {
    en: [
      ['Can I win real money?', 'No. The chips are play money. They cannot be bought, and they cannot be cashed.'],
      [
        'How many decks are in use?',
        'Six, shuffled together. The dealer stands on every 17, and a blackjack pays 3 to 2.',
      ],
    ],
    hi: [
      ['क्या असली पैसे जीत सकते हैं?', 'नहीं। चिप सिर्फ़ खेलने के हैं। न ख़रीदे जाते हैं, न भुनाए।'],
      [
        'कितनी गड्डियाँ चलती हैं?',
        'छह, एक साथ मिली हुई। डीलर हर 17 पर रुकता है, और ब्लैकजैक पर 3 के बदले 2 का हिसाब है।',
      ],
    ],
  },
  runner: {
    en: [
      ['How do I jump higher?', 'Hold the jump instead of tapping it.'],
      ['Does the track end?', 'No. It goes on and gets faster until you hit something.'],
    ],
    hi: [
      ['ज़्यादा ऊँचा कैसे कूदूँ?', 'कूदने का बटन बस छुएँ नहीं, दबाए रखें।'],
      ['क्या रास्ता ख़त्म होता है?', 'नहीं। वह चलता रहता है और तेज़ होता जाता है, जब तक आप टकरा न जाएँ।'],
    ],
  },
  stack: {
    en: [
      ['Can the slab get wide again?', 'Yes. Three perfect drops in a row give back some width.'],
      [
        'How exact does a perfect drop have to be?',
        'Nearly in line is enough. The slab then snaps into place and nothing is cut off.',
      ],
    ],
    hi: [
      ['क्या पट्टी फिर चौड़ी हो सकती है?', 'हाँ। लगातार तीन बार एकदम सही गिराने पर कुछ चौड़ाई लौट आती है।'],
      ['एकदम सही कितना सही होना चाहिए?', 'लगभग सीध में होना काफ़ी है। तब पट्टी अपनी जगह बैठ जाती है और कुछ नहीं कटता।'],
    ],
  },
  towers: {
    en: [
      [
        'What is the formula for the fewest moves?',
        '2ⁿ − 1, where n is the number of discs. Every extra disc doubles the work and adds one.',
      ],
      [
        'What about the old story of 64 discs?',
        'At one move a second it would take 2⁶⁴ − 1 seconds, about 585 billion years.',
      ],
    ],
    hi: [
      [
        'सबसे कम चालों का सूत्र क्या है?',
        '2ⁿ − 1, जहाँ n डिस्क की गिनती है। हर नई डिस्क काम को दुगना करके एक जोड़ती है।',
      ],
      ['64 डिस्क वाली पुरानी कहानी का क्या?', 'हर सेकंड एक चाल से 2⁶⁴ − 1 सेकंड लगेंगे, यानी करीब 585 अरब साल।'],
    ],
  },
  master: {
    en: [
      ['How many codes are there?', 'With six colours and repeats, 1,296. Without repeats, 360.'],
      [
        'Can it always be solved in ten guesses?',
        'Easily. With six colours a careful player never needs more than five.',
      ],
    ],
    hi: [
      ['कुल कितने क्रम हो सकते हैं?', 'छह रंगों में, दोहराव के साथ, 1,296। बिना दोहराव के 360।'],
      [
        'क्या दस अंदाज़ों में हमेशा हल हो सकता है?',
        'आराम से। छह रंगों में सँभलकर खेलने वाले को पाँच से ज़्यादा कभी नहीं चाहिए।',
      ],
    ],
  },
  reversi: {
    en: [
      [
        'Why was my turn skipped?',
        'You could not turn any disc anywhere on the board. The other side then moves again.',
      ],
      [
        'Why did I lose with more discs all game?',
        'Discs change colour until the end. What counts is who owns the corners and still has moves.',
      ],
    ],
    hi: [
      [
        'पूरे खेल में ज़्यादा गोटियाँ थीं, फिर भी क्यों हारा?',
        'गोटियाँ अंत तक रंग बदलती हैं। असल बात यह है कि कोने किसके पास हैं और चालें किसकी बची हैं।',
      ],
      ['मेरी बारी अपने आप क्यों निकल गई?', 'आप कहीं भी एक भी गोटी नहीं पलट सकते थे। ऐसे में दूसरा फिर चलता है।'],
    ],
  },
  hangman: {
    en: [
      [
        'Which letters should I try first?',
        'E, A, O and I, then T, N, S and R. They are the most common in English words.',
      ],
      ['Are the words English?', 'Yes, also when BitKit is set to Hindi. The label tells you the topic.'],
    ],
    hi: [
      ['पहले कौन-से अक्षर आज़माऊँ?', 'E, A, O और I, फिर T, N, S और R। अंग्रेज़ी शब्दों में ये सबसे ज़्यादा आते हैं।'],
      [
        'क्या शब्द अंग्रेज़ी में हैं?',
        'हाँ, BitKit हिंदी में हो तब भी। ऊपर लिखा विषय बताता है कि शब्द किस बारे में है।',
      ],
    ],
  },
  push: {
    en: [
      [
        'I pushed a crate into a corner. What now?',
        'Undo a few steps, or start the level again. A crate in a corner cannot come out.',
      ],
      [
        'Is par the best possible result?',
        'It is a good number to aim for. You can solve a level with more pushes and still go on.',
      ],
    ],
    hi: [
      ['पेटी कोने में चली गई। अब क्या?', 'कुछ कदम वापस लें, या लेवल फिर से शुरू करें। कोने की पेटी बाहर नहीं आती।'],
      ['क्या “पार” सबसे अच्छा नतीजा है?', 'यह एक अच्छा लक्ष्य है। ज़्यादा धक्कों में पूरा करके भी आगे बढ़ सकते हैं।'],
    ],
  },
  yacht: {
    en: [
      ['How likely is five of a kind?', 'About 4.6% in a turn, if you go for it with all three rolls.'],
      ['Which box should I fill with zero?', 'Ones costs you least: at most five points, and usually two or three.'],
    ],
    hi: [
      ['पाँच एक जैसे आने की कितनी संभावना है?', 'एक बारी में करीब 4.6%, अगर तीनों बार उसी की कोशिश करें।'],
      [
        'किस खाने में शून्य भरूँ?',
        '“Ones” में सबसे कम नुकसान है: ज़्यादा से ज़्यादा पाँच अंक, और आम तौर पर दो या तीन।',
      ],
    ],
  },
  guess: {
    en: [
      [
        'Is the Daily word the same for everyone?',
        'Yes, and a new one comes each day. Unlimited gives you another word whenever you like.',
      ],
      ['Can a letter come twice?', 'Yes. If you type a letter twice and only one gets a colour, the word has it once.'],
    ],
    hi: [
      [
        'क्या “रोज़ का” शब्द सबके लिए एक है?',
        'हाँ, और हर दिन नया आता है। “जितने चाहें” में जब चाहें दूसरा शब्द मिलता है।',
      ],
      [
        'क्या एक अक्षर दो बार आ सकता है?',
        'हाँ। आप एक अक्षर दो बार लिखें और रंग एक पर ही आए, तो शब्द में वह एक ही बार है।',
      ],
    ],
  },
  boxes: {
    en: [
      [
        'Do I have to take a box I could take?',
        'No. Near the end it can pay to leave two and make the other side move first.',
      ],
      ['What size is best to learn on?', '3 × 3. It is over in a few minutes, and the chains are easy to see.'],
    ],
    hi: [
      [
        'जो डिब्बा ले सकता हूँ, क्या लेना ज़रूरी है?',
        'नहीं। अंत के पास दो छोड़कर दूसरे को पहले चलने पर मजबूर करना अच्छा रहता है।',
      ],
      ['सीखने के लिए कौन-सा आकार अच्छा है?', '3 × 3। कुछ मिनट में ख़त्म होता है, और कड़ियाँ साफ़ दिखती हैं।'],
    ],
  },
  higher: {
    en: [
      ['What happens with the same rank?', 'It is a tie. Your streak stays as it is and you go on.'],
      [
        'Is the deck shuffled again?',
        'Not during a run. One deck of 52 is used up card by card, so the odds change with every card.',
      ],
    ],
    hi: [
      ['बराबर का पत्ता आए तो?', 'वह बराबरी है। सिलसिला वैसा ही रहता है और खेल चलता है।'],
      [
        'क्या गड्डी फिर फेंटी जाती है?',
        'खेल के बीच में नहीं। 52 पत्तों की एक गड्डी ख़त्म होती जाती है, इसलिए हर पत्ते पर संभावना बदलती है।',
      ],
    ],
  },
  sudoku: {
    en: [
      [
        'Do I ever have to guess?',
        'No. Easy and Medium can be solved step by step with the simplest method. Hard may need more thinking, but it still has exactly one answer.',
      ],
      [
        'How few numbers can a puzzle start with?',
        '17. It was proved in 2012 that no puzzle with 16 has a single answer.',
      ],
    ],
    hi: [
      [
        'क्या कभी अंदाज़ा लगाना पड़ता है?',
        'नहीं। आसान और मध्यम सबसे सीधे तरीके से, कदम-दर-कदम हल होते हैं। कठिन में ज़्यादा सोचना पड़ सकता है, पर जवाब उसका भी एक ही है।',
      ],
      [
        'कम से कम कितनी संख्याओं से पहेली बन सकती है?',
        '17 से। 2012 में साबित हुआ कि 16 वाली किसी पहेली का एक ही जवाब नहीं होता।',
      ],
    ],
  },
  missile: {
    en: [
      [
        'How many missiles do I have?',
        'Ten in each of three bases, thirty for a wave. They are filled up before the next one.',
      ],
      ['Can the game be won?', 'No. The waves get harder until the last city falls. You play for your best score.'],
    ],
    hi: [
      [
        'मेरे पास कितनी मिसाइलें हैं?',
        'तीन ठिकानों में दस-दस, यानी एक लहर के लिए तीस। अगली लहर से पहले फिर भर जाती हैं।',
      ],
      [
        'क्या खेल जीता जा सकता है?',
        'नहीं। लहरें मुश्किल होती जाती हैं जब तक आख़िरी शहर न गिरे। आप अपने सबसे अच्छे स्कोर के लिए खेलते हैं।',
      ],
    ],
  },
  maze: {
    en: [
      [
        'Does following one wall always work?',
        'Yes, in these mazes, because every wall is joined to the outside. It is safe, but rarely the fastest way.',
      ],
      ['Can I print a maze?', 'Yes, in [[party]]. It makes mazes on paper, with the solution.'],
    ],
    hi: [
      [
        'क्या एक दीवार के साथ चलना हमेशा काम करता है?',
        'इन भूलभुलैयों में हाँ, क्योंकि हर दीवार बाहर से जुड़ी है। यह पक्का है, पर सबसे तेज़ कम ही होता है।',
      ],
      ['क्या भूलभुलैया छाप सकता हूँ?', 'हाँ, [[party]] में। वहाँ काग़ज़ के लिए भूलभुलैया बनती है, हल के साथ।'],
    ],
  },
  pegs: {
    en: [
      [
        'Can it really be solved with one peg in the centre?',
        'Yes. It takes 31 jumps. If one peg jumps several times in a row and that counts as one move, 18 moves are enough.',
      ],
      [
        'Is three or four pegs left a good result?',
        'It is a good start. Most people leave more than that on their first tries.',
      ],
    ],
    hi: [
      [
        'क्या सच में बीच में एक खूँटी बच सकती है?',
        'हाँ। 31 कूद लगती हैं। एक ही खूँटी की लगातार कूदों को एक चाल गिनें, तो 18 चालें काफ़ी हैं।',
      ],
      [
        'तीन या चार खूँटियाँ बचें तो कैसा है?',
        'शुरुआत के लिए अच्छा है। पहली कोशिशों में ज़्यादातर लोगों की इससे ज़्यादा बचती हैं।',
      ],
    ],
  },
  muncher: {
    en: [
      [
        'How do I score the most?',
        'Wait by a sunflower until several beetles are close. Each one you bump pays double the one before.',
      ],
      [
        'Do the beetles always hunt me?',
        'No. They take turns between hunting and going back to their own corners. Use those moments for the hard parts.',
      ],
    ],
    hi: [
      [
        'सबसे ज़्यादा अंक कैसे बनें?',
        'सूरजमुखी के पास रुकें जब तक कई भृंग पास न आ जाएँ। हर अगले पर पिछले से दुगने अंक मिलते हैं।',
      ],
      [
        'क्या भृंग हमेशा पीछा करते हैं?',
        'नहीं। कभी वे पीछा करते हैं, कभी अपने-अपने कोने में लौटते हैं। मुश्किल हिस्से तभी पूरे करें।',
      ],
    ],
  },
  ledge: {
    en: [
      ['How many stages are there?', 'Four. Each one ends at a flagpole.'],
      ['What does a power-up do?', 'You can take one hit without losing a life. It comes out of blocks with a gem.'],
    ],
    hi: [
      ['कितने स्टेज हैं?', 'चार। हर एक झंडे पर ख़त्म होता है।'],
      ['ताकत मिलने से क्या होता है?', 'एक चोट लगने पर जान नहीं जाती। वह रत्न वाले डिब्बों से निकलती है।'],
    ],
  },
  raid: {
    en: [
      [
        'Which gun is best?',
        'S, for most people: five shots in a fan hit without careful aim. M is good against one strong target.',
      ],
      ['Why is my gun gone?', 'You lose the special gun with a life. Shoot the next flying pod for a new one.'],
    ],
    hi: [
      [
        'कौन-सी बंदूक सबसे अच्छी है?',
        'ज़्यादातर लोगों के लिए S: पंखे की तरह फैलती पाँच गोलियाँ बिना ज़्यादा निशाने के लगती हैं। एक मज़बूत दुश्मन पर M अच्छी है।',
      ],
      ['मेरी बंदूक कहाँ गई?', 'जान जाने पर ख़ास बंदूक भी जाती है। नई के लिए अगला उड़ता डिब्बा गिराएँ।'],
    ],
  },
  rally: {
    en: [
      ['Which place do I need?', 'One of the first three of eight riders.'],
      [
        'Can I play without holding the throttle?',
        'Yes. Set Throttle to Automatic, and you only steer, brake and punch.',
      ],
    ],
    hi: [
      ['कौन-सा स्थान चाहिए?', 'आठ सवारों में पहले तीन में से एक।'],
      [
        'क्या एक्सीलरेटर पकड़े बिना खेल सकते हैं?',
        'हाँ। “Throttle” को “Automatic” पर रखें, फिर बस मोड़ना, ब्रेक और मुक्का आपका काम है।',
      ],
    ],
  },
  tanks: {
    en: [
      ['Why did I lose with tanks left?', 'The beacon was hit. One shell is enough, from an enemy or from you.'],
      ['Can I shoot through steel?', 'Not at first. Once your gun is fully upgraded, it can break steel too.'],
    ],
    hi: [
      ['टैंक बचे थे, फिर भी क्यों हारा?', 'बीकन पर गोला लगा। एक ही काफ़ी है, दुश्मन का हो या आपका।'],
      ['क्या लोहे को तोड़ सकते हैं?', 'शुरू में नहीं। बंदूक पूरी तरह मज़बूत हो जाए, तो वह लोहा भी तोड़ती है।'],
    ],
  },
  blast: {
    en: [
      ['Where is the exit?', 'Under one of the bricks. It opens only when every enemy is gone.'],
      [
        'How do I trap an enemy?',
        'Drop a bomb behind it in a dead end, and leave by the other side before the bomb goes off.',
      ],
    ],
    hi: [
      ['बाहर जाने का दरवाज़ा कहाँ है?', 'किसी एक ईंट के नीचे। वह तभी खुलता है जब सारे दुश्मन ख़त्म हों।'],
      ['दुश्मन को कैसे फँसाऊँ?', 'बंद गली में उसके पीछे बम रखें, और फटने से पहले दूसरी ओर से निकल जाएँ।'],
    ],
  },
  brawl: {
    en: [
      [
        'How do I avoid a punch?',
        'Step up or down the street as soon as a fist is pulled back. Punches go straight ahead.',
      ],
      ['How do I get health back?', 'Break crates. Some of them have food inside.'],
    ],
    hi: [
      ['मुक्के से कैसे बचूँ?', 'मुट्ठी पीछे जाते ही सड़क पर ऊपर या नीचे हट जाएँ। मुक्का सीधा आगे जाता है।'],
      ['ताकत वापस कैसे मिले?', 'पेटियाँ तोड़ें। कुछ में खाना होता है।'],
    ],
  },
  squadron: {
    en: [
      [
        'Why did a bullet go through my wing?',
        'Only the cockpit in the middle counts. The wings can touch bullets without harm.',
      ],
      [
        'When should I use a roll?',
        'When there is no gap left. You have three for each life, so do not save them all.',
      ],
    ],
    hi: [
      ['गोली पंख से निकल गई, चोट क्यों नहीं लगी?', 'सिर्फ़ बीच का कॉकपिट गिना जाता है। पंख पर गोली से कुछ नहीं होता।'],
      ['कलाबाज़ी कब करूँ?', 'जब निकलने की जगह न बचे। हर जान में तीन हैं, इसलिए सब बचाकर न रखें।'],
    ],
  },
  climb: {
    en: [
      [
        'Can I climb with the hammer?',
        'No. Take it on a long beam, use it, and wait until it is gone before you climb.',
      ],
      ['Why did I lose a life with nothing near me?', 'The bonus ran down to zero. It is also your clock.'],
    ],
    hi: [
      ['क्या हथौड़ा लेकर चढ़ सकते हैं?', 'नहीं। उसे लंबी बीम पर चलाएँ, और उसके ख़त्म होने के बाद चढ़ें।'],
      ['पास कुछ नहीं था, फिर भी जान क्यों गई?', 'बोनस शून्य हो गया था। वही आपकी घड़ी भी है।'],
    ],
  },
  pins: {
    en: [
      ['I lost the ball at once. Is it gone?', 'No. A ball lost in the first 8 seconds comes back.'],
      ['How high can the multiplier go?', 'Up to 5 times. All three top lanes or all three orange targets raise it.'],
    ],
    hi: [
      ['गेंद तुरंत गिर गई। क्या चली गई?', 'नहीं। पहले 8 सेकंड में गिरी गेंद वापस मिल जाती है।'],
      ['अंक कितने गुना हो सकते हैं?', '5 गुना तक। ऊपर की तीनों लेन या तीनों नारंगी निशानों से बढ़ता है।'],
    ],
  },
  ring: {
    en: [
      ['How do I win a fight?', 'By knockout, by three knockdowns in one round, or on points after three rounds.'],
      ['How do I get a star?', 'Land the first clean hit after your opponent has missed. The star buys one uppercut.'],
    ],
    hi: [
      ['मुकाबला कैसे जीतते हैं?', 'नॉकआउट से, एक राउंड में तीन बार गिराकर, या तीन राउंड के बाद अंकों से।'],
      ['तारा कैसे मिलता है?', 'सामने वाला चूके, तब पहला साफ़ मुक्का मारें। एक तारे से एक अपरकट लगता है।'],
    ],
  },
  haul: {
    en: [
      ['Do flips score?', 'Yes, but only if you land on the wheels. Landing on your head ends the run.'],
      [
        'What do I do when fuel is low?',
        'Roll downhill without gas and use it only for climbs, until you reach a red can.',
      ],
    ],
    hi: [
      ['क्या पलटी के अंक मिलते हैं?', 'हाँ, पर तभी जब पहियों पर उतरें। सिर के बल गिरे तो खेल खत्म।'],
      ['ईंधन कम हो तो क्या करूँ?', 'ढलान पर बिना गैस के लुढ़कें और सिर्फ़ चढ़ाई पर गैस दें, जब तक लाल डिब्बा न मिले।'],
    ],
  },
  bound: {
    en: [
      [
        'Can I tilt my phone to steer?',
        'Yes, on phones that allow it. Choose Tilt phone and allow the motion sensor when you are asked.',
      ],
      ['What do the colours of the pads mean?', 'Purple slides, brown breaks, and white is gone after one bounce.'],
    ],
    hi: [
      [
        'क्या फ़ोन झुकाकर चला सकते हैं?',
        'हाँ, जिन फ़ोन पर इसकी अनुमति हो। “Tilt phone” चुनें और पूछे जाने पर मोशन सेंसर की अनुमति दें।',
      ],
      [
        'पट्टियों के रंगों का मतलब क्या है?',
        'बैंगनी खिसकती है, भूरी टूटती है, और सफ़ेद एक उछाल के बाद गायब हो जाती है।',
      ],
    ],
  },
  fuse: {
    en: [
      [
        'Can I play with friends?',
        'Yes, two to four on one device. Pass it on after each turn. The last one with a life wins.',
      ],
      [
        'Why was my word refused?',
        'It needs at least three letters, has to hold the letters on the bomb side by side, and can be used once in a game. It must also be in the word list.',
      ],
    ],
    hi: [
      [
        'क्या दोस्तों के साथ खेल सकते हैं?',
        'हाँ, एक ही डिवाइस पर दो से चार लोग। हर बारी के बाद आगे दें। जिसकी जान आख़िर तक बचे वह जीता।',
      ],
      [
        'मेरा शब्द क्यों नहीं माना गया?',
        'शब्द में कम से कम तीन अक्षर हों, बम के अक्षर साथ-साथ हों, और वह इस खेल में पहले न आया हो। वह शब्दों की सूची में भी होना चाहिए।',
      ],
    ],
  },
  blob: {
    en: [
      ['Are the others real people?', 'No, the computer plays them. The game works without a connection.'],
      [
        'Which cells can I eat?',
        'Those at least a fifth smaller than you. If two are nearly the same size, neither can eat the other.',
      ],
    ],
    hi: [
      ['क्या बाकी असली लोग हैं?', 'नहीं, उन्हें कंप्यूटर चलाता है। यह बिना इंटरनेट के भी चलता है।'],
      [
        'कौन-से सेल खा सकता हूँ?',
        'जो आपसे कम से कम पाँचवाँ हिस्सा छोटे हों। लगभग बराबर हों, तो कोई किसी को नहीं खा सकता।',
      ],
    ],
  },
  wyrm: {
    en: [
      ['Can I run into myself?', 'Yes, without harm. Only the body of another snake puts you out.'],
      ['Are the other snakes real people?', 'No, the computer plays them, so you can start and stop when you like.'],
    ],
    hi: [
      ['क्या ख़ुद से टकरा सकता हूँ?', 'हाँ, और उससे कुछ नहीं होता। सिर्फ़ दूसरे साँप का शरीर आपको बाहर करता है।'],
      ['क्या बाकी साँप असली लोग हैं?', 'नहीं, उन्हें कंप्यूटर चलाता है, इसलिए जब चाहें शुरू करें और रुकें।'],
    ],
  },
  pit: {
    en: [
      [
        'What happens if a bigger hole swallows me?',
        'You come back somewhere else as a small hole and start to grow again.',
      ],
      ['Who wins?', 'The hole with the most points when the time is up.'],
    ],
    hi: [
      ['बड़ा छेद मुझे निगल ले तो?', 'आप कहीं और छोटे छेद के रूप में लौटते हैं और फिर से बढ़ते हैं।'],
      ['जीतता कौन है?', 'समय ख़त्म होने पर जिस छेद के अंक सबसे ज़्यादा हों।'],
    ],
  },
  turf: {
    en: [
      ['When am I out?', 'When anyone touches your trail while you are away from home. You can do that yourself too.'],
      ['How do I win?', 'Own half of the map. Many small loops get there more safely than one large one.'],
    ],
    hi: [
      ['मैं बाहर कब होता हूँ?', 'जब आप घर से बाहर हों और कोई आपकी लकीर छू ले। यह गलती ख़ुद से भी हो सकती है।'],
      ['जीतते कैसे हैं?', 'आधे नक्शे पर कब्ज़ा करके। एक बड़े चक्कर से ज़्यादा सुरक्षित कई छोटे चक्कर हैं।'],
    ],
  },
  show: {
    en: [
      ['Do I have to spell the answer exactly?', 'No. Small spelling mistakes are accepted.'],
      [
        'How are the points worked out?',
        'A quick answer gets up to 10 points. The longer you take, the fewer are left.',
      ],
    ],
    hi: [
      ['क्या वर्तनी एकदम सही होनी चाहिए?', 'नहीं। छोटी गलतियाँ चल जाती हैं।'],
      ['अंक कैसे गिने जाते हैं?', 'जल्दी जवाब पर 10 तक अंक मिलते हैं। जितनी देर, उतने कम।'],
    ],
  },
  bench: {
    en: [
      [
        'What is a good reaction time?',
        'Most people are between 200 and 300 ms on a screen. Part of that is the device itself, so compare only tries on the same one.',
      ],
      [
        'Do these tests measure how clever I am?',
        'No. They measure how you do in one small task today. Sleep, practice and the device change the result.',
      ],
    ],
    hi: [
      [
        'अच्छा रिएक्शन टाइम कितना है?',
        'स्क्रीन पर ज़्यादातर लोग 200 से 300 ms के बीच होते हैं। इसमें कुछ समय डिवाइस का भी है, इसलिए एक ही डिवाइस की कोशिशों की तुलना करें।',
      ],
      [
        'क्या ये टेस्ट दिमाग़ की तेज़ी नापते हैं?',
        'नहीं। ये सिर्फ़ बताते हैं कि आज एक छोटे काम में आप कैसे रहे। नींद, अभ्यास और डिवाइस से नतीजा बदलता है।',
      ],
    ],
  },
  play: {
    en: [
      [
        'What is a good number of clicks per second?',
        'Around 6 or 7 with one finger is usual. Keep to one length of time when you compare.',
      ],
      [
        'Why am I slower here than on another site?',
        'Screens, mice and browsers add their own delay. Only your own results on the same device tell you something.',
      ],
    ],
    hi: [
      ['एक सेकंड में कितने क्लिक अच्छे हैं?', 'एक उँगली से करीब 6 या 7 आम बात है। तुलना करते समय एक ही अवधि रखें।'],
      [
        'दूसरी साइट से यहाँ धीमा क्यों हूँ?',
        'स्क्रीन, माउस और ब्राउज़र अपनी देरी जोड़ते हैं। एक ही डिवाइस पर आपके अपने नतीजे ही कुछ बताते हैं।',
      ],
    ],
  },
  party: {
    en: [
      [
        'Can I draw names without anyone seeing the list?',
        'Yes. In Secret santa choose Pass the phone. Each person sees only their own name.',
      ],
      [
        'Do I get the solution to the word search and the maze?',
        'Yes, you can show it, and print the sheet with or without it.',
      ],
    ],
    hi: [
      [
        'क्या बिना किसी के सूची देखे नाम निकाल सकते हैं?',
        'हाँ। Secret santa में “Pass the phone” चुनें। हर कोई सिर्फ़ अपना नाम देखता है।',
      ],
      [
        'क्या शब्द खोज और भूलभुलैया का हल मिलता है?',
        'हाँ, उसे दिखा सकते हैं, और पन्ना हल के साथ या उसके बिना छाप सकते हैं।',
      ],
    ],
  },
  clock: {
    en: [
      ['What does 5 | 3 mean?', 'Five minutes for each player, and three seconds more after every move.'],
      [
        'What is the difference between Increment and Delay?',
        'An increment is added to your time, so you can gain time by moving fast. With a delay the clock only waits a little before it runs, so your time never grows.',
      ],
    ],
    hi: [
      ['5 | 3 का मतलब क्या है?', 'हर खिलाड़ी के लिए पाँच मिनट, और हर चाल के बाद तीन सेकंड और।'],
      [
        'Increment और Delay में क्या फ़र्क है?',
        'Increment आपके समय में जुड़ता है, इसलिए तेज़ चलकर समय बढ़ा सकते हैं। Delay में घड़ी चलने से पहले बस थोड़ा रुकती है, इसलिए समय कभी नहीं बढ़ता।',
      ],
    ],
  },
  playroom: {
    en: [
      ['Is the name picker fair?', 'Yes. Every name in the list has the same chance.'],
      [
        'Can I use it on a classroom screen?',
        'Yes. Go full screen, and the names and numbers are large enough to read from the back.',
      ],
    ],
    hi: [
      ['क्या नाम निष्पक्ष चुना जाता है?', 'हाँ। सूची के हर नाम की संभावना बराबर है।'],
      [
        'क्या इसे कक्षा की स्क्रीन पर चला सकते हैं?',
        'हाँ। पूरी स्क्रीन पर करें, तब नाम और संख्याएँ पीछे से भी पढ़ी जाती हैं।',
      ],
    ],
  },
}

/** The questions for one game in one language, or undefined when it has none here. */
export const gameQuestions = (id: string, language: Language): { q: string; a: string }[] | undefined =>
  QUESTIONS[id]?.[language].map(([q, a]) => ({ q, a }))

export const GAMES_WITH_QUESTIONS = Object.keys(QUESTIONS)
