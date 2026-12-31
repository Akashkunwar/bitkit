import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PdfJobFiles, PdfJobResult } from '../../components/PdfJob'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import type { CleanNote, Finding, HiddenKind, HiddenReport } from '../../lib/pdfClean'
import { loadPdfLib } from '../../lib/pdfLib'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfJob } from '../../lib/usePdfJob'
import { useWarmEngine } from '../../lib/useWarmEngine'
import './pdfclean.css'

type Kind = Exclude<HiddenKind, 'versions'>
type Words = { en: string; hi: string; about: { en: string; hi: string } }

const KINDS: Record<Kind, Words> = {
  details: {
    en: 'Hidden details',
    hi: 'छिपी जानकारी',
    about: {
      en: 'Author, title, dates, the program used, and camera details inside photos',
      hi: 'लिखने वाले का नाम, शीर्षक, तारीख़ें, इस्तेमाल किया गया प्रोग्राम, और फ़ोटो में छिपी कैमरे की जानकारी',
    },
  },
  scripts: {
    en: 'Scripts and actions',
    hi: 'स्क्रिप्ट और अपने आप चलने वाले काम',
    about: {
      en: 'Code that runs when the file opens, starts a program or sends a form',
      hi: 'वह कोड जो फ़ाइल खुलने पर चलता है, प्रोग्राम शुरू करता है या फ़ॉर्म भेजता है',
    },
  },
  files: {
    en: 'Attached files and media',
    hi: 'जुड़ी फ़ाइलें और मीडिया',
    about: { en: 'Files, sounds and videos stored inside the PDF', hi: 'PDF के अंदर रखी फ़ाइलें, आवाज़ें और वीडियो' },
  },
  comments: {
    en: 'Comments and drawings',
    hi: 'टिप्पणियाँ और चित्र',
    about: {
      en: 'Notes, highlights, stamps and drawings laid over the pages',
      hi: 'पेजों के ऊपर लगे नोट, हाइलाइट, मोहरें और चित्र',
    },
  },
  links: {
    en: 'Links to other places',
    hi: 'बाहर जाने वाले लिंक',
    about: {
      en: 'Websites and other files. Links inside the document keep working',
      hi: 'वेबसाइटें और दूसरी फ़ाइलें। दस्तावेज़ के अंदर के लिंक चलते रहेंगे',
    },
  },
  layers: {
    en: 'Hidden layers',
    hi: 'छिपी परतें',
    about: {
      en: 'Parts of the pages that are switched off but can be switched on',
      hi: 'पेज के वे हिस्से जो बंद हैं पर चालू किए जा सकते हैं',
    },
  },
}
const ORDER = Object.keys(KINDS) as Kind[]

export default function PdfCleanTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [off, setOff] = useState<ReadonlySet<Kind>>(new Set())
  const job = usePdfJob<HiddenReport, CleanNote>(async ({ bytes }) =>
    (await import('../../lib/pdfClean')).findHidden(bytes),
  )
  useWarmEngine(loadPdfLib)
  useHandoff((payload) => {
    if (payload.files?.length) void job.take(payload.files)
  })

  const total = (kind: HiddenKind): Finding => ({
    count: job.items.reduce((sum, item) => sum + item.info.found[kind].count, 0),
    samples: [...new Set(job.items.flatMap((item) => item.info.found[kind].samples))].slice(0, 5),
  })
  const versions = total('versions').count
  const anything = versions > 0 || ORDER.some((kind) => total(kind).count > 0)
  const chosen = versions > 0 || ORDER.some((kind) => total(kind).count > 0 && !off.has(kind))

  const toggle = (kind: Kind) => {
    job.reset()
    setOff((current) => {
      const next = new Set(current)
      if (!next.delete(kind)) next.add(kind)
      return next
    })
  }

  const clean = () =>
    job.run(async ({ bytes }) => {
      const { cleanPdf } = await import('../../lib/pdfClean')
      return cleanPdf(bytes, new Set(ORDER.filter((kind) => !off.has(kind))))
    }, 'clean')

  const report = ({ removed, left }: CleanNote) => {
    const gone = ORDER.filter((kind) => removed[kind].count)
    const stayed = ORDER.filter((kind) => left[kind].count && !off.has(kind))
    return (
      <>
        {gone.length || removed.versions.count ? (
          <ul>
            {gone.map((kind) => (
              <li key={kind}>
                {L(
                  `${KINDS[kind].en}: ${removed[kind].count} removed`,
                  `${KINDS[kind].hi}: ${removed[kind].count} हटाई गईं`,
                )}
              </li>
            ))}
            {removed.versions.count ? (
              <li>{L('Earlier versions of the document removed', 'दस्तावेज़ के पुराने रूप हटाए गए')}</li>
            ) : null}
          </ul>
        ) : (
          <p className="hint">{L('There was nothing to take out of it.', 'इसमें से हटाने लायक कुछ नहीं था।')}</p>
        )}
        <p className="hint">
          {stayed.length
            ? L(
                `The new file was checked once more. Still there: ${stayed.map((kind) => KINDS[kind].en).join(', ')}.`,
                `नई फ़ाइल फिर से जाँची गई। अब भी मौजूद: ${stayed.map((kind) => KINDS[kind].hi).join(', ')}।`,
              )
            : L(
                'The new file was checked once more: nothing you chose is left in it.',
                'नई फ़ाइल फिर से जाँची गई: आपने जो चुना उसमें से कुछ बाक़ी नहीं है।',
              )}
        </p>
      </>
    )
  }

  return (
    <ToolLayout
      title={L('Sanitize PDF', 'PDF से छिपी चीज़ें हटाएँ')}
      lede={L(
        'See what a PDF carries besides its pages, and take it out before you share it.',
        'देखें कि PDF में पेजों के अलावा क्या-क्या है, और भेजने से पहले उसे निकाल दें।',
      )}
    >
      <div className="split">
        <section className="panel stack">
          <PdfJobFiles
            job={job}
            label={L('Drop the PDFs to clean.', 'साफ़ करने वाली PDF डालें।')}
            about={(info) => L(info.pages === 1 ? '1 page' : `${info.pages} pages`, `${info.pages} पेज`)}
          />
          <PdfJobResult job={job} from="pdfclean" report={({ note }) => report(note)} />
        </section>
        <aside className="panel stack">
          <h2>{L('What to take out', 'क्या निकालना है')}</h2>
          {ORDER.map((kind) => {
            const { count, samples } = total(kind)
            const words = KINDS[kind]
            return (
              <label key={kind} className="pcn-kind" data-none={(job.items.length > 0 && !count) || undefined}>
                <input type="checkbox" checked={!off.has(kind)} onChange={() => toggle(kind)} />
                <span>
                  <strong>{L(words.en, words.hi)}</strong>
                  {job.items.length ? (
                    <span className="pcn-count">
                      {count ? L(`${count} found`, `${count} मिलीं`) : L('none', 'कुछ नहीं')}
                    </span>
                  ) : null}
                  <span className="hint">
                    {samples.length ? samples.join(' · ') : L(words.about.en, words.about.hi)}
                  </span>
                </span>
              </label>
            )
          })}
          {versions ? (
            <p className="hint">
              {L(
                'This file also holds earlier versions of itself, with what was changed or deleted since. They are always taken out.',
                'इस फ़ाइल में इसके पुराने रूप भी हैं, बाद में बदली या हटाई गई चीज़ों के साथ। वे हमेशा निकाल दिए जाते हैं।',
              )}
            </p>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!job.items.length || !chosen || Boolean(job.running)}
            onClick={() => void clean()}
          >
            {L('Clean and download', 'साफ़ करें और डाउनलोड करें')}
          </button>
          <p className="hint">
            {!job.items.length
              ? L('Add a PDF first.', 'पहले PDF डालें।')
              : !anything
                ? L('Nothing hidden was found in this file.', 'इस फ़ाइल में कुछ छिपा हुआ नहीं मिला।')
                : L(
                    'Words on the pages stay, also very small or white ones, and so do answers in form fields. A digital signature stops being valid.',
                    'पेजों पर लिखे शब्द रहते हैं, बहुत छोटे या सफ़ेद भी, और फ़ॉर्म के जवाब भी। डिजिटल हस्ताक्षर मान्य नहीं रहता।',
                  )}{' '}
            <Link to="/pdf">{L('Black out words in the PDF editor', 'शब्द काले करने हों तो PDF एडिटर खोलें')}</Link>
          </p>
        </aside>
      </div>
    </ToolLayout>
  )
}
