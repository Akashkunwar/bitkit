import { PdfJobFiles, PdfJobResult } from '../../components/PdfJob'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { destroyPdfJs, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import type { Damage, NotPdf, RepairNote } from '../../lib/pdfRepair'
import { useHandoff } from '../../lib/useHandoff'
import { PdfJobError, usePdfJob } from '../../lib/usePdfJob'
import { useWarmEngine } from '../../lib/useWarmEngine'

const DAMAGE: Record<Damage, [en: string, hi: string]> = {
  start: ['The start of the file was wrong.', 'फ़ाइल की शुरुआत ग़लत थी।'],
  end: ['The end of the file was missing.', 'फ़ाइल का आख़िरी हिस्सा ग़ायब था।'],
  index: [
    'The index that says where everything is was missing or wrong.',
    'कौन-सी चीज़ कहाँ है बताने वाली सूची ग़ायब या ग़लत थी।',
  ],
  pages: ['The list of pages was broken.', 'पेजों की सूची टूटी हुई थी।'],
  parts: ['Some parts could not be read and were left out.', 'कुछ हिस्से पढ़े नहीं जा सके और छोड़ दिए गए।'],
  content: [
    'Some contents were damaged. Words or lines may be missing on a page.',
    'कुछ सामग्री ख़राब थी। किसी पेज पर शब्द या पंक्तियाँ कम हो सकती हैं।',
  ],
}

const REASON: Record<NotPdf, [en: string, hi: string]> = {
  nothing: [
    'is empty. There is nothing in it to save. Download or copy it once more.',
    'ख़ाली है। इसमें बचाने लायक कुछ नहीं है। इसे दोबारा डाउनलोड या कॉपी करें।',
  ],
  web: [
    'is a web page with the name of a PDF. The download probably needed a sign-in. Open the link again and save the PDF from there.',
    'असल में एक वेब पेज है जिसका नाम PDF का है। शायद डाउनलोड के लिए साइन इन करना था। लिंक फिर खोलें और वहीं से PDF सेव करें।',
  ],
  zip: [
    'is a ZIP or an Office file with the name of a PDF. Change the end of its name to .zip, .docx or .xlsx and open it again.',
    'असल में ZIP या Office फ़ाइल है जिसका नाम PDF का है। नाम के आख़िर में .zip, .docx या .xlsx लिखकर फिर खोलें।',
  ],
  picture: [
    'is a picture with the name of a PDF. Change the end of its name to .jpg or .png and it will open.',
    'असल में एक तस्वीर है जिसका नाम PDF का है। नाम के आख़िर में .jpg या .png लिखें, वह खुल जाएगी।',
  ],
  locked: [
    'has a password, and it is too damaged to be unlocked. Try to get another copy of it.',
    'पर पासवर्ड है और फ़ाइल इतनी ख़राब है कि खुल नहीं सकती। इसकी दूसरी कॉपी लेने की कोशिश करें।',
  ],
  lost: [
    'is too damaged. No page could be found in it. Try to get another copy, for example from the mail or the phone it came from.',
    'बहुत ज़्यादा ख़राब है। इसमें कोई पेज नहीं मिला। दूसरी कॉपी लेने की कोशिश करें, जैसे उस मेल या फ़ोन से जहाँ से यह आई थी।',
  ],
}

export default function PdfRepairTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const pick = ([en, hi]: [string, string]) => L(en, hi)
  const job = usePdfJob<null, RepairNote>(async () => null)
  useWarmEngine(warmPdfEngines)
  useHandoff((payload) => {
    if (payload.files?.length) void job.take(payload.files)
  })

  const repair = () =>
    job.run(async ({ bytes, file }, { signal, progress }) => {
      const { RepairError, repairPdf } = await import('../../lib/pdfRepair')
      try {
        return await repairPdf(bytes, { open: openPdf, close: destroyPdfJs, signal, progress })
      } catch (err) {
        if (err instanceof RepairError) throw new PdfJobError(`“${file.name}” ${pick(REASON[err.kind])}`)
        throw err
      }
    }, 'repaired')

  const report = ({ way, pages, drawn, empty, expected, damage }: RepairNote) => {
    const good = pages - empty.length - drawn.length
    const list = (numbers: number[]) =>
      numbers.length > 20 ? `${numbers.slice(0, 20).join(', ')}…` : numbers.join(', ')
    return (
      <>
        <p>
          {way === 'drawn'
            ? L(
                `${pages === 1 ? 'The one page' : `All ${pages} pages`} could only be saved as pictures. Words that could still be read can be searched.`,
                `${pages} पेज सिर्फ़ तस्वीरों के रूप में बच सके। जो शब्द पढ़े जा सके वे खोजे जा सकते हैं।`,
              )
            : damage.length
              ? L(
                  `${good === 1 ? '1 page was' : `${good} pages were`} saved with sharp text.`,
                  `${good} पेज साफ़ टेक्स्ट के साथ बच गए।`,
                )
              : L(
                  `Nothing was wrong with this file. It was written anew all the same, with ${pages === 1 ? 'its page' : `all ${pages} pages`}.`,
                  `इस फ़ाइल में कोई ख़राबी नहीं थी। फिर भी इसे सभी ${pages} पेजों के साथ नए सिरे से लिखा गया।`,
                )}
        </p>
        {damage.length || expected || empty.length || way === 'mixed' ? (
          <ul>
            {expected ? (
              <li>
                {L(
                  `The file once had ${expected} pages. ${expected - pages} could not be found.`,
                  `फ़ाइल में पहले ${expected} पेज थे। ${expected - pages} नहीं मिले।`,
                )}
              </li>
            ) : null}
            {way === 'mixed' ? (
              <li>{L(`Saved as pictures: pages ${list(drawn)}.`, `तस्वीर बनाकर बचाए गए पेज: ${list(drawn)}।`)}</li>
            ) : null}
            {empty.length ? (
              <li>
                {L(
                  `Nothing is on ${empty.length === 1 ? 'page' : 'pages'} ${list(empty)}. What was there is lost, or it was empty before.`,
                  `पेज ${list(empty)} पर कुछ नहीं है। जो था वह खो गया, या पेज पहले से ख़ाली था।`,
                )}
              </li>
            ) : null}
            {damage.map((kind) => (
              <li key={kind}>{pick(DAMAGE[kind])}</li>
            ))}
          </ul>
        ) : null}
      </>
    )
  }

  return (
    <ToolLayout
      title={L('Repair PDF', 'PDF ठीक करें')}
      lede={L(
        'Save the pages of a PDF that will not open, shows an error or was cut off.',
        'जो PDF खुल नहीं रही, गड़बड़ दिखा रही है या अधूरी है, उसके पेज बचाएँ।',
      )}
    >
      <div className="split">
        <section className="panel stack">
          <PdfJobFiles
            job={job}
            sample={false}
            repairLink={false}
            label={L('Drop the damaged PDFs.', 'ख़राब PDF डालें।')}
          />
          <PdfJobResult job={job} from="pdfrepair" report={({ note }) => report(note)} />
        </section>
        <aside className="panel stack">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!job.items.length || Boolean(job.running)}
            onClick={() => void repair()}
          >
            {L('Repair and download', 'ठीक करें और डाउनलोड करें')}
          </button>
          {job.items.length ? null : <p className="hint">{L('Add a PDF first.', 'पहले PDF डालें।')}</p>}
          <p className="hint">
            {L(
              'Your file stays as it is. You get a new one with every page that can still be read, and a list of what was wrong. A digital signature stops being valid.',
              'आपकी फ़ाइल वैसी ही रहती है। नई फ़ाइल में वे सब पेज होंगे जो पढ़े जा सके, और साथ में ख़राबियों की सूची। डिजिटल हस्ताक्षर मान्य नहीं रहता।',
            )}
          </p>
          <p className="hint">
            {L(
              'What was cut off or overwritten cannot be brought back.',
              'जो हिस्सा कट गया या मिट गया, वह वापस नहीं आ सकता।',
            )}
          </p>
        </aside>
      </div>
    </ToolLayout>
  )
}
