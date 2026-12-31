import { useEffect, useState } from 'react'
import { Check, Link2 } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { findSecrets, LONG_LINK, MAX_LINK, sharedValues, shareLinkFor, type SecretKind } from '../lib/shareLink'
import { useCopied } from '../lib/useCopied'
import { Dialog } from './Dialog'
import { ErrorText } from './ErrorText'
import { ShareButton } from './ShareButton'
import { showNumber } from '../lib/numberStyle'
import './shareLinkDialog.css'

const SECRETS: Record<SecretKind, { en: string; hi: string }> = {
  key: { en: 'a private key or API key', hi: 'निजी या API कुंजी' },
  token: { en: 'a sign-in token', hi: 'साइन-इन टोकन' },
  password: { en: 'a password', hi: 'पासवर्ड' },
  card: { en: 'a card number', hi: 'कार्ड नंबर' },
  email: { en: 'an email address', hi: 'ईमेल पता' },
}

/** Asks whether a copied link should carry what is in the tool. */
export default function ShareLinkDialog({ onClose }: { onClose: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied(2400)
  const [failed, setFailed] = useState(false)
  // Taken once: the page behind cannot change while the window is open.
  const [held] = useState(sharedValues)
  const [secrets] = useState(() =>
    findSecrets(
      Object.values(held)
        .map((value) => (typeof value === 'string' ? value : JSON.stringify(value)))
        .join('\n'),
    ),
  )
  const [full, setFull] = useState<string | null>(null)
  const plain = window.location.href.replace(/#.*$/, '')

  useEffect(() => {
    let live = true
    void shareLinkFor(held, window.location.href).then((link) => live && setFull(link))
    return () => {
      live = false
    }
  }, [held])

  const tooLong = !!full && full.length > MAX_LINK
  const put = (text: string, key: string) => {
    setFailed(false)
    void copy(text, key).then((ok) => setFailed(!ok))
  }
  const count = (n: number) => showNumber(n)
  const mark = (key: string) =>
    copied === key ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />

  return (
    <Dialog title={L('Copy a link', 'लिंक कॉपी करें')} onClose={onClose}>
      <section className="share-link-choice">
        <h3>{L('With your text and settings', 'आपके लिखे और सेटिंग के साथ')}</h3>
        <p className="hint">
          {L(
            'It opens this tool the way you see it now. Anyone who gets the link can read what is in it, so leave out passwords, keys and private details.',
            'यह उपकरण वैसे ही खुलेगा जैसा अभी दिख रहा है। लिंक जिसके पास होगा, वह इसमें लिखा पढ़ सकेगा, इसलिए पासवर्ड, कुंजी और निजी जानकारी न रखें।',
          )}
        </p>
        {secrets.length ? (
          <p className="banner warn" role="alert">
            {L(
              `Check first: this looks like it holds ${secrets.map((kind) => SECRETS[kind].en).join(', ')}.`,
              `पहले देख लें: इसमें शायद ${secrets.map((kind) => SECRETS[kind].hi).join(', ')} है।`,
            )}
          </p>
        ) : null}
        {tooLong ? (
          <ErrorText>
            {L(
              'There is too much text for a link. Download it and send the file instead.',
              'लिंक के लिए यह बहुत लंबा है। इसे डाउनलोड करके फ़ाइल भेजें।',
            )}
          </ErrorText>
        ) : (
          <>
            {full && full.length > LONG_LINK ? (
              <p className="hint">
                {L(
                  `The link is ${count(full.length)} characters long. Some chat and mail apps cut links like that, so test it.`,
                  `लिंक ${count(full.length)} अक्षर लंबा है। कुछ चैट और मेल ऐप इतने लंबे लिंक काट देते हैं, इसलिए जाँच लें।`,
                )}
              </p>
            ) : null}
            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!full}
                onClick={() => full && put(full, 'full')}
              >
                {mark('full')}
                {copied === 'full'
                  ? L('Copied', 'कॉपी हो गया')
                  : L('Copy link with my text', 'मेरे लिखे के साथ कॉपी करें')}
              </button>
              {full ? <ShareButton text={full} /> : null}
            </div>
          </>
        )}
        <p className="hint">
          {L(
            'Your text sits after the # in the address. Browsers do not send that part to any server.',
            'आपका लिखा पते में # के बाद रहता है। ब्राउज़र वह हिस्सा किसी सर्वर को नहीं भेजता।',
          )}
        </p>
      </section>
      <section className="share-link-choice">
        <h3>{L('Only the tool', 'सिर्फ़ उपकरण')}</h3>
        <div className="dialog-actions">
          <button type="button" className="btn" data-autofocus onClick={() => put(plain, 'plain')}>
            {mark('plain')}
            {copied === 'plain' ? L('Copied', 'कॉपी हो गया') : L('Copy link to the tool', 'उपकरण का लिंक कॉपी करें')}
          </button>
        </div>
      </section>
      <span className="visually-hidden" role="status">
        {copied ? L('Link copied', 'लिंक कॉपी हो गया') : ''}
      </span>
      {failed ? (
        <ErrorText>
          {L('The browser did not let the link be copied.', 'ब्राउज़र ने लिंक कॉपी नहीं करने दिया।')}
        </ErrorText>
      ) : null}
    </Dialog>
  )
}
