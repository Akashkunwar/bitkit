import { newMessage, readMessages, type ChatMessage } from '../../lib/mockups'
import { draftPhotos } from './pictures'

export const SIZES = ['large', '1080'] as const
export type OutputSize = (typeof SIZES)[number]

/** Choices that hold for every picture this page makes. */
export type Output = {
  size: OutputSize
  setSize: (size: OutputSize) => void
  marked: boolean
  setMarked: (marked: boolean) => void
}

/** Everything typed on this page, so a change of app keeps the words. */
export type Work = {
  name: string
  handle: string
  avatar?: string
  /** The small line under the name in a chat. */
  status: string
  lines: ChatMessage[]
  body: string
  photo?: string
  when: string
  likes: string
  comments: string
  shares: string
  caption: string
  /** "2h" beside a story or a notification. */
  ago: string
  sound: string
  bio: string
  posts: string
  followers: string
  following: string
  tiles?: string[]
  callState: string
  clock: string
  day: string
  app: string
  notice: string
  noteTitle: string
  note: string
  /** One app on each line, with its time. */
  usage: string
  yearTitle: string
  yearNumber: string
  yearUnit: string
  yearList: string
  crime: string
  reward: string
  badge: string
  awardTitle: string
  award: string
}

export type Change = (part: Partial<Work> | ((now: Work) => Partial<Work>)) => void

export function sampleWork(L: (en: string, hi: string) => string): Work {
  return {
    name: L('Asha', 'आशा'),
    handle: '@asha',
    status: L('online', 'ऑनलाइन'),
    lines: [
      newMessage({ kind: 'date', text: L('Today', 'आज') }),
      newMessage({ text: L('Are you close?', 'पहुँच रहे हो?'), time: '18:42' }),
      newMessage({
        mine: true,
        text: L('Two minutes. Save me a seat.', 'बस दो मिनट। मेरे लिए जगह रखना।'),
        time: '18:43',
      }),
    ],
    body: L(
      'First tomato of the year. It is very small and I am very proud.',
      'साल का पहला टमाटर। बहुत छोटा है और मुझे बहुत गर्व है।',
    ),
    when: L('8:12 AM · 4 June', 'सुबह 8:12 · 4 जून'),
    likes: '128',
    comments: '14',
    shares: '3',
    caption: L('On my way.', 'बस आ रहा हूँ।'),
    ago: L('2h', '2 घं'),
    sound: L('Original sound', 'मूल आवाज़'),
    bio: L('Balcony gardener.\nTomatoes, mostly small ones.', 'बालकनी में बागवानी।\nज़्यादातर छोटे टमाटर।'),
    posts: '42',
    followers: '1,208',
    following: '310',
    callState: L('calling…', 'कॉल जा रही है…'),
    clock: '9:41',
    day: L('Thursday, 4 June', 'गुरुवार, 4 जून'),
    app: L('Messages', 'संदेश'),
    notice: L('I found your keys. They were in the fridge.', 'तुम्हारी चाबी मिल गई। फ़्रिज में थी।'),
    noteTitle: L('Things to say sorry for', 'जिनके लिए माफ़ी माँगनी है'),
    note: L(
      'To my flatmates.\n\nYes, I ate the last mango. I also said it was the cat. We do not have a cat.\n\nI will do better.',
      'मेरे साथ रहने वालों के लिए।\n\nहाँ, आखिरी आम मैंने ही खाया था। मैंने बिल्ली का नाम लिया था। हमारे पास बिल्ली है ही नहीं।\n\nआगे ऐसा नहीं होगा।',
    ),
    usage: L(
      'Videos 2h 40m\nChat 1h 25m\nMaps 38m\nCamera 20m\nWork email 4m',
      'वीडियो 2घं 40मि\nचैट 1घं 25मि\nनक्शा 38मि\nकैमरा 20मि\nऑफ़िस ईमेल 4मि',
    ),
    yearTitle: L('What a year in the garden', 'बगीचे में कैसा साल रहा'),
    yearNumber: '1,284',
    yearUnit: L('tomatoes checked on', 'बार टमाटर देखे'),
    yearList: L(
      'Cherry tomatoes\nBasil\nOne brave chilli\nMint, everywhere\nThe watering can',
      'चेरी टमाटर\nतुलसी\nएक बहादुर मिर्च\nहर जगह पुदीना\nपानी का डिब्बा',
    ),
    crime: L('For stealing the last mango', 'आखिरी आम चुराने के लिए'),
    reward: L('5,000 mangoes', '5,000 आम'),
    badge: '🍅',
    awardTitle: L('Achievement unlocked!', 'नई उपलब्धि!'),
    award: L('Grew one tomato', 'एक टमाटर उगाया'),
  }
}

/** What to keep for a refresh. Photos stay in only while there is room for them. */
export const draftOf = (work: Work): Work =>
  draftPhotos(work, {
    ...work,
    avatar: undefined,
    photo: undefined,
    tiles: undefined,
    lines: work.lines.map(({ photo: _photo, ...rest }) => rest),
  })

/** A draft written before a field existed keeps what is on the page for it. */
export function fromDraft(saved: Partial<Work>, now: Work): Work {
  const next: Work = { ...now }
  for (const [key, value] of Object.entries(saved)) {
    if (key !== 'lines' && typeof value === 'string') Object.assign(next, { [key]: value })
  }
  if (Array.isArray(saved.tiles)) next.tiles = saved.tiles.filter((tile) => /^data:image\//.test(String(tile)))
  if (saved.lines) next.lines = readMessages(saved.lines)
  return next
}
