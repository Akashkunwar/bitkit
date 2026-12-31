import { gameQuestions } from '../content/gameQuestions'
import { JOB_HELP } from '../content/jobHelp'
import { JOB_HELP_HI } from '../content/jobHelpHi'
import { TOOL_HELP, type ToolHelp } from '../content/toolHelp'
import { TOOL_HELP_HI } from '../content/toolHelpHi'
import { TOOL_NOTES } from '../content/toolNotes'
import { HOW_TO as RULES } from '../lib/games/howto/en'
import { HOW_TO as RULES_HI } from '../lib/games/howto/hi'
import { TIPS } from '../lib/games/howto/tipsEn'
import { TIPS as TIPS_HI } from '../lib/games/howto/tipsHi'
import { GAME_ROSTER } from '../lib/games/roster'
import { toolText } from '../lib/hiTools'
import { LANGUAGES, type Language } from '../lib/i18n'
import { JOB_PAGES, jobForPath, type JobPage } from '../lib/jobPages'
import { helpAddress, type PageHelp } from '../lib/pageHelp'
import { toolForPath, tools, type ToolMeta } from '../registry'

type Words = {
  free: string
  freeGame: string
  devices: string
  devicesGame: string
  devicesOnline: string
  offline: string
  engine: string
  speech: string
  dictation: string
  opens: Record<string, string>
  opensLabel: string
  savesLabel: string
  steps: Record<'game' | 'file' | 'text', string[]>
  /** The last step of a game whose steps come from its own rules, which tell only what fingers do. */
  keys: string
}

const WORDS: Record<Language, Words> = {
  en: {
    free: 'It is free, with no account and no limit on how often you use it.',
    freeGame: 'It is free to play, with no account.',
    devices: 'It works on a phone, a tablet or a computer. What you open or type is handled in your browser.',
    devicesGame: 'It works on a phone, a tablet or a computer, and your scores stay in your browser.',
    devicesOnline:
      'It works on a phone, a tablet or a computer. The [privacy page](/privacy) says what it sends, and to whom.',
    offline: 'Once you have used it, it also works without a connection.',
    engine: 'It needs a connection the first time, to download its engine. After that it also works offline.',
    speech: 'It works offline with a voice stored on your device, and with the natural voice once that is downloaded.',
    dictation: 'It needs a connection in most browsers, because the browser’s maker turns the sound into words.',
    opens: {
      image: 'It opens pictures such as JPG, PNG and WebP.',
      pdf: 'It opens PDF files.',
      text: 'It takes text you type or paste, and text sent from another BitKit tool.',
    },
    opensLabel: 'Opens',
    savesLabel: 'Saves',
    steps: {
      game: ['Choose your settings.', 'Press Play.', 'Try to beat your best.'],
      file: [
        'Drop a file on the page, or choose one from your device.',
        'Choose the options you need.',
        'Copy or download the result.',
      ],
      text: ['Type or paste what you want to work on.', 'Choose the options you need.', 'Copy or download the result.'],
    },
    keys: 'Press How to play for the buttons of a keyboard or a game controller.',
  },
  hi: {
    free: 'यह मुफ़्त है। न खाता चाहिए, न इस्तेमाल की कोई सीमा है।',
    freeGame: 'खेलना मुफ़्त है, और खाता नहीं चाहिए।',
    devices:
      'यह फ़ोन, टैबलेट और कंप्यूटर पर चलता है। जो आप खोलते या लिखते हैं, उस पर काम आपके ब्राउज़र में ही होता है।',
    devicesGame: 'यह फ़ोन, टैबलेट और कंप्यूटर पर चलता है, और आपके स्कोर आपके ब्राउज़र में रहते हैं।',
    devicesOnline:
      'यह फ़ोन, टैबलेट और कंप्यूटर पर चलता है। यह क्या भेजता है और किसे, यह [निजता पेज](/privacy) पर लिखा है।',
    offline: 'एक बार इस्तेमाल करने के बाद यह बिना इंटरनेट के भी चलता है।',
    engine: 'पहली बार इसे इंजन डाउनलोड करने के लिए इंटरनेट चाहिए। उसके बाद यह ऑफ़लाइन भी चलता है।',
    speech: 'डिवाइस में मौजूद आवाज़ से यह ऑफ़लाइन चलता है, और एक बार डाउनलोड होने के बाद प्राकृतिक आवाज़ से भी।',
    dictation:
      'ज़्यादातर ब्राउज़रों में इसे इंटरनेट चाहिए, क्योंकि आवाज़ को शब्दों में ब्राउज़र बनाने वाली कंपनी बदलती है।',
    opens: {
      image: 'यह JPG, PNG और WebP जैसी तस्वीरें खोलता है।',
      pdf: 'यह PDF फ़ाइलें खोलता है।',
      text: 'यह वह टेक्स्ट लेता है जो आप लिखें, चिपकाएँ या BitKit के दूसरे टूल से भेजें।',
    },
    opensLabel: 'क्या खुलता है',
    savesLabel: 'क्या सेव होता है',
    steps: {
      game: ['अपनी सेटिंग चुनें।', 'खेलें बटन दबाएँ।', 'अपना सबसे अच्छा स्कोर तोड़ने की कोशिश करें।'],
      file: ['पेज पर फ़ाइल डालें, या अपने डिवाइस से चुनें।', 'ज़रूरी विकल्प चुनें।', 'नतीजा कॉपी या डाउनलोड करें।'],
      text: ['जिस पर काम करना है, उसे लिखें या चिपकाएँ।', 'ज़रूरी विकल्प चुनें।', 'नतीजा कॉपी या डाउनलोड करें।'],
    },
    keys: 'कीबोर्ड या गेम कंट्रोलर के बटन “कैसे खेलें” में देखें।',
  },
}

/** Tools that are not simply ready offline once they have been opened. */
const OFFLINE: Record<string, 'engine' | 'speech' | 'dictation'> = {
  ocr: 'engine',
  cutout: 'engine',
  transcribe: 'engine',
  vocals: 'engine',
  speech: 'speech',
  dictation: 'dictation',
}

/** Tools that can send on what you say, type or write in them. Every other tool handles it in the browser. */
const SENDS = new Set(['speech', 'dictation', 'playground'])

/**
 * The rules and tips of a game, the same ones its How to play panel shows. A
 * page with several tests on it, such as Skill Tests, gets the aim and the
 * first tip of each.
 */
function gameHelp(id: string, language: Language): Pick<PageHelp, 'rules' | 'tips' | 'example'> {
  const rules = language === 'hi' ? RULES_HI : RULES
  const tips = language === 'hi' ? TIPS_HI : TIPS
  const how = rules[id]
  if (how) return { rules: how.rules, tips: tips[id], example: how.example }
  const parts = Object.keys(rules).filter((key) => key.startsWith(`${id}.`))
  if (!parts.length) return {}
  const named = (key: string, text: string) => {
    const part = key.slice(id.length + 1)
    const levels = Object.entries(GAME_ROSTER[id]?.levels ?? {})
    const name = levels.find(([level]) => level === part || level.startsWith(`${part}.`))?.[1][
      language === 'hi' ? 1 : 0
    ]
    return name ? `**${name.split(',')[0]}:** ${text}` : text
  }
  return {
    rules: parts.map((key) => named(key, rules[key].goal)),
    tips: parts.map((key) => named(key, tips[key][0])),
  }
}

/**
 * The help for one page: a tool, or one exact job it does. What nobody has
 * written yet is worked out from the catalogue entry, so no page is blank.
 */
export function pageHelp(tool: ToolMeta, language: Language, job?: JobPage): PageHelp {
  const words = WORDS[language]
  // The statistics page sits with the games but is not one to play.
  const game = tool.category === 'Games' && tool.id !== 'gamestats'
  const takesFile = tool.accepts?.some((kind) => kind !== 'text')
  const tools: Record<string, ToolHelp> = language === 'hi' ? TOOL_HELP_HI : TOOL_HELP
  const jobs: Record<string, ToolHelp> = language === 'hi' ? JOB_HELP_HI : JOB_HELP
  const forJob = job && jobs[job.path]
  // Its rules, tips and example. A page such as the chess clock has none.
  const playing = game ? gameHelp(tool.id, language) : {}
  const how = game ? (language === 'hi' ? RULES_HI : RULES)[tool.id] : undefined
  const notes = TOOL_NOTES[tool.id]?.[language]
  const written = forJob ?? tools[tool.id]
  return {
    about: written?.about ?? how?.goal ?? toolText(language, tool).blurb,
    steps:
      forJob?.steps ??
      notes?.steps ??
      written?.steps ??
      (how ? [...how.touch, words.keys] : words.steps[game ? 'game' : takesFile ? 'file' : 'text']),
    questions: forJob?.questions ?? notes?.questions ?? written?.questions ?? gameQuestions(tool.id, language),
    formula: forJob?.formula,
    facts: [
      ...(notes?.opens
        ? [`**${words.opensLabel}:** ${notes.opens}`]
        : (tool.accepts ?? []).map((kind) => words.opens[kind]).filter(Boolean)),
      ...(notes?.saves ? [`**${words.savesLabel}:** ${notes.saves}`] : []),
      ...(notes?.limits ?? []),
      game ? words.freeGame : words.free,
      playing.rules ? words.devicesGame : SENDS.has(tool.id) ? words.devicesOnline : words.devices,
      words[OFFLINE[tool.id] ?? 'offline'],
    ],
    game,
    ...playing,
  }
}

/** The help for a tool or job page, or null for a page that has none. */
export function helpForPath(path: string, language: Language): PageHelp | null {
  const tool = toolForPath(path)
  return tool ? pageHelp(tool, language, jobForPath(path)) : null
}

/** Every page's help, as the running app fetches it (src/lib/pageHelp.ts). */
export function helpFiles(): { file: string; text: string }[] {
  const paths = [...tools.map((tool) => tool.path), ...JOB_PAGES.map((job) => job.path)]
  return LANGUAGES.flatMap(({ code }) =>
    paths.map((path) => ({
      file: helpAddress(path, code).slice(1),
      text: JSON.stringify(helpForPath(path, code)),
    })),
  )
}
