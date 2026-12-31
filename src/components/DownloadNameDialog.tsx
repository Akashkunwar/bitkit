import { useEffect, useMemo, useRef, useState } from 'react'
import { Share2 } from 'lucide-react'
import { bindDownloadNamePrompt, resolveDownloadName, type DownloadNameRequest } from '../lib/downloadName'
import { useI18n } from '../lib/i18n'
import { canShare, shareOut } from '../lib/share'
import { useTouch } from '../lib/useMedia'
import { ErrorText } from './ErrorText'
import { useViewportFit } from './useViewportFit'

export function DownloadNameDialog() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const touch = useTouch()
  const [request, setRequest] = useState<DownloadNameRequest | null>(null)
  const [name, setName] = useState('')
  const [problem, setProblem] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLFormElement>(null)
  const restoreRef = useRef<Element | null>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  useViewportFit(backdropRef, !!request)

  useEffect(
    () =>
      bindDownloadNamePrompt((next) => {
        setRequest(next)
        setProblem(false)
        if (next) setName(next.suggested)
      }),
    [],
  )

  useEffect(() => {
    if (!request) return
    restoreRef.current = document.activeElement
    const frame = requestAnimationFrame(() => {
      const input = inputRef.current
      if (!input) return
      input.focus()
      const dot = request.suggested.lastIndexOf('.')
      input.setSelectionRange(0, dot > 0 ? dot : request.suggested.length)
    })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        request.resolve(null)
        return
      }
      if (event.key !== 'Tab') return
      const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, input, [href], [tabindex]:not([tabindex="-1"])',
      )
      if (!focusables?.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKey, true)
      ;(restoreRef.current as HTMLElement | null)?.focus?.()
    }
  }, [request])

  // On a phone the same file can go straight to another app.
  const file = useMemo(
    () =>
      touch && request?.blob
        ? new File([request.blob], resolveDownloadName(name, request.suggested), { type: request.blob.type })
        : null,
    [touch, request, name],
  )
  const shares = useMemo(() => !!file && canShare({ files: [file] }), [file])

  if (!request) return null

  const share = async () => {
    if (!file) return
    setProblem(false)
    const result = await shareOut({ files: [file] })
    if (result === 'shared') request.resolve(null)
    else setProblem(result !== 'cancelled')
  }

  return (
    <div ref={backdropRef} className="sheet-backdrop no-print" onClick={() => request.resolve(null)}>
      <form
        ref={dialogRef}
        className="sheet name-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="download-name-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          request.resolve(name)
        }}
      >
        <h2 id="download-name-title">{L('Name this file', 'फ़ाइल का नाम रखें')}</h2>
        <label className="field">
          <span>{L('File name', 'फ़ाइल का नाम')}</span>
          <input
            ref={inputRef}
            className="text-input"
            value={name}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <p className="hint">
          {L(
            'The download uses this name. The file type stays the same.',
            'डाउनलोड इसी नाम से होगा। फ़ाइल का प्रकार वही रहेगा।',
          )}
        </p>
        <ErrorText>
          {problem ? L('Could not share it. Download it instead.', 'शेयर नहीं हो सका। इसे डाउनलोड करें।') : null}
        </ErrorText>
        <div className="row">
          <button type="submit" className="btn btn-primary">
            {L('Download', 'डाउनलोड करें')}
          </button>
          {shares ? (
            <button type="button" className="btn" onClick={() => void share()}>
              <Share2 size={16} aria-hidden="true" />
              {L('Share', 'शेयर करें')}
            </button>
          ) : null}
          <button type="button" className="btn" onClick={() => request.resolve(null)}>
            {L('Cancel', 'रद्द करें')}
          </button>
        </div>
      </form>
    </div>
  )
}
