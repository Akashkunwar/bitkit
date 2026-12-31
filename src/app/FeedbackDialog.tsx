import { useMemo, useState } from 'react'
import { Copy, ExternalLink, Mail } from 'lucide-react'
import { Dialog } from '../components/Dialog'
import { ErrorText } from '../components/ErrorText'
import { StatusText } from '../components/StatusText'
import {
  feedbackIssue,
  feedbackMailto,
  feedbackText,
  feedbackTitle,
  MAX_MESSAGE,
  pageDetails,
  type Feedback,
  type FeedbackKind,
} from '../lib/feedback'
import { useI18n } from '../lib/i18n'
import { problemLines } from '../lib/problemLog'
import { copyText } from '../lib/useCopied'

type Props = {
  kind: FeedbackKind
  about: { en: string; shown: string }
  /** What the message starts with, such as a search that found nothing. */
  start?: string
  onClose: () => void
}

export default function FeedbackDialog({ kind, about, start = '', onClose }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const problem = kind === 'problem'
  const [message, setMessage] = useState(start.slice(0, MAX_MESSAGE))
  const [technical, setTechnical] = useState(true)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const details = useMemo(() => {
    const failed = problemLines(3)
    return [...pageDetails(), ...(failed.length ? ['What failed lately in this tab:', ...failed] : [])]
  }, [])

  const feedback: Feedback = { kind, about: about.en, message, details: problem && technical ? details : [] }
  const mailto = feedbackMailto(feedback)
  const empty = !message.trim()

  const copy = async () => {
    const ok = await copyText(`${feedbackTitle(feedback)}\n\n${feedbackText(feedback)}`)
    setCopied(ok ? 'yes' : 'no')
  }

  return (
    <Dialog
      title={problem ? L('Report a problem', 'गड़बड़ी बताएँ') : L('Suggest a tool', 'नया उपकरण सुझाएँ')}
      onClose={onClose}
    >
      <label className="field">
        <span>
          {problem
            ? L(`What went wrong in ${about.shown}?`, `क्या गड़बड़ हुई? (${about.shown})`)
            : L('What should the tool do?', 'उपकरण को क्या करना चाहिए?')}
        </span>
        <textarea
          rows={5}
          maxLength={MAX_MESSAGE}
          value={message}
          data-autofocus
          dir="auto"
          placeholder={
            problem
              ? L('What you did, and what happened', 'आपने क्या किया और क्या हुआ')
              : L('For example: turn a photo of a table into a spreadsheet', 'जैसे: टेबल की फ़ोटो से स्प्रेडशीट बनाना')
          }
          onChange={(event) => {
            setMessage(event.target.value)
            setCopied(null)
          }}
        />
      </label>
      {problem ? (
        <>
          <label className="row">
            <input type="checkbox" checked={technical} onChange={(event) => setTechnical(event.target.checked)} />
            <span>{L('Add these details about the page', 'पेज की यह जानकारी भी जोड़ें')}</span>
          </label>
          {technical ? (
            <>
              <pre className="feedback-details">{details.join('\n')}</pre>
              <p className="hint">
                {L(
                  'Read it before you send it. An error can repeat a few words of your work.',
                  'भेजने से पहले पढ़ लें। गड़बड़ी के टेक्स्ट में आपके काम के कुछ शब्द हो सकते हैं।',
                )}
              </p>
            </>
          ) : null}
        </>
      ) : null}
      <div className="dialog-actions">
        {mailto ? (
          <a className="btn btn-primary" href={mailto}>
            <Mail size={16} aria-hidden="true" />
            {L('Write an email', 'ईमेल लिखें')}
          </a>
        ) : null}
        <a
          className={mailto ? 'btn' : 'btn btn-primary'}
          href={feedbackIssue(feedback)}
          target="_blank"
          rel="noreferrer noopener"
        >
          <ExternalLink size={16} aria-hidden="true" />
          {L('Open on GitHub', 'GitHub पर खोलें')}
        </a>
        <button type="button" className="btn" disabled={empty} onClick={() => void copy()}>
          <Copy size={16} aria-hidden="true" />
          {L('Copy the text', 'टेक्स्ट कॉपी करें')}
        </button>
      </div>
      <StatusText>{copied === 'yes' ? L('Copied.', 'कॉपी हो गया।') : null}</StatusText>
      <ErrorText>
        {copied === 'no'
          ? L('Could not copy. Select the text and copy it yourself.', 'कॉपी नहीं हुआ। टेक्स्ट चुनकर खुद कॉपी करें।')
          : null}
      </ErrorText>
      <p className="hint">
        {L(
          'GitHub needs a free account and is public. It receives this text as soon as its page opens, so leave out anything private. Your files are never added.',
          'GitHub के लिए मुफ़्त खाता चाहिए और वह सबको दिखता है। उसका पेज खुलते ही यह टेक्स्ट उस तक पहुँच जाता है, इसलिए निजी बातें न लिखें। आपकी फ़ाइलें कभी नहीं जुड़तीं।',
        )}
      </p>
    </Dialog>
  )
}
