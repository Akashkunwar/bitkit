import { useCallback, useEffect, useRef, useState } from 'react'
import { openCapture } from '../../lib/capture'
import { deviceTrouble, type DeviceTrouble, type TestedDevice } from '../../lib/deviceTest'

type Status = 'off' | 'starting' | 'live'

async function rememberedPermission(device: TestedDevice): Promise<PermissionState | null> {
  try {
    return (await navigator.permissions.query({ name: device as PermissionName })).state
  } catch {
    return null // Firefox and older Safari do not answer for these two.
  }
}

function request(device: TestedDevice, id: string) {
  const pick: MediaTrackConstraints = id ? { deviceId: { exact: id } } : {}
  return device === 'camera'
    ? // Without a size, Chrome opens a webcam at 640 × 480 and the test would blame the camera.
      {
        picture: 'camera' as const,
        camera: { ...pick, width: { ideal: 1920 }, height: { ideal: 1080 } },
        microphone: false,
      }
    : { picture: 'none' as const, microphone: id ? pick : true }
}

/** Opens one camera or one microphone, and nothing else. */
export function useDevice(device: TestedDevice) {
  const [status, setStatus] = useState<Status>('off')
  const [trouble, setTrouble] = useState<DeviceTrouble | null>(null)
  const [track, setTrack] = useState<MediaStreamTrack | null>(null)
  const [found, setFound] = useState<MediaDeviceInfo[]>([])
  const [picked, setPicked] = useState('')
  const run = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    const list = await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])
    setFound(list ?? [])
  }, [])

  const stop = useCallback(() => {
    run.current?.abort()
    run.current = null
    setTrack(null)
    setStatus('off')
  }, [])

  useEffect(() => {
    void refresh()
    const media = navigator.mediaDevices
    const onChange = () => void refresh()
    media?.addEventListener?.('devicechange', onChange)
    return () => {
      media?.removeEventListener?.('devicechange', onChange)
      run.current?.abort()
    }
  }, [refresh])

  const start = async (id: string) => {
    run.current?.abort()
    const mine = new AbortController()
    run.current = mine
    setTrouble(null)
    setTrack(null)
    setPicked(id)
    if (!navigator.mediaDevices?.getUserMedia) {
      setTrouble('insecure')
      setStatus('off')
      return
    }
    setStatus('starting')
    try {
      const capture = await openCapture(request(device, id), mine.signal)
      const [opened] = capture.tracks
      // Fires when the device is unplugged or access is taken back, not when this page stops it.
      opened.addEventListener('ended', () => {
        if (run.current !== mine) return
        stop()
        setTrouble('ended')
        void refresh()
      })
      setPicked(opened.getSettings().deviceId ?? id)
      setTrack(opened)
      setStatus('live')
    } catch (err) {
      if (mine.signal.aborted) return
      const why = deviceTrouble(err, await rememberedPermission(device), Boolean(id))
      if (mine.signal.aborted) return
      run.current = null
      if (why === 'gone') setPicked('')
      setTrouble(why)
      setStatus('off')
    }
    void refresh()
  }

  return { status, trouble, track, found, picked, start, stop }
}

export type DeviceTest = ReturnType<typeof useDevice>
