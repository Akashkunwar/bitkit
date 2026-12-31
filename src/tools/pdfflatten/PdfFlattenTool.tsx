import { useState } from 'react'
import { PdfJobFiles, PdfJobResult } from '../../components/PdfJob'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { loadPdfLib } from '../../lib/pdfLib'
import type { Flattenable, FlattenReport } from '../../lib/pdfFlatten'
import { useHandoff } from '../../lib/useHandoff'
import { usePdfJob } from '../../lib/usePdfJob'
import { useWarmEngine } from '../../lib/useWarmEngine'

const load = () => import('../../lib/pdfFlatten')
const total = (list: Flattenable[], key: Exclude<keyof Flattenable, 'xfa'>) =>
  list.reduce((sum, item) => sum + item[key], 0)

export default function PdfFlattenTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [fields, setFields] = useState(true)
  const [marks, setMarks] = useState(true)
  const [comments, setComments] = useState(true)
  const [links, setLinks] = useState(true)
  const job = usePdfJob<Flattenable, FlattenReport>(async ({ bytes }) => (await load()).findFlattenable(bytes))
  useWarmEngine(loadPdfLib)
  useHandoff((payload) => {
    if (payload.files?.length) void job.take(payload.files)
  })

  const infos = job.items.map((item) => item.info)
  const found = {
    fields: total(infos, 'fields'),
    marks: total(infos, 'marks'),
    comments: total(infos, 'comments'),
    links: total(infos, 'links'),
    signatures: total(infos, 'signatures'),
  }
  const nothing = !((fields && found.fields) || (marks && found.marks) || (!links && found.links))

  const flatten = () =>
    job.run(async ({ bytes }) => {
      const { flattenPdf } = await load()
      return flattenPdf(bytes, {
        fields,
        marks,
        links,
        comments: comments
          ? { title: L('Comments', 'टिप्पणियाँ'), page: (n) => L(`Page ${n}`, `पेज ${n}`) }
          : undefined,
      })
    }, 'flat')

  const report = (note: FlattenReport) => {
    const lines = [
      note.fields
        ? L(`Form fields made part of the page: ${note.fields}`, `पेज का हिस्सा बने फ़ॉर्म के खाने: ${note.fields}`)
        : '',
      note.marks
        ? L(
            `Comments, drawings and stamps made part of the page: ${note.marks}`,
            `पेज का हिस्सा बनी टिप्पणियाँ, चित्र और मोहरें: ${note.marks}`,
          )
        : '',
      note.comments
        ? L(
            `The words of ${note.comments === 1 ? 'one comment are' : `${note.comments} comments are`} listed at the end.`,
            `${note.comments} टिप्पणियों का लिखा आख़िर के पेज पर है।`,
          )
        : '',
      note.unlisted
        ? L(
            `The words inside ${note.unlisted === 1 ? 'one comment are' : `${note.unlisted} comments are`} not in the new file.`,
            `${note.unlisted} टिप्पणियों के अंदर के शब्द नई फ़ाइल में नहीं हैं।`,
          )
        : '',
      note.links ? L(`Links taken out: ${note.links}`, `हटाए गए लिंक: ${note.links}`) : '',
    ].filter(Boolean)
    return (
      <>
        {lines.length ? (
          <ul>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="hint">{L('There was nothing to flatten in it.', 'इसमें फ़्लैट करने लायक कुछ नहीं था।')}</p>
        )}
        {note.unfinishedRedactions ? (
          <p className="banner warn">
            {L(
              'This file has areas marked to be blacked out, but nobody finished it: the words under them can still be read and copied. Use the PDF editor to remove them.',
              'इस फ़ाइल में कुछ हिस्से काले करने के लिए चुने गए थे, पर काम पूरा नहीं हुआ: उनके नीचे के शब्द अब भी पढ़े और कॉपी किए जा सकते हैं। उन्हें हटाने के लिए PDF एडिटर इस्तेमाल करें।',
            )}
          </p>
        ) : null}
        {note.xfa ? (
          <p className="banner warn">
            {L(
              'Part of this form is made for Adobe Reader only and may look different there. Compare the two files before you send it.',
              'इस फ़ॉर्म का एक हिस्सा सिर्फ़ Adobe Reader के लिए बना है और वहाँ अलग दिख सकता है। भेजने से पहले दोनों फ़ाइलें मिला लें।',
            )}
          </p>
        ) : null}
      </>
    )
  }

  const option = (checked: boolean, set: (on: boolean) => void, label: string, count?: number) => (
    <label className="row">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          job.reset()
          set(event.target.checked)
        }}
      />
      <span>
        {label}
        {infos.length && count !== undefined ? <span className="hint"> ({count})</span> : null}
      </span>
    </label>
  )

  return (
    <ToolLayout
      title={L('Flatten PDF', 'PDF फ़्लैट करें')}
      lede={L(
        'Make form answers, comments, drawings and signatures part of the page, so they print everywhere and cannot be changed with a click.',
        'फ़ॉर्म के जवाब, टिप्पणियाँ, चित्र और हस्ताक्षर पेज का हिस्सा बनाएँ, ताकि वे हर जगह छपें और एक क्लिक से बदले न जा सकें।',
      )}
    >
      <div className="split">
        <section className="panel stack">
          <PdfJobFiles
            job={job}
            label={L('Drop the PDFs to flatten.', 'फ़्लैट करने वाली PDF डालें।')}
            about={(info) => L(info.pages === 1 ? '1 page' : `${info.pages} pages`, `${info.pages} पेज`)}
          />
          <PdfJobResult job={job} from="pdfflatten" report={({ note }) => report(note)} />
        </section>
        <aside className="panel stack">
          <h2>{L('What to flatten', 'क्या फ़्लैट करना है')}</h2>
          {option(fields, setFields, L('Form fields and signatures', 'फ़ॉर्म के खाने और हस्ताक्षर'), found.fields)}
          {option(marks, setMarks, L('Comments, highlights and drawings', 'टिप्पणियाँ, हाइलाइट और चित्र'), found.marks)}
          {marks
            ? option(
                comments,
                setComments,
                L('List what the comments say on a page at the end', 'टिप्पणियों में लिखा आख़िर में एक पेज पर दें'),
                found.comments,
              )
            : null}
          {option(links, setLinks, L('Keep links working', 'लिंक चालू रखें'), found.links)}
          {fields && found.signatures ? (
            <p className="banner warn">
              {L(
                'This has a certified digital signature. After flattening only its picture is left, and nobody can check it any more. Keep the signed file as well.',
                'इसमें प्रमाणित डिजिटल हस्ताक्षर है। फ़्लैट करने के बाद सिर्फ़ उसकी तस्वीर बचती है और कोई उसे जाँच नहीं सकता। हस्ताक्षर वाली फ़ाइल भी सँभालकर रखें।',
              )}
            </p>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!infos.length || nothing || Boolean(job.running)}
            onClick={() => void flatten()}
          >
            {L('Flatten and download', 'फ़्लैट करें और डाउनलोड करें')}
          </button>
          <p className="hint">
            {!infos.length
              ? L('Add a PDF first.', 'पहले PDF डालें।')
              : nothing
                ? L('With these choices there is nothing to flatten.', 'इन विकल्पों में फ़्लैट करने लायक कुछ नहीं है।')
                : L(
                    'The text stays text. This is not a lock: someone with a PDF editor can still change the page itself.',
                    'टेक्स्ट टेक्स्ट ही रहता है। यह ताला नहीं है: PDF एडिटर वाला व्यक्ति पेज को फिर भी बदल सकता है।',
                  )}
          </p>
        </aside>
      </div>
    </ToolLayout>
  )
}
