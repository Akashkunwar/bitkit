import { PdfJobFiles, PdfJobResult } from '../../components/PdfJob'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import type { Issue, IssueKind, Level, PdfaCheck, PdfaNote } from '../../lib/pdfa'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfJob } from '../../lib/usePdfJob'
import { useQueryMode } from '../../lib/useQueryMode'
import { useWarmEngine } from '../../lib/useWarmEngine'
import './pdfa.css'

const LEVELS = ['2b', '1b'] as const

/** What is wrong, then what the converter does about it. */
const WORDS: Record<IssueKind, { en: [string, string]; hi: [string, string] }> = {
  label: {
    en: ['It does not say that it is this kind of PDF/A', 'The label is added.'],
    hi: ['इसमें नहीं लिखा कि यह इस तरह की PDF/A है', 'यह जानकारी जोड़ी जाएगी।'],
  },
  fonts: {
    en: ['Fonts are missing from the file', 'Known fonts are put in. Pages with other missing fonts become pictures.'],
    hi: ['फ़ाइल में फ़ॉन्ट नहीं हैं', 'जाने-पहचाने फ़ॉन्ट डाले जाएँगे। दूसरे ग़ायब फ़ॉन्ट वाले पेज तस्वीर बनेंगे।'],
  },
  profile: {
    en: ['No colour profile', 'The sRGB profile is added.'],
    hi: ['रंग प्रोफ़ाइल नहीं है', 'sRGB प्रोफ़ाइल जोड़ी जाएगी।'],
  },
  cmyk: {
    en: ['Printing ink colours (CMYK) without their profile', 'These pages become pictures in screen colours.'],
    hi: ['छपाई वाले रंग (CMYK) बिना प्रोफ़ाइल के', 'ये पेज स्क्रीन के रंगों में तस्वीर बनेंगे।'],
  },
  scripts: {
    en: ['Scripts or actions', 'They are taken out.'],
    hi: ['स्क्रिप्ट या अपने आप चलने वाले काम', 'ये हटा दिए जाएँगे।'],
  },
  files: {
    en: ['Attached files or media', 'They are taken out. Save them first if you need them.'],
    hi: ['जुड़ी फ़ाइलें या मीडिया', 'ये हटा दिए जाएँगे। ज़रूरत हो तो पहले सेव कर लें।'],
  },
  marks: {
    en: [
      'Form fields, comments or links that may look different elsewhere',
      'Fields and comments become part of the page. Links keep working.',
    ],
    hi: [
      'फ़ॉर्म, टिप्पणी या लिंक जो दूसरी जगह अलग दिख सकते हैं',
      'फ़ॉर्म और टिप्पणियाँ पेज का हिस्सा बन जाएँगी। लिंक चलते रहेंगे।',
    ],
  },
  layers: {
    en: ['Layers that can be switched on and off', 'What you see now stays, the switches go.'],
    hi: ['चालू-बंद होने वाली परतें', 'जो अभी दिखता है वही रहेगा, चालू-बंद करना हटेगा।'],
  },
  transparency: {
    en: ['See-through parts', 'If a page really uses them it becomes a picture. PDF/A-2b allows them.'],
    hi: ['आर-पार दिखने वाले हिस्से', 'जिस पेज में सच में हैं वह तस्वीर बनेगा। PDF/A-2b में इनकी अनुमति है।'],
  },
  jpx: {
    en: ['JPEG 2000 pictures', 'These pages become ordinary pictures. PDF/A-2b allows them.'],
    hi: ['JPEG 2000 तस्वीरें', 'ये पेज सामान्य तस्वीर बनेंगे। PDF/A-2b में इनकी अनुमति है।'],
  },
  streams: {
    en: ['Data packed in a way that is not allowed', 'It is packed again.'],
    hi: ['डेटा ऐसे तरीक़े से दबाया गया है जिसकी अनुमति नहीं', 'इसे फिर से दबाया जाएगा।'],
  },
  id: { en: ['No file number', 'One is added.'], hi: ['फ़ाइल नंबर नहीं है', 'जोड़ दिया जाएगा।'] },
}

export default function PdfaTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const words = (kind: IssueKind) => WORDS[kind][language === 'hi' ? 'hi' : 'en']
  const [level, setLevel] = useQueryMode<Level>(LEVELS, '2b')
  const job = usePdfJob<Record<Level, PdfaCheck>, PdfaNote>(async ({ bytes }) => {
    const { checkPdfa } = await import('../../lib/pdfa')
    return { '2b': await checkPdfa(bytes, '2b'), '1b': await checkPdfa(bytes, '1b') }
  })
  useWarmEngine(warmPdfEngines)
  useHandoff((payload) => {
    if (payload.files?.length) void job.take(payload.files)
  })

  const convert = () =>
    job.run(async ({ bytes }, { signal, progress }) => {
      const [{ convertToPdfa }, { readFile }] = await Promise.all([
        import('../../lib/pdfa'),
        import('../../lib/pdfjsRuntime'),
      ])
      return convertToPdfa(bytes, {
        level,
        loadFont: (file) => readFile('standardFontDataUrl', file),
        open: openPdf,
        close: destroyPdfJs,
        signal,
        progress,
      })
    }, `pdfa-${level}`)

  const pagesOf = ({ pages }: Issue) => {
    if (!pages.length) return ''
    const list = `${pages.slice(0, 12).join(', ')}${pages.length > 12 ? '…' : ''}`
    return L(`${pages.length === 1 ? 'Page' : 'Pages'} ${list}.`, `पेज ${list}।`)
  }

  const report = ({ after, fonts, drawn, flat }: PdfaNote) => (
    <>
      <p>
        {after.issues.length
          ? L(
              `The new file was checked again. Still open: ${after.issues.map(({ kind }) => words(kind)[0]).join(', ')}.`,
              `नई फ़ाइल फिर जाँची गई। अब भी बाक़ी: ${after.issues.map(({ kind }) => words(kind)[0]).join(', ')}।`,
            )
          : L(
              `The new file is marked PDF/A-${level}. It was checked again and nothing on our list was found.`,
              `नई फ़ाइल पर PDF/A-${level} लिखा है। फिर जाँचने पर हमारी सूची की कोई कमी नहीं मिली।`,
            )}
      </p>
      <ul>
        {fonts ? <li>{L(`Fonts put into the file: ${fonts}`, `फ़ाइल में डाले गए फ़ॉन्ट: ${fonts}`)}</li> : null}
        {drawn.length ? (
          <li>
            {L(
              `Saved as pictures, with words that can be searched: ${drawn.length === 1 ? 'page' : 'pages'} ${drawn.slice(0, 20).join(', ')}${drawn.length > 20 ? '…' : ''}`,
              `तस्वीर बने पेज, जिनके शब्द खोजे जा सकते हैं: ${drawn.slice(0, 20).join(', ')}${drawn.length > 20 ? '…' : ''}`,
            )}
          </li>
        ) : null}
        {flat.fields + flat.marks ? (
          <li>
            {L(
              `Form fields and comments made part of the page: ${flat.fields + flat.marks}`,
              `पेज का हिस्सा बने फ़ॉर्म के ख़ाने और टिप्पणियाँ: ${flat.fields + flat.marks}`,
            )}
          </li>
        ) : null}
        {flat.unlisted ? (
          <li>
            {L(
              `The words inside ${flat.unlisted === 1 ? 'one comment are' : `${flat.unlisted} comments are`} not in the new file. Flatten PDF can list them on a page first.`,
              `${flat.unlisted} टिप्पणियों के अंदर के शब्द नई फ़ाइल में नहीं हैं। “PDF फ़्लैट करें” टूल उन्हें पहले एक पेज पर लिख सकता है।`,
            )}
          </li>
        ) : null}
        {flat.signatures ? (
          <li>
            {L(
              'The digital signature is no longer valid. Convert first and sign after.',
              'डिजिटल हस्ताक्षर अब मान्य नहीं है। पहले बदलें, फिर हस्ताक्षर करें।',
            )}
          </li>
        ) : null}
      </ul>
    </>
  )

  return (
    <ToolLayout
      title={L('PDF to PDF/A', 'PDF से PDF/A')}
      lede={L(
        'Check whether a PDF is ready for an archive, court or university, and turn it into PDF/A.',
        'देखें कि PDF अभिलेख, अदालत या यूनिवर्सिटी के लिए तैयार है या नहीं, और उसे PDF/A में बदलें।',
      )}
    >
      <div className="split">
        <section className="panel stack">
          <PdfJobFiles
            job={job}
            label={L('Drop the PDFs to check.', 'जाँचने वाली PDF डालें।')}
            about={(info) =>
              L(info[level].pages === 1 ? '1 page' : `${info[level].pages} pages`, `${info[level].pages} पेज`)
            }
          />
          <PdfJobResult job={job} from="pdfa" report={({ note }) => report(note)} />
          {job.output || job.running
            ? null
            : job.items.map((item) => {
                const { claims, issues } = item.info[level]
                return (
                  <div key={item.id} className="pda-check">
                    <h2>{job.items.length > 1 ? item.file.name : L('What we found', 'क्या मिला')}</h2>
                    <p>
                      {issues.length
                        ? claims
                          ? L(
                              `The file says it is PDF/A-${claims.toLowerCase()}. For PDF/A-${level} this is missing or wrong:`,
                              `फ़ाइल कहती है कि वह PDF/A-${claims.toLowerCase()} है। PDF/A-${level} के लिए यह कमी है:`,
                            )
                          : L(`This is not PDF/A-${level} yet:`, `यह अभी PDF/A-${level} नहीं है:`)
                        : L(
                            `The file says it is PDF/A-${claims?.toLowerCase()} and we found nothing against it.`,
                            `फ़ाइल कहती है कि वह PDF/A-${claims?.toLowerCase()} है और हमें इसमें कोई कमी नहीं मिली।`,
                          )}
                    </p>
                    <ul>
                      {issues.map((issue) => {
                        const [what, cure] = words(issue.kind)
                        const samples = issue.samples.length
                          ? `: ${issue.samples.join(', ')}${issue.samples.length > 5 ? '…' : ''}`
                          : ''
                        return (
                          <li key={issue.kind}>
                            <strong>
                              {what}
                              {samples}
                            </strong>
                            <span className="hint">
                              {pagesOf(issue)} {cure}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )
              })}
        </section>
        <aside className="panel stack">
          <Segmented
            label={L('Kind of PDF/A', 'PDF/A का प्रकार')}
            value={level}
            onChange={(value) => {
              job.reset()
              setLevel(value)
            }}
            options={[
              { value: '2b', label: 'PDF/A-2b' },
              { value: '1b', label: 'PDF/A-1b' },
            ]}
          />
          <p className="hint">
            {level === '2b'
              ? L(
                  'Right for most places, and it changes the least.',
                  'ज़्यादातर जगह यही चलता है, और बदलाव सबसे कम होते हैं।',
                )
              : L(
                  'The oldest kind. Choose it only when you are asked for PDF/A-1.',
                  'सबसे पुराना प्रकार। तभी चुनें जब आपसे PDF/A-1 माँगा जाए।',
                )}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!job.items.length || Boolean(job.running)}
            onClick={() => void convert()}
          >
            {L('Convert and download', 'बदलें और डाउनलोड करें')}
          </button>
          {job.items.length ? null : <p className="hint">{L('Add a PDF first.', 'पहले PDF डालें।')}</p>}
          <p className="hint">
            {L(
              'This checks the common reasons a file is refused, not every rule of the standard. If you need proof, run the new file through a validator such as veraPDF.',
              'यहाँ वे आम कारण जाँचे जाते हैं जिनसे फ़ाइल लौटाई जाती है, मानक का हर नियम नहीं। प्रमाण चाहिए तो नई फ़ाइल veraPDF जैसे जाँच प्रोग्राम में डालें।',
            )}
          </p>
        </aside>
      </div>
    </ToolLayout>
  )
}
