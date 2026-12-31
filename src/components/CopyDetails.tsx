import { useI18n } from '../lib/i18n'
import { pageDetails } from '../lib/feedback'
import { pageName, problemLines } from '../lib/problemLog'
import { useCopied } from '../lib/useCopied'
import './copyDetails.css'

/** Copies what failed on this page, for the visitor to paste into a message. Nothing is sent. */
export function CopyDetails({ message }: { message: string }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied(2500)

  const details = () => {
    const logged = problemLines(5, pageName())
    return [`BitKit problem: ${message}`, ...pageDetails(), ...(logged.length ? ['Problems:', ...logged] : [])].join(
      '\n',
    )
  }

  return (
    <button
      type="button"
      className="copy-details no-print"
      title={L(
        'Copies the error, this page and your browser version, for you to send. Read it first: an error can repeat a few words of your work.',
        'गड़बड़ी, यह पेज और ब्राउज़र का वर्ज़न कॉपी होता है, ताकि आप भेज सकें। पहले पढ़ लें: गड़बड़ी में आपके काम के कुछ शब्द हो सकते हैं।',
      )}
      onClick={() => void copy(details())}
    >
      {copied ? L('Copied', 'कॉपी हो गया') : L('Copy details', 'जानकारी कॉपी करें')}
    </button>
  )
}
