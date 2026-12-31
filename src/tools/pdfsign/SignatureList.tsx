import { CircleAlert, CircleCheck, CircleX } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import type { SignatureResult } from '../../lib/pdfVerify'
import { useDay } from './useDay'

/** What was found about each signature, the plain answer first. */
export function SignatureList({ results }: { results: SignatureResult[] }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const day = useDay()

  return (
    <ul className="psn-list">
      {results.map((result, index) => {
        const { state, signer, chain, time, stamped, later, isStamp } = result
        const changed = later.kind === 'changed'
        const tone = state === 'broken' ? 'bad' : state === 'unknown' || changed || result.outOfDate ? 'care' : 'good'
        const Icon = { bad: CircleX, care: CircleAlert, good: CircleCheck }[tone]
        const who = signer?.owner.name || L('Unknown signer', 'अनजान हस्ताक्षरकर्ता')
        const root = chain[chain.length - 1]
        const facts: [string, string][] = []
        const fact = (name: string, value: string | false | null | undefined) => {
          if (value) facts.push([name, value])
        }
        fact(L('Organisation', 'संस्था'), signer?.owner.organisation !== who && signer?.owner.organisation)
        fact(
          isStamp ? L('Stamped at', 'समय की मोहर') : L('Signed at', 'हस्ताक्षर का समय'),
          stamped
            ? `${day(stamped.time)} ${stamped.by && !isStamp ? L(`(confirmed by ${stamped.by})`, `(${stamped.by} से प्रमाणित)`) : ''}`
            : time && `${day(time)} ${L('(by the clock of the signer)', '(हस्ताक्षरकर्ता की घड़ी से)')}`,
        )
        fact(L('Reason', 'कारण'), result.reason)
        fact(L('Place', 'स्थान'), result.place)
        fact(L('Page', 'पेज'), result.page !== null && String(result.page))
        fact(
          L('Certificate from', 'सर्टिफ़िकेट किसने दिया'),
          signer &&
            (signer.selfSigned
              ? L(
                  'the signer. Nobody else vouches for the name',
                  'ख़ुद हस्ताक्षरकर्ता ने। नाम की पुष्टि किसी और ने नहीं की',
                )
              : chain.length > 2
                ? `${signer.from.name}, ${root.owner.name}`
                : signer.from.name),
        )
        fact(
          L('Certificate valid', 'सर्टिफ़िकेट की अवधि'),
          signer &&
            L(
              `${day(signer.begins, true)} to ${day(signer.ends, true)}`,
              `${day(signer.begins, true)} से ${day(signer.ends, true)}`,
            ),
        )

        return (
          <li key={`${result.name}-${index}`} data-tone={tone}>
            <p className="psn-verdict">
              <Icon aria-hidden="true" />
              <strong>
                {isStamp
                  ? L(`Time stamp by ${who}`, `${who} की समय की मोहर`)
                  : L(`Signed by ${who}`, `${who} के हस्ताक्षर`)}
              </strong>
            </p>
            <p>
              {state === 'broken'
                ? L(
                    'Not valid. The signed part of the file was changed, or the signature is damaged.',
                    'मान्य नहीं। फ़ाइल का हस्ताक्षर किया हुआ हिस्सा बदला गया है, या हस्ताक्षर ख़राब है।',
                  )
                : state === 'unknown'
                  ? L(
                      'This kind of signature cannot be checked here. Open the file in Adobe Reader to check it.',
                      'इस तरह का हस्ताक्षर यहाँ जाँचा नहीं जा सकता। जाँच के लिए फ़ाइल Adobe Reader में खोलें।',
                    )
                  : L(
                      'The signature fits the file. The signed part was not changed.',
                      'हस्ताक्षर फ़ाइल से मेल खाता है। हस्ताक्षर किया हुआ हिस्सा बदला नहीं गया।',
                    )}
            </p>
            {state !== 'broken' && changed ? (
              <p>
                {later.pages.length
                  ? L(
                      `But after it was signed something was added or changed on ${later.pages.length === 1 ? 'page' : 'pages'} ${later.pages.slice(0, 20).join(', ')}. This signature does not cover that.`,
                      `पर हस्ताक्षर के बाद पेज ${later.pages.slice(0, 20).join(', ')} पर कुछ जोड़ा या बदला गया। यह हस्ताक्षर उसके लिए नहीं है।`,
                    )
                  : L(
                      'But the file was changed after it was signed. This signature does not cover that.',
                      'पर हस्ताक्षर के बाद फ़ाइल बदली गई। यह हस्ताक्षर उस बदलाव के लिए नहीं है।',
                    )}
              </p>
            ) : null}
            {state !== 'broken' && later.kind === 'harmless' ? (
              <p>
                {L(
                  'Something was added to the file later, such as another signature. The pages look the same.',
                  'बाद में फ़ाइल में कुछ जोड़ा गया, जैसे एक और हस्ताक्षर। पेज वैसे ही दिखते हैं।',
                )}
              </p>
            ) : null}
            {result.outOfDate ? (
              <p>
                {L(
                  'The certificate was not valid at the time of signing.',
                  'हस्ताक्षर के समय सर्टिफ़िकेट मान्य नहीं था।',
                )}
              </p>
            ) : null}
            {result.hash === 'SHA-1' ? (
              <p>
                {L(
                  'It uses SHA-1, an old method that can be forged. Do not rely on it alone.',
                  'इसमें SHA-1 है, जो पुराना तरीक़ा है और नक़ल हो सकता है। सिर्फ़ इस पर भरोसा न करें।',
                )}
              </p>
            ) : null}
            <dl>
              {facts.map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </li>
        )
      })}
    </ul>
  )
}
