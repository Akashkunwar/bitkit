import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { CaptureError, openCapture, type CaptureProblem } from '../lib/capture'
import { useI18n } from '../lib/i18n'
import { Dialog } from './Dialog'
import { ErrorText } from './ErrorText'
import './cameraDialog.css'

type Props = {
  onPhoto: (file: File) => void
  onClose: () => void
}

type Shot = { file: File; url: string }

/** Takes a still photo with a laptop's camera. Phones use their own camera app instead (see DropZone). */
export default function CameraDialog({ onPhoto, onClose }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const video = useRef<HTMLVideoElement>(null)
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [camera, setCamera] = useState('')
  const [ready, setReady] = useState(false)
  const [problem, setProblem] = useState<CaptureProblem | null>(null)
  const [shot, setShot] = useState<Shot | null>(null)

  useEffect(() => {
    const run = new AbortController()
    let stop: (() => void) | undefined
    setReady(false)
    setProblem(null)
    void openCapture(
      {
        picture: 'camera',
        microphone: false,
        camera: { width: { ideal: 1920 }, height: { ideal: 1080 }, ...(camera ? { deviceId: { exact: camera } } : {}) },
      },
      run.signal,
    )
      .then(async (capture) => {
        stop = capture.stop
        const screen = video.current
        if (!screen) return capture.stop()
        screen.srcObject = new MediaStream(capture.tracks)
        await screen.play().catch(() => undefined)
        setReady(true)
        // Camera names are only told to a page once the camera has been allowed.
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [])
        setCameras(devices.filter((device) => device.kind === 'videoinput' && device.deviceId))
      })
      .catch((err: unknown) => {
        if (!run.signal.aborted) setProblem(err instanceof CaptureError ? err.problem : 'failed')
      })
    return () => {
      run.abort()
      stop?.()
    }
  }, [camera])

  const forget = useCallback(() => {
    setShot((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return null
    })
  }, [])
  useEffect(() => forget, [forget])

  const take = () => {
    const screen = video.current
    if (!screen?.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = screen.videoWidth
    canvas.height = screen.videoHeight
    canvas.getContext('2d')?.drawImage(screen, 0, 0)
    canvas.toBlob(
      (blob) => {
        if (!blob) return setProblem('failed')
        const file = new File([blob], `photo-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`, {
          type: 'image/jpeg',
        })
        setShot({ file, url: URL.createObjectURL(blob) })
      },
      'image/jpeg',
      0.94,
    )
  }

  const words: Record<CaptureProblem, string> = {
    refused: L(
      'The camera is blocked for this site. Allow it in the browser’s address bar, then try again.',
      'इस साइट के लिए कैमरा बंद है। ब्राउज़र के पता बार में इसकी अनुमति दें, फिर दोबारा कोशिश करें।',
    ),
    missing: L('No camera was found on this device.', 'इस डिवाइस पर कोई कैमरा नहीं मिला।'),
    busy: L(
      'Another app is using the camera. Close it, then try again.',
      'कैमरा किसी और ऐप में चल रहा है। उसे बंद करके दोबारा कोशिश करें।',
    ),
    ended: L('The camera was switched off.', 'कैमरा बंद हो गया।'),
    failed: L('The camera did not start. Choose a photo instead.', 'कैमरा चालू नहीं हुआ। फ़ोटो फ़ाइल चुनें।'),
  }

  return (
    <Dialog title={L('Take a photo', 'फ़ोटो लें')} onClose={onClose} className="camera-dialog">
      <div className="camera-view" hidden={!!problem}>
        <video ref={video} muted playsInline hidden={!!shot} aria-label={L('Camera picture', 'कैमरे की तस्वीर')} />
        {shot ? <img src={shot.url} alt={L('The photo you took', 'आपकी ली हुई फ़ोटो')} /> : null}
        {!ready && !shot ? <p role="status">{L('Starting the camera…', 'कैमरा चालू हो रहा है…')}</p> : null}
      </div>
      <ErrorText>{problem ? words[problem] : null}</ErrorText>
      {cameras.length > 1 && !shot ? (
        <label className="field">
          <span>{L('Camera', 'कैमरा')}</span>
          <select value={camera} onChange={(event) => setCamera(event.target.value)}>
            {camera ? null : <option value="">{L('Default', 'सामान्य')}</option>}
            {cameras.map((device, index) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || `${L('Camera', 'कैमरा')} ${index + 1}`}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="dialog-actions">
        {shot ? (
          <>
            <button type="button" className="btn btn-primary" onClick={() => onPhoto(shot.file)}>
              {L('Use this photo', 'यही फ़ोटो लें')}
            </button>
            <button type="button" className="btn" onClick={forget}>
              {L('Take it again', 'फिर से लें')}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!ready} onClick={take}>
            <Camera size={16} aria-hidden="true" />
            {L('Take photo', 'फ़ोटो लें')}
          </button>
        )}
      </div>
    </Dialog>
  )
}
