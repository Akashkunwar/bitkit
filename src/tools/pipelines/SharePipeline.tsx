import { useEffect, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { ErrorText } from '../../components/ErrorText'
import { ShareButton } from '../../components/ShareButton'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { localPath } from '../../lib/localePath'
import { pipelineFile, pipelineLink, typedWords } from '../../lib/pipelineShare'
import type { Pipeline } from '../../lib/pipelines'
import { LONG_LINK } from '../../lib/shareLink'
import { useCopied } from '../../lib/useCopied'

type Props = { pipeline: Pipeline; onClose: () => void }

export function SharePipeline({ pipeline, onClose }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied(2500)
  const [link, setLink] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const words = typedWords(pipeline)

  // Made ahead of the press: Safari only lets a page copy straight from one.
  useEffect(() => {
    void pipelineLink(pipeline, window.location.origin + localPath(language, '/pipelines')).then(setLink)
  }, [pipeline, language])

  return (
    <Dialog title={L(`Share “${pipeline.name}”`, `“${pipeline.name}” शेयर करें`)} onClose={onClose}>
      <p>
        {L(
          'The link or file holds the name, the steps and their settings. Your files and passwords are never in it.',
          'लिंक या फ़ाइल में नाम, चरण और उनकी सेटिंग होती हैं। आपकी फ़ाइलें और पासवर्ड इसमें कभी नहीं होते।',
        )}
      </p>
      {words.length ? (
        <p className="banner warn pl-typed">
          {L('It also holds what you typed: ', 'इसमें आपका लिखा यह भी है: ')}
          {words.map((word) => `“${word}”`).join(', ')}
        </p>
      ) : null}
      {link && link.length > LONG_LINK ? (
        <p className="hint">
          {L(
            'This link is long, and some chat apps cut long links. The file is safer.',
            'यह लिंक लंबा है, और कुछ चैट ऐप लंबे लिंक काट देते हैं। फ़ाइल भेजना बेहतर है।',
          )}
        </p>
      ) : null}
      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          data-autofocus
          disabled={!link}
          onClick={() => void copy(link ?? '').then((ok) => setFailed(!ok))}
        >
          {copied ? L('Link copied', 'लिंक कॉपी हो गया') : L('Copy link', 'लिंक कॉपी करें')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const file = pipelineFile(pipeline)
            // The window that asks for a name would open behind this one.
            onClose()
            void downloadNamed(file, file.name)
          }}
        >
          {L('Save as a file', 'फ़ाइल में सेव करें')}
        </button>
        {link ? <ShareButton text={link} /> : null}
      </div>
      <StatusText>
        {copied ? L('Link copied. Paste it into a message.', 'लिंक कॉपी हो गया। इसे संदेश में पेस्ट करें।') : null}
      </StatusText>
      <ErrorText>
        {failed
          ? L(
              'The link could not be copied. Save it as a file instead.',
              'लिंक कॉपी नहीं हो सका। इसे फ़ाइल में सेव करें।',
            )
          : null}
      </ErrorText>
    </Dialog>
  )
}
