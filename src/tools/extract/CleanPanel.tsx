import { useMemo, useState } from 'react'
import { useI18n } from '../../lib/i18n'
import { useShareLink } from '../../lib/shareLink'
import { CLEAN_IDS, cleanText, type CleanId } from '../../lib/textClean'
import { useQueryMode } from '../../lib/useQueryMode'
import { Result } from './Result'
import { Switch } from './Switch'

type Job = { id: CleanId; en: string; hi: string; hint: string; hintHi: string }

const GROUPS: { en: string; hi: string; jobs: Job[] }[] = [
  {
    en: 'Spaces and characters',
    hi: 'स्पेस और अक्षर',
    jobs: [
      {
        id: 'spaces',
        en: 'Remove extra spaces',
        hi: 'फ़ालतू स्पेस हटाएँ',
        hint: 'Runs of spaces become one, and several blank lines become one.',
        hintHi: 'कई स्पेस एक हो जाते हैं, और कई खाली पंक्तियाँ भी एक।',
      },
      {
        id: 'join',
        en: 'Remove line breaks',
        hi: 'पंक्तियाँ जोड़ें',
        hint: 'Joins the short lines of text copied from a PDF or an email. Blank lines still separate paragraphs.',
        hintHi: 'PDF या ईमेल से कॉपी की छोटी पंक्तियाँ जोड़ता है। खाली पंक्ति से नया पैराग्राफ़ बना रहता है।',
      },
      {
        id: 'straight',
        en: 'Smart quotes to straight',
        hi: 'घुमावदार कोट सीधे करें',
        hint: 'Curly quotes become " and \', dashes become - and --, … becomes ...',
        hintHi: 'घुमावदार कोट " और \' बनते हैं, डैश - और --, और … बनता है ...',
      },
      {
        id: 'curly',
        en: 'Straight quotes to smart',
        hi: 'सीधे कोट घुमावदार करें',
        hint: 'Quotes curl by position, and hyphens used as dashes become real ones.',
        hintHi: 'कोट जगह के हिसाब से मुड़ते हैं, और डैश की जगह लगे हाइफ़न असली डैश बनते हैं।',
      },
      {
        id: 'plain',
        en: 'Fancy text to plain',
        hi: 'सजावटी अक्षर सादे करें',
        hint: 'Turns 𝐛𝐨𝐥𝐝, 𝓈𝒸𝓇𝒾𝓅𝓉, ｆｕｌｌｗｉｄｔｈ, Ⓒⓘⓡⓒⓛⓔⓓ and upside-down text back into plain letters.',
        hintHi: '𝐛𝐨𝐥𝐝, 𝓈𝒸𝓇𝒾𝓅𝓉, ｆｕｌｌｗｉｄｔｈ, Ⓒⓘⓡⓒⓛⓔⓓ और उल्टे लिखे टेक्स्ट को सादे अक्षरों में लौटाता है।',
      },
      {
        id: 'accents',
        en: 'Remove accents',
        hi: 'लहजे के निशान हटाएँ',
        hint: 'É becomes E. The letters stay and their marks go.',
        hintHi: 'É से E बनता है। अक्षर रहते हैं, निशान हटते हैं।',
      },
      {
        id: 'invisible',
        en: 'Remove hidden characters',
        hi: 'छिपे अक्षर हटाएँ',
        hint: 'Takes out zero-width spaces, direction marks, soft hyphens and the byte-order mark.',
        hintHi: 'शून्य चौड़ाई के स्पेस, दिशा के निशान, नरम हाइफ़न और byte-order mark हटाता है।',
      },
    ],
  },
  {
    en: 'Lines',
    hi: 'पंक्तियाँ',
    jobs: [
      {
        id: 'sort',
        en: 'Sort A to Z',
        hi: 'A से Z क्रम में लगाएँ',
        hint: '2 comes before 10.',
        hintHi: '10 से पहले 2 आता है।',
      },
      {
        id: 'sort-desc',
        en: 'Sort Z to A',
        hi: 'Z से A क्रम में लगाएँ',
        hint: '10 comes before 2.',
        hintHi: '2 से पहले 10 आता है।',
      },
      {
        id: 'unique',
        en: 'Remove repeated lines',
        hi: 'दोहराई पंक्तियाँ हटाएँ',
        hint: 'Keeps the first of each line. Capitals and spaces must match.',
        hintHi: 'हर पंक्ति की पहली प्रति रहती है। बड़े-छोटे अक्षर और स्पेस एक जैसे हों।',
      },
      {
        id: 'blank',
        en: 'Remove blank lines',
        hi: 'खाली पंक्तियाँ हटाएँ',
        hint: 'Lines with only spaces go too.',
        hintHi: 'सिर्फ़ स्पेस वाली पंक्तियाँ भी हटती हैं।',
      },
      {
        id: 'trim',
        en: 'Trim each line',
        hi: 'पंक्तियों के सिरे साफ़ करें',
        hint: 'Removes the spaces at the start and end of every line.',
        hintHi: 'हर पंक्ति के आगे और पीछे के स्पेस हटाता है।',
      },
      {
        id: 'reverse',
        en: 'Reverse the order',
        hi: 'क्रम उलटें',
        hint: 'The last line comes first.',
        hintHi: 'आख़िरी पंक्ति सबसे पहले।',
      },
      {
        id: 'shuffle',
        en: 'Shuffle',
        hi: 'फेंटें',
        hint: 'Every order is equally likely.',
        hintHi: 'हर क्रम की संभावना बराबर है।',
      },
      {
        id: 'number',
        en: 'Add line numbers',
        hi: 'पंक्ति संख्या जोड़ें',
        hint: 'Numbers each line the way you choose below.',
        hintHi: 'नीचे चुने ढंग से हर पंक्ति पर संख्या लगाता है।',
      },
      {
        id: 'unnumber',
        en: 'Remove line numbers',
        hi: 'पंक्ति संख्या हटाएँ',
        hint: 'Takes a number and its mark (1. 1) 1: 1|) off the start of every line.',
        hintHi: 'हर पंक्ति की शुरुआत से संख्या और उसका निशान (1. 1) 1: 1|) हटाता है।',
      },
    ],
  },
  {
    en: 'Unicode forms',
    hi: 'यूनिकोड रूप',
    jobs: [
      {
        id: 'nfc',
        en: 'Normalise to NFC',
        hi: 'NFC में बदलें',
        hint: 'A letter and its mark become one character. Most software expects this.',
        hintHi: 'अक्षर और उसका निशान एक अक्षर बनते हैं। ज़्यादातर सॉफ़्टवेयर यही चाहते हैं।',
      },
      {
        id: 'nfd',
        en: 'Normalise to NFD',
        hi: 'NFD में बदलें',
        hint: 'A letter and its mark become two characters.',
        hintHi: 'अक्षर और उसका निशान दो अक्षर बनते हैं।',
      },
      {
        id: 'nfkc',
        en: 'Normalise to NFKC',
        hi: 'NFKC में बदलें',
        hint: 'Also turns lookalikes such as ﬁ and ² into fi and 2.',
        hintHi: 'ﬁ और ² जैसे मिलते-जुलते अक्षर भी fi और 2 बनते हैं।',
      },
    ],
  },
]

const SEPARATORS = ['. ', ') ', ': ', '\t', ' | ', ' ']

export function CleanPanel({ text, onUse }: { text: string; onUse: (value: string) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [id, setId] = useQueryMode<CleanId>(CLEAN_IDS, 'spaces', 'do')
  const [start, setStart] = useState('1')
  const [separator, setSeparator] = useState('. ')
  const [pad, setPad] = useState(true)
  const [skipBlank, setSkipBlank] = useState(false)
  useShareLink({
    start: [start, setStart],
    separator: [separator, setSeparator, SEPARATORS],
    pad: [pad, setPad],
    skipBlank: [skipBlank, setSkipBlank],
  })
  const [round, setRound] = useState(0)
  const job = GROUPS.flatMap((group) => group.jobs).find((item) => item.id === id)!

  const output = useMemo(
    () => cleanText(text, id, { start: Number(start) || 0, separator, pad, skipBlank }),
    // `round` shuffles again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, id, start, separator, pad, skipBlank, round],
  )

  return (
    <>
      <label className="field">
        <span>{L('What to do', 'क्या करना है')}</span>
        <select className="text-input" value={id} onChange={(event) => setId(event.target.value as CleanId)}>
          {GROUPS.map((group) => (
            <optgroup key={group.en} label={L(group.en, group.hi)}>
              {group.jobs.map((item) => (
                <option key={item.id} value={item.id}>
                  {L(item.en, item.hi)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <span className="hint">{L(job.hint, job.hintHi)}</span>
      </label>
      {id === 'number' ? (
        <>
          <div className="grid-2">
            <label className="field">
              <span>{L('Start at', 'शुरू करें')}</span>
              <input
                className="text-input"
                inputMode="numeric"
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            </label>
            <label className="field">
              <span>{L('Looks like', 'ऐसा दिखे')}</span>
              <select className="text-input" value={separator} onChange={(event) => setSeparator(event.target.value)}>
                {SEPARATORS.map((mark) => (
                  <option key={mark} value={mark}>
                    {`1${mark === '\t' ? L(' (tab) ', ' (टैब) ') : mark}${L('text', 'टेक्स्ट')}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row ext-switches">
            <Switch
              label={L('Same width for every number', 'हर संख्या की चौड़ाई बराबर')}
              checked={pad}
              onChange={setPad}
            />
            <Switch
              label={L('Skip blank lines', 'खाली पंक्तियाँ छोड़ें')}
              checked={skipBlank}
              onChange={setSkipBlank}
            />
          </div>
        </>
      ) : null}
      {id === 'shuffle' ? (
        <div className="row">
          <button type="button" className="btn" onClick={() => setRound((count) => count + 1)}>
            {L('Shuffle again', 'फिर फेंटें')}
          </button>
        </div>
      ) : null}
      <Result text={output} source={text} fileName="clean.txt" onUse={onUse} />
    </>
  )
}
