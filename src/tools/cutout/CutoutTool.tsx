import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Scissors } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { CopyImageButton } from '../../components/CopyImageButton'
import { triggerDownload } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { usePreviewUrl } from '../../lib/image/usePreviewUrl'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useI18n } from '../../lib/i18n'
import { CutoutError, renderCutout, segmentPhoto, type Segmented as Cut, type Subject } from '../../lib/cutout'
import type { CutoutStep } from '../../lib/cutout'
import { keptShare } from '../../lib/cutoutMask'
import { grantEngineConsent, hasEngineConsent, type EngineId } from '../../lib/cdnConsent'
import { useUnsavedWork } from '../../lib/unsaved'
import './cutout.css'

/** Each model has its own yes: they come from different places and are different sizes. */
const CONSENT: Record<Subject, EngineId> = { object: 'cutout-object', person: 'cutout-person' }

/** Below this share of the photo, what is left is specks rather than a subject. */
const TOO_LITTLE = 0.004

export default function CutoutTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [file, setFile] = useState<File | null>(null)
  const source = usePreviewUrl(file)
  const [subject, setSubject] = useState<Subject>('object')
  const [cut, setCut] = useState<Cut | null>(null)
  const [result, setResult] = useState<File | null>(null)
  useUnsavedWork(cut)
  const [resultUrl, setResultUrl] = useState<string | null>(null)
  const [edge, setEdge] = useState(0.5)
  const [invert, setInvert] = useState(false)
  const [step, setStep] = useState<CutoutStep | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [allowed, setAllowed] = useState<Record<Subject, boolean>>(() => ({
    object: hasEngineConsent(CONSENT.object),
    person: hasEngineConsent(CONSENT.person),
  }))
  const runId = useRef(0)

  /** Drops the last cutout, and any run still going, so it can never be saved as the new photo's. */
  const reset = () => {
    runId.current += 1
    setStep(null)
    setCut(null)
    setResult(null)
    setError(null)
  }

  const take = (files: File[]) => {
    const photo = files.find((item) => item.type.startsWith('image/') || /\.(heic|heif)$/i.test(item.name))
    if (!photo) {
      setError(
        L('That is not a photo. Choose a JPG, PNG, WebP or HEIC.', 'यह फ़ोटो नहीं है। JPG, PNG, WebP या HEIC चुनें।'),
      )
      return
    }
    reset()
    setFile(photo)
  }

  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })
  usePasteFiles(take)

  useEffect(() => {
    if (!result) {
      setResultUrl(null)
      return
    }
    const url = URL.createObjectURL(result)
    setResultUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [result])

  const explain = (err: unknown): string => {
    const code = err instanceof CutoutError ? err.code : null
    if (code === 'download')
      return L(
        'Could not download the model. Check your connection and try again.',
        'मॉडल डाउनलोड नहीं हो सका। इंटरनेट देखकर दोबारा कोशिश करें।',
      )
    if (code === 'engine')
      return L(
        'The cutout engine could not start. Reload the page and try again.',
        'कटआउट इंजन शुरू नहीं हो सका। पेज दोबारा खोलकर कोशिश करें।',
      )
    if (code === 'nothing')
      return L(
        'Nothing in this photo stands out from the background. Try a closer photo, or one with a plainer background.',
        'इस फ़ोटो में पृष्ठभूमि से अलग कुछ नहीं दिखा। पास से ली गई या सादी पृष्ठभूमि वाली फ़ोटो आज़माएँ।',
      )
    return err instanceof Error && language !== 'hi'
      ? err.message
      : L('Could not read that photo.', 'यह फ़ोटो खुल नहीं पाई।')
  }

  const run = async () => {
    if (!file) return
    if (!allowed[subject]) {
      grantEngineConsent(CONSENT[subject])
      setAllowed((current) => ({ ...current, [subject]: true }))
    }
    reset()
    const token = runId.current
    setStep({ step: 'finding' })
    try {
      const next = await segmentPhoto(file, subject, (at) => {
        if (runId.current === token) setStep(at)
      })
      if (runId.current === token) setCut(next)
    } catch (err) {
      if (runId.current === token) setError(explain(err))
    } finally {
      if (runId.current === token) setStep(null)
    }
  }

  // The mask is kept, so moving the edge redraws the cutout without running the model again.
  useEffect(() => {
    if (!cut || !file) return
    let current = true
    setResult(null)
    const timer = setTimeout(() => {
      renderCutout(cut, edge, invert)
        .then((blob) => {
          const name = `${file.name.replace(/\.[^.]+$/, '') || 'photo'}-cutout.png`
          if (current) setResult(new File([blob], name, { type: 'image/png' }))
        })
        .catch((err: unknown) => {
          if (current) setError(explain(err))
        })
    }, 120)
    return () => {
      current = false
      clearTimeout(timer)
    }
    // explain only words an error in the current language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cut, file, edge, invert])

  const toSend = useMemo(() => (result ? [result] : cut || !file ? [] : [file]), [result, cut, file])
  const busy = step !== null
  const empty = cut !== null && keptShare(cut.mask, edge, invert) < TOO_LITTLE
  const status = !step
    ? null
    : step.step === 'model'
      ? L(`Downloading the model: ${step.percent}%`, `मॉडल डाउनलोड हो रहा है: ${step.percent}%`)
      : step.step === 'engine'
        ? L(
            'Starting the engine. The first time can take a minute.',
            'इंजन शुरू हो रहा है। पहली बार एक मिनट लग सकता है।',
          )
        : L('Finding the subject…', 'मुख्य चीज़ ढूँढी जा रही है…')

  return (
    <ToolLayout
      title="Remove background"
      lede="Remove the background from a photo of a product, a plate, a pet or a person."
    >
      <div className="split">
        <section className="panel">
          <DropZone
            camera
            sample="portrait"
            accept="image/*,.heic,.heif"
            compact={Boolean(file)}
            label={file ? L('Use another photo', 'दूसरी फ़ोटो चुनें') : L('Drop a photo here.', 'फ़ोटो यहाँ डालें।')}
            hint={file ? undefined : L('Paste works too.', 'पेस्ट भी कर सकते हैं।')}
            buttonLabel={L('Choose file', 'फ़ाइल चुनें')}
            onFiles={take}
          />
          {source.url ? (
            <div className="preview-frame cutout-preview">
              <img src={source.url} alt={L('Your photo', 'आपकी फ़ोटो')} />
            </div>
          ) : null}
          {file && source.failed ? <p className="hint">{file.name}</p> : null}
        </section>
        <aside className="panel cutout-panel">
          <Segmented
            label={L('What is in the photo?', 'फ़ोटो में क्या है?')}
            value={subject}
            options={[
              { value: 'object', label: L('Object or product', 'चीज़ या प्रोडक्ट') },
              { value: 'person', label: L('Person', 'व्यक्ति') },
            ]}
            onChange={(next) => {
              setSubject(next)
              reset()
            }}
            block
          />
          <p className="hint">
            {subject === 'object'
              ? L(
                  'Finds whatever stands out: a mug, shoes, food, a pet, a person. Works best when the background is not too busy.',
                  'जो भी अलग दिखे उसे ढूँढता है: कप, जूते, खाना, पालतू या इंसान। पृष्ठभूमि बहुत भरी न हो तो सबसे अच्छा काम करता है।',
                )
              : L(
                  'Only knows people. Good for selfies and portraits where other things also stand out.',
                  'सिर्फ़ इंसानों को पहचानता है। सेल्फ़ी और पोर्ट्रेट के लिए अच्छा है, जब फ़ोटो में और चीज़ें भी हों।',
                )}
          </p>
          {!allowed[subject] ? (
            <p className="banner cutout-notice">
              {subject === 'object'
                ? L(
                    'The first run downloads the model (4.6 MB, from huggingface.co) and the engine that runs it (15 MB, from this site). Both are kept for next time. Your photo is not sent.',
                    'पहली बार मॉडल (4.6 MB, huggingface.co से) और उसे चलाने वाला इंजन (15 MB, इसी साइट से) डाउनलोड होगा। दोनों अगली बार के लिए रखे जाते हैं। आपकी फ़ोटो कहीं नहीं भेजी जाती।',
                  )
                : L(
                    'The first run downloads the model (0.3 MB, from storage.googleapis.com) and the engine that runs it (12 MB, from this site). Both are kept for next time. Your photo is not sent.',
                    'पहली बार मॉडल (0.3 MB, storage.googleapis.com से) और उसे चलाने वाला इंजन (12 MB, इसी साइट से) डाउनलोड होगा। दोनों अगली बार के लिए रखे जाते हैं। आपकी फ़ोटो कहीं नहीं भेजी जाती।',
                  )}
            </p>
          ) : null}
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={!file || busy}
            onClick={() => void run()}
          >
            <Scissors size={15} aria-hidden="true" />
            {busy
              ? L('Working…', 'काम चल रहा है…')
              : allowed[subject]
                ? L('Remove background', 'पृष्ठभूमि हटाएँ')
                : L('Allow download and remove background', 'डाउनलोड की अनुमति दें और पृष्ठभूमि हटाएँ')}
          </button>
          <p className="hint cutout-status" role="status">
            {status ??
              (!file
                ? L('Choose a photo first.', 'पहले फ़ोटो चुनें।')
                : result && !empty
                  ? L('Done. Check the edges below.', 'हो गया। नीचे किनारे देख लें।')
                  : '')}
          </p>
          {error ? <ErrorText>{error}</ErrorText> : null}
          {cut ? (
            <>
              {empty ? (
                <ErrorText>
                  {subject === 'person'
                    ? L(
                        'No person was found. Choose "Object or product" above and try again.',
                        'कोई व्यक्ति नहीं मिला। ऊपर "चीज़ या प्रोडक्ट" चुनकर दोबारा कोशिश करें।',
                      )
                    : L(
                        'Almost nothing is left. Move the edge lower, or tick the box below.',
                        'लगभग कुछ नहीं बचा। किनारे का मान घटाएँ या नीचे का बॉक्स चुनें।',
                      )}
                </ErrorText>
              ) : null}
              <div className="preview-frame checker cutout-preview" aria-busy={!resultUrl}>
                {resultUrl ? (
                  <img src={resultUrl} alt={L('Photo without its background', 'बिना पृष्ठभूमि वाली फ़ोटो')} />
                ) : (
                  <p className="hint">{L('Drawing the cutout…', 'कटआउट बन रहा है…')}</p>
                )}
              </div>
              <label className="field cutout-edge">
                <span>
                  {L('Edge', 'किनारा')} · {edge.toFixed(2)}
                </span>
                <input
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.05}
                  value={edge}
                  onChange={(event) => setEdge(Number(event.target.value))}
                />
                <span className="hint">
                  {L(
                    'Lower keeps more of the photo, higher trims closer.',
                    'कम करने पर ज़्यादा हिस्सा बचता है, बढ़ाने पर कसकर कटता है।',
                  )}
                </span>
              </label>
              <label className="row img-check cutout-invert">
                <input type="checkbox" checked={invert} onChange={(event) => setInvert(event.target.checked)} />
                {L('Keep the background and remove the subject', 'पृष्ठभूमि रखें और मुख्य चीज़ हटाएँ')}
              </label>
              <button
                type="button"
                className="btn btn-block"
                disabled={!result}
                onClick={() => result && triggerDownload(result, result.name)}
              >
                <Download size={15} aria-hidden="true" />
                {L('Download PNG', 'PNG डाउनलोड करें')}
              </button>
              <CopyImageButton className="btn btn-block" image={result} />
            </>
          ) : null}
          <SendTo from="cutout" files={toSend} />
        </aside>
      </div>
      <p className="hint">
        {L('A plain white background or a green screen? ', 'सादी सफ़ेद पृष्ठभूमि या ग्रीन स्क्रीन है? ')}
        <Link to="/remove-color">{L('Remove white or green background', 'सफ़ेद या हरी पृष्ठभूमि हटाएँ')}</Link>
        {L(' is quicker for those and downloads nothing.', ' इनके लिए जल्दी काम करता है और कुछ डाउनलोड नहीं करता।')}
      </p>
    </ToolLayout>
  )
}
