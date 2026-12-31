import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Dialog } from '../../components/Dialog'
import { ErrorText } from '../../components/ErrorText'
import { SendTo } from '../../components/SendTo'
import { previewKind, readText, TEXT_SHOWN } from '../../lib/archiveNames'
import { triggerDownload } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'

export type Previewed = { file: File; path: string }

type Shown =
  | { kind: 'text'; text: string; cut: boolean }
  | { kind: 'image' | 'audio' | 'video'; url: string }
  | { kind: 'pdf'; url: string; pages: number }

async function firstPage(file: File): Promise<{ url: string; pages: number }> {
  const [{ destroyPdfJs, openPdf }, { renderPageThumb }] = await Promise.all([
    import('../../lib/pdfJs'),
    import('../../lib/pdfRaster'),
  ])
  const doc = await openPdf(new Uint8Array(await file.arrayBuffer()))
  try {
    return { url: await renderPageThumb(doc, 1, 900), pages: doc.numPages }
  } finally {
    void destroyPdfJs(doc)
  }
}

/** One file out of an archive, shown before it is saved. */
export function Preview({ file, path, onClose }: Previewed & { onClose: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [shown, setShown] = useState<Shown | null>(null)
  const [failed, setFailed] = useState(false)
  const [files] = useState([file])

  useEffect(() => {
    let live = true
    let url = ''
    const show = async () => {
      const kind = previewKind(path)
      if (kind === 'text') {
        const text = readText(new Uint8Array(await file.slice(0, TEXT_SHOWN).arrayBuffer()))
        if (text === null) throw new Error('Not text')
        return live && setShown({ kind, text, cut: file.size > TEXT_SHOWN })
      }
      if (!kind) throw new Error('No preview')
      const page = kind === 'pdf' ? await firstPage(file) : null
      url = page?.url ?? URL.createObjectURL(file)
      if (!live) return URL.revokeObjectURL(url)
      setShown(kind === 'pdf' ? { kind, url, pages: page!.pages } : { kind, url })
    }
    show().catch(() => live && setFailed(true))
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, path])

  const fail = () => setFailed(true)
  return (
    <Dialog title={file.name} onClose={onClose} className="arc-preview">
      <p className="hint">
        {formatBytes(file.size)}
        {shown?.kind === 'pdf'
          ? ` · ${L(shown.pages === 1 ? '1 page' : `first of ${shown.pages} pages`, shown.pages === 1 ? '1 पेज' : `${shown.pages} में से पहला पेज`)}`
          : null}
      </p>
      {failed ? (
        <ErrorText report={false}>
          {L(
            'This file cannot be shown here. You can still save it.',
            'यह फ़ाइल यहाँ नहीं दिख सकती। आप इसे फिर भी सेव कर सकते हैं।',
          )}
        </ErrorText>
      ) : !shown ? (
        <p role="status">{L('Opening…', 'खुल रही है…')}</p>
      ) : shown.kind === 'text' ? (
        <>
          <pre className="arc-text" tabIndex={0} aria-label={L('Text of the file', 'फ़ाइल का टेक्स्ट')}>
            {shown.text || L('(empty)', '(खाली)')}
          </pre>
          {shown.cut ? <p className="hint">{L('Only the beginning is shown.', 'सिर्फ़ शुरुआत दिखाई गई है।')}</p> : null}
        </>
      ) : shown.kind === 'audio' ? (
        <audio src={shown.url} controls onError={fail} />
      ) : shown.kind === 'video' ? (
        <video src={shown.url} controls playsInline onError={fail} />
      ) : (
        <img src={shown.url} alt={L(`Preview of ${file.name}`, `${file.name} की झलक`)} onError={fail} />
      )}
      <div className="dialog-actions">
        <button type="button" className="btn btn-primary" onClick={() => triggerDownload(file, file.name)}>
          <Download size={16} aria-hidden="true" />
          {L('Save this file', 'यह फ़ाइल सेव करें')}
        </button>
      </div>
      <SendTo from="archive" files={files} />
    </Dialog>
  )
}
