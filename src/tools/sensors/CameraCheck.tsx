import { Camera } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { frameRate } from '../../lib/deviceTest'
import { DeviceControls, type Words } from './DeviceControls'
import { useDevice } from './useDevice'

type Details = { width: number; height: number; fps: number | null; facing: string }

const size = (width: number, height: number) => `${width} × ${height}`

export function CameraCheck({ L }: { L: Words }) {
  const test = useDevice('camera')
  const { track, status } = test
  const videoRef = useRef<HTMLVideoElement>(null)
  const [details, setDetails] = useState<Details | null>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !track) return
    video.srcObject = new MediaStream([track])
    void video.play().catch(() => undefined)

    const counts = 'requestVideoFrameCallback' in video
    let times: number[] = []
    let handle = 0
    const onFrame = (now: number) => {
      times = [...times.filter((time) => now - time < 1500), now]
      handle = video.requestVideoFrameCallback(onFrame)
    }
    if (counts) handle = video.requestVideoFrameCallback(onFrame)

    const read = () => {
      const settings = track.getSettings()
      // The video element knows the size after the phone is turned; the track does not always.
      const width = video.videoWidth || settings.width || 0
      const height = video.videoHeight || settings.height || 0
      const measured = counts ? frameRate(times) : null
      const fps = measured ?? (settings.frameRate ? Math.round(settings.frameRate) : null)
      setDetails({ width, height, fps, facing: settings.facingMode ?? '' })
    }
    const timer = window.setInterval(read, 1000)
    video.addEventListener('resize', read)
    video.addEventListener('loadedmetadata', read)
    return () => {
      window.clearInterval(timer)
      video.removeEventListener('resize', read)
      video.removeEventListener('loadedmetadata', read)
      if (counts) video.cancelVideoFrameCallback(handle)
      video.srcObject = null
      setDetails(null)
    }
  }, [track])

  const most = track?.getCapabilities?.()
  const largest = most?.width?.max && most.height?.max ? { width: most.width.max, height: most.height.max } : null

  return (
    <section className="panel" aria-label={L('Camera test', 'कैमरा जाँच')}>
      <DeviceControls device="camera" test={test} L={L} />
      <div className="sensors-stage">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          hidden={!track}
          aria-label={L('Live picture from the camera', 'कैमरे की लाइव तस्वीर')}
        />
        {track ? null : (
          <div className="empty-state">
            <Camera size={44} strokeWidth={1.4} aria-hidden="true" />
            <p>
              {status === 'starting'
                ? L('Choose Allow when the browser asks for the camera.', 'ब्राउज़र पूछे तो कैमरे के लिए Allow चुनें।')
                : L(
                    'The camera is off. Start it to see the picture here.',
                    'कैमरा बंद है। यहाँ तस्वीर देखने के लिए शुरू करें।',
                  )}
            </p>
          </div>
        )}
      </div>
      {track ? (
        <dl className="sensors-readout sensors-details">
          <div>
            <dt>{L('Name', 'नाम')}</dt>
            <dd className="sensors-name">{track.label || L('Not given', 'नहीं बताया')}</dd>
          </div>
          <div>
            <dt>{L('Picture size', 'तस्वीर का आकार')}</dt>
            <dd>
              {details?.width ? size(details.width, details.height) : L('Reading…', 'पढ़ रहे हैं…')}
              {details?.width ? (
                <small>
                  {((details.width * details.height) / 1e6).toFixed(1)} {L('megapixels', 'मेगापिक्सल')}
                </small>
              ) : null}
            </dd>
          </div>
          <div>
            <dt>{L('Frames a second', 'फ़्रेम प्रति सेकंड')}</dt>
            <dd>{details?.fps ?? L('Reading…', 'पढ़ रहे हैं…')}</dd>
          </div>
          {largest ? (
            <div>
              <dt>{L('Largest size it offers', 'सबसे बड़ा आकार')}</dt>
              <dd>{size(largest.width, largest.height)}</dd>
            </div>
          ) : null}
          {details?.facing === 'user' || details?.facing === 'environment' ? (
            <div>
              <dt>{L('Which side', 'किस तरफ़')}</dt>
              <dd className="sensors-name">
                {details.facing === 'user' ? L('Front, facing you', 'सामने वाला') : L('Back', 'पीछे वाला')}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <p className="hint">
        {L(
          'Only the camera is asked for. Frames a second drop in a dark room, because each one needs more light.',
          'सिर्फ़ कैमरे की अनुमति माँगी जाती है। अँधेरे कमरे में फ़्रेम कम हो जाते हैं, क्योंकि हर एक को ज़्यादा रोशनी चाहिए।',
        )}
      </p>
    </section>
  )
}
