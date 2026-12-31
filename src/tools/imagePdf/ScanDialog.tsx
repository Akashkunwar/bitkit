import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, Flashlight, ImagePlus } from 'lucide-react'
import { Dialog } from '../../components/Dialog'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { announce } from '../../lib/announce'
import { CaptureError, openCapture, type CaptureProblem } from '../../lib/capture'
import { useI18n } from '../../lib/i18n'
import { isConvex, type Quad } from '../../lib/paperEdges'
import type { Look } from '../../lib/paperFlat'
import { CornerEditor } from './CornerEditor'
import {
  WHOLE,
  findOnPhoto,
  flatPage,
  glance,
  openPhoto,
  pageFile,
  shrunk,
  takeStill,
  type ScanSource,
} from './scanPage'
import './scan.css'

type Props = {
  /** Without photos the camera opens. */
  photos?: File[]
  /** A page that was scanned before, to correct it. */
  again?: ScanSource
  onPage: (page: File, source: ScanSource) => void
  onClose: () => void
}

type Open = { file: File; canvas: HTMLCanvasElement; url: string; found: boolean }

const LOOKS: readonly Look[] = ['colour', 'grey', 'ink', 'photo']
let lastLook: Look = 'colour'

/** Photographs or opens paper, finds its edges, lays it flat and cleans it up, one page after the other. */
export default function ScanDialog({ photos, again, onPage, onClose }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const withCamera = !photos && !again
  const [queue, setQueue] = useState<File[]>(() => (again ? [again.photo] : (photos ?? [])))
  const [open, setOpen] = useState<Open | null>(null)
  const [quad, setQuad] = useState<Quad>(WHOLE)
  const [look, setLook] = useState<Look>(again?.look ?? lastLook)
  const [view, setView] = useState<'corners' | 'result'>('result')
  const [result, setResult] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [kept, setKept] = useState(0)

  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<MediaStreamTrack | null>(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [problem, setProblem] = useState<CaptureProblem | null>(null)
  const [seen, setSeen] = useState<Quad | null>(null)
  const [light, setLight] = useState<boolean | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const [current] = queue
  /** Photos taken here; the others were chosen and cannot be taken again. */
  const taken = useRef(new WeakSet<File>())
  const shape = isConvex(quad)

  useEffect(() => {
    if (!withCamera) return undefined
    const run = new AbortController()
    let stop: (() => void) | undefined
    void openCapture(
      {
        picture: 'camera',
        microphone: false,
        camera: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
      },
      run.signal,
    )
      .then(async (capture) => {
        stop = capture.stop
        const screen = video.current
        if (!screen) return capture.stop()
        const [picture] = capture.tracks
        track.current = picture
        picture.addEventListener('ended', () => {
          setCameraOn(false)
          setProblem('ended')
        })
        screen.srcObject = new MediaStream(capture.tracks)
        await screen.play().catch(() => undefined)
        setCameraOn(true)
        const can = picture.getCapabilities?.() as { torch?: boolean } | undefined
        if (can?.torch) setLight(false)
      })
      .catch((err: unknown) => {
        if (!run.signal.aborted) setProblem(err instanceof CaptureError ? err.problem : 'failed')
      })
    return () => {
      run.abort()
      stop?.()
      track.current = null
    }
  }, [withCamera])

  // Looks for the sheet while the camera is in use, a few times a second.
  const watching = cameraOn && !current
  useEffect(() => {
    if (!watching) return undefined
    const timer = setInterval(() => {
      const screen = video.current
      if (!screen?.videoWidth || document.hidden) return
      setSeen(glance(screen, screen.videoWidth, screen.videoHeight))
    }, 220)
    return () => {
      clearInterval(timer)
      setSeen(null)
    }
  }, [watching])

  // Opens the next photo and finds the sheet on it.
  useEffect(() => {
    if (!current) return undefined
    let live = true
    let url = ''
    setError(null)
    openPhoto(current)
      .then(async (canvas) => {
        // Shown from the canvas, because browsers cannot show every kind of photo they are handed.
        const small = shrunk(canvas, canvas.width, canvas.height, 1600)
        const blob = await new Promise<Blob | null>((resolve) => small.toBlob(resolve, 'image/jpeg', 0.88))
        if (!live || !blob) return
        const before = again?.photo === current ? again.quad : null
        const found = before ?? findOnPhoto(canvas)
        url = URL.createObjectURL(blob)
        setOpen({ file: current, canvas, url, found: found !== null })
        setQuad(found ?? WHOLE)
        setView(found ? 'result' : 'corners')
      })
      .catch(() => {
        if (live) setError(current.name)
      })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
      setOpen(null)
    }
  }, [current, again])

  // A quick look at the finished page.
  useEffect(() => {
    if (!open || !shape || view !== 'result') return undefined
    let live = true
    let url = ''
    void flatPage(open.canvas, quad, look, 900)
      .then((canvas) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png')))
      .then((blob) => {
        if (!live || !blob) return
        url = URL.createObjectURL(blob)
        setResult(url)
      })
      .catch(() => undefined)
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
      setResult(null)
    }
  }, [open, quad, look, view, shape])

  const next = useCallback(() => {
    setError(null)
    if (!withCamera && queue.length <= 1) onClose()
    else setQueue((list) => list.slice(1))
  }, [onClose, queue.length, withCamera])

  const keep = async () => {
    if (!open || !shape || busy) return
    setBusy(true)
    try {
      const source = { photo: open.file, quad, look }
      const page = await pageFile(open.canvas, source)
      lastLook = look
      onPage(page, source)
      setKept((count) => count + 1)
      announce(L('Page kept', 'पेज रखा गया'))
      next()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const shoot = async () => {
    if (!video.current || !track.current || busy) return
    setBusy(true)
    setError(null)
    try {
      const photo = await takeStill(video.current, track.current, `scan-${kept + 1}`)
      taken.current.add(photo)
      setQueue((list) => [...list, photo])
    } catch {
      setError(L('The camera gave no picture. Try again.', 'कैमरे से तस्वीर नहीं आई। फिर कोशिश करें।'))
    } finally {
      setBusy(false)
    }
  }

  const problems: Record<CaptureProblem, string> = {
    refused: L(
      'The camera is blocked for this site. Allow it in the browser’s address bar, or choose photos instead.',
      'इस साइट के लिए कैमरा बंद है। ब्राउज़र के पता बार में अनुमति दें, या फ़ोटो चुनें।',
    ),
    missing: L(
      'No camera was found. Choose photos of the paper instead.',
      'कोई कैमरा नहीं मिला। काग़ज़ की फ़ोटो चुनें।',
    ),
    busy: L(
      'Another app is using the camera. Close it, or choose photos instead.',
      'कैमरा किसी और ऐप में चल रहा है। उसे बंद करें, या फ़ोटो चुनें।',
    ),
    ended: L('The camera was switched off. Choose photos instead.', 'कैमरा बंद हो गया। फ़ोटो चुनें।'),
    failed: L('The camera did not start. Choose photos instead.', 'कैमरा चालू नहीं हुआ। फ़ोटो चुनें।'),
  }

  const looks: Record<Look, string> = {
    colour: L('Colour', 'रंगीन'),
    grey: L('Grey', 'ग्रे'),
    ink: L('Ink', 'स्याही'),
    photo: L('Photo', 'फ़ोटो'),
  }

  const title = again
    ? L('Straighten the page', 'पेज सीधा करें')
    : withCamera
      ? L('Scan paper', 'काग़ज़ स्कैन करें')
      : queue.length > 1
        ? L(`Straighten photos, ${queue.length} left`, `फ़ोटो सीधी करें, ${queue.length} बाक़ी`)
        : L('Straighten the photo', 'फ़ोटो सीधी करें')

  return (
    <Dialog title={title} onClose={onClose} className="scan-dialog">
      {withCamera ? (
        <div className="scan-camera" hidden={!!current || !!problem}>
          <div className="scan-live">
            <video ref={video} muted playsInline aria-label={L('Camera picture', 'कैमरे की तस्वीर')} />
            {seen ? (
              <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                <polygon className="scan-outline" points={seen.map(({ x, y }) => `${x},${y}`).join(' ')} />
              </svg>
            ) : null}
          </div>
          <p className="hint" role="status">
            {!cameraOn
              ? L('Starting the camera…', 'कैमरा चालू हो रहा है…')
              : seen
                ? L('Paper found. Hold still and take the photo.', 'काग़ज़ मिल गया। स्थिर रखें और फ़ोटो लें।')
                : L(
                    'Lay the paper on something darker, all of it in view.',
                    'काग़ज़ को गहरे रंग की सतह पर रखें, पूरा दिखे।',
                  )}
          </p>
        </div>
      ) : null}
      {withCamera && !current ? (
        <>
          <ErrorText>{problem ? problems[problem] : error}</ErrorText>
          <div className="scan-bar">
            <button type="button" className="btn" onClick={() => picker.current?.click()}>
              <ImagePlus size={18} aria-hidden="true" />
              {L('Choose photos', 'फ़ोटो चुनें')}
            </button>
            <input
              ref={picker}
              type="file"
              accept="image/*,.heic,.heif,.avif"
              multiple
              hidden
              onChange={(event) => {
                const files = [...(event.target.files ?? [])]
                event.target.value = ''
                if (files.length) setQueue((list) => [...list, ...files])
              }}
            />
            {problem ? null : (
              <button
                type="button"
                className="scan-shutter"
                disabled={!cameraOn || busy}
                aria-label={L('Take photo', 'फ़ोटो लें')}
                onClick={() => void shoot()}
              >
                {busy ? <span className="spinner" aria-hidden="true" /> : <Camera size={26} aria-hidden="true" />}
              </button>
            )}
            {light === null ? null : (
              <button
                type="button"
                className="icon-btn"
                aria-pressed={light}
                aria-label={L('Light', 'रोशनी')}
                title={L('Light', 'रोशनी')}
                onClick={() => {
                  const on = !light
                  void track.current
                    ?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
                    .then(() => setLight(on))
                    .catch(() => setLight(null))
                }}
              >
                <Flashlight size={18} aria-hidden="true" />
              </button>
            )}
            <button type="button" className={kept ? 'btn btn-primary' : 'btn'} onClick={onClose}>
              {kept
                ? L(kept === 1 ? 'Done, 1 page' : `Done, ${kept} pages`, `हो गया, ${kept} पेज`)
                : L('Cancel', 'रद्द करें')}
            </button>
          </div>
        </>
      ) : null}

      {current ? (
        <>
          {error ? (
            <ErrorText>
              {error === current.name
                ? L(
                    `“${current.name}” could not be opened as a picture.`,
                    `“${current.name}” तस्वीर के रूप में नहीं खुली।`,
                  )
                : error}
            </ErrorText>
          ) : null}
          {open ? (
            <>
              {view === 'corners' || !shape ? (
                <CornerEditor
                  url={open.url}
                  width={open.canvas.width}
                  height={open.canvas.height}
                  quad={quad}
                  onChange={setQuad}
                />
              ) : (
                <div className="scan-frame">
                  {result ? (
                    <img className="scan-result" src={result} alt={L('The finished page', 'तैयार पेज')} />
                  ) : (
                    <span className="spinner" role="status" aria-label={L('Working…', 'काम चल रहा है…')} />
                  )}
                </div>
              )}
              <p className="hint" role="status">
                {!shape
                  ? L('The corners cross. Move them apart.', 'कोने एक-दूसरे को काट रहे हैं। उन्हें अलग करें।')
                  : view === 'result'
                    ? L('Is something cut off? Choose “Corners”.', 'कुछ कट गया? “कोने” चुनें।')
                    : open.found
                      ? L('Drag the corners onto the corners of the paper.', 'कोनों को काग़ज़ के कोनों पर खींचें।')
                      : L(
                          'No edges were found. Drag the corners onto the paper.',
                          'किनारे नहीं मिले। कोनों को काग़ज़ पर खींचें।',
                        )}
              </p>
              <div className="scan-options">
                <Segmented
                  hideLabel
                  label={L('Show', 'दिखाएँ')}
                  value={shape ? view : 'corners'}
                  onChange={setView}
                  options={[
                    { value: 'result', label: L('Finished page', 'तैयार पेज') },
                    { value: 'corners', label: L('Corners', 'कोने') },
                  ]}
                />
                {/* Only beside the page it changes: with the corners there is no room for it on a phone. */}
                {shape && view === 'result' ? (
                  <div className="doc-seg doc-seg-sm">
                    <Segmented
                      hideLabel
                      label={L('Look', 'रूप')}
                      value={look}
                      onChange={setLook}
                      options={LOOKS.map((value) => ({ value, label: looks[value] }))}
                    />
                  </div>
                ) : null}
              </div>
            </>
          ) : error ? null : (
            <div className="scan-frame">
              <span className="spinner" role="status" aria-label={L('Finding the paper…', 'काग़ज़ ढूँढा जा रहा है…')} />
            </div>
          )}
          <div className="scan-bar scan-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!open || !shape || busy}
              onClick={() => void keep()}
            >
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              {again ? L('Use this page', 'यह पेज लगाएँ') : L('Keep page', 'पेज रखें')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={again ? onClose : next}>
              {again
                ? L('Cancel', 'रद्द करें')
                : taken.current.has(current)
                  ? L('Take it again', 'फिर से लें')
                  : L('Skip', 'छोड़ें')}
            </button>
            {open && view === 'corners' ? (
              <button type="button" className="btn" onClick={() => setQuad(WHOLE)}>
                {L('Whole photo', 'पूरी फ़ोटो')}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </Dialog>
  )
}
